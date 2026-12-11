import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Prisma, PrismaClient } from '../generated/prisma/index.js';
import type { Plan } from './people-plan.js';

/** Roles a person can hold in the ISF ecosystem. */
export const PERSON_ROLES = [
  'athlete',
  'coach',
  'referee',
  'secretary',
  'organizer',
  'assistant',
] as const;
const numberPattern = /^ISF-\d{6,}$/;

type PersonWithRelations = Prisma.PersonGetPayload<{
  include: { roles: true; sources: true; account: true };
}>;

export function formatPersonNumber(value: bigint | number): string {
  return `ISF-${String(value).padStart(6, '0')}`;
}

/** Public card: no birth date, contacts, city or internal keys except the public archive id. */
export function publicPerson(person: PersonWithRelations) {
  return {
    number: person.number,
    status: person.status,
    displayName: person.displayName,
    latinName: person.latinName,
    sex: person.sex,
    country: person.country,
    roles: person.roles
      .filter((role) => role.status !== 'suspended')
      .map((role) => ({
        role: role.role,
        level: role.level,
        status: role.status,
        validTo: role.validTo,
      })),
    archiveIds: person.sources
      .filter((source) => source.system === 'archive' && source.status === 'verified')
      .map((source) => source.externalId),
    hasAccount: !!person.account,
  };
}

/** Service card for trusted products (streetlifting.app, streetlifting.pro). */
export function servicePerson(person: PersonWithRelations) {
  return {
    ...publicPerson(person),
    id: person.id,
    mergedIntoId: person.mergedIntoId,
    familyName: person.familyName,
    givenName: person.givenName,
    patronymic: person.patronymic,
    aliases: person.aliases,
    birthDate: person.birthDate,
    birthYear: person.birthYear,
    region: person.region,
    city: person.city,
    fieldSources: person.fieldSources,
    accountId: person.account?.accountId ?? null,
    sources: person.sources.map((source) => ({
      system: source.system,
      externalId: source.externalId,
      status: source.status,
    })),
    revision: person.revision,
    updatedAt: person.updatedAt.toISOString(),
  };
}

const include = {
  roles: { orderBy: { role: 'asc' } },
  sources: { orderBy: [{ system: 'asc' }, { externalId: 'asc' }] },
  account: true,
} satisfies Prisma.PersonInclude;

function serviceAuthorized(req: FastifyRequest, serviceToken: string): boolean {
  const header = req.headers.authorization;
  const provided = Buffer.from(header?.startsWith('Bearer ') ? header.slice(7) : '');
  const expected = Buffer.from(serviceToken);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

const searchQuery = z
  .object({
    q: z.string().trim().max(120).default(''),
    role: z.enum(PERSON_ROLES).optional(),
    country: z.string().trim().max(3).optional(),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
  })
  .strict();

function searchWhere(query: z.infer<typeof searchQuery>): Prisma.PersonWhereInput {
  return {
    status: 'active',
    ...(query.q
      ? {
          OR: [
            { displayName: { contains: query.q, mode: 'insensitive' } },
            { latinName: { contains: query.q, mode: 'insensitive' } },
            { number: { equals: query.q.toUpperCase() } },
            { sources: { some: { externalId: query.q } } },
          ],
        }
      : {}),
    ...(query.role
      ? { roles: { some: { role: query.role, status: { in: ['declared', 'verified'] } } } }
      : {}),
    ...(query.country ? { country: query.country.toUpperCase() } : {}),
  };
}

export function registerPeople(
  app: FastifyInstance,
  db: PrismaClient,
  options: {
    serviceToken: string;
    currentAccountId: (req: FastifyRequest) => Promise<string | null>;
  },
) {
  const pageSize = 50;
  app.get('/v1/people', async (req, reply) => {
    const parsed = searchQuery.safeParse(req.query);
    if (!parsed.success)
      return reply
        .code(400)
        .send({ error: { code: 'validation_error', message: parsed.error.message } });
    const where = searchWhere(parsed.data);
    const [total, rows] = await Promise.all([
      db.person.count({ where }),
      db.person.findMany({
        where,
        include,
        orderBy: [{ displayName: 'asc' }, { number: 'asc' }],
        skip: (parsed.data.page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    reply.header('cache-control', 'public, max-age=60');
    return { items: rows.map(publicPerson), total, page: parsed.data.page, pageSize };
  });

  app.get('/v1/people/:number', async (req, reply) => {
    const { number } = req.params as { number: string };
    if (!numberPattern.test(number))
      return reply.code(404).send({ error: { code: 'not_found', message: 'Person not found' } });
    const person = await db.person.findUnique({ where: { number }, include });
    if (!person)
      return reply.code(404).send({ error: { code: 'not_found', message: 'Person not found' } });
    if (person.status === 'merged' && person.mergedIntoId) {
      const target = await db.person.findUnique({
        where: { id: person.mergedIntoId },
        select: { number: true },
      });
      if (target)
        return reply
          .code(308)
          .header('location', `/v1/people/${target.number}`)
          .send({ mergedInto: target.number });
    }
    reply.header('cache-control', 'public, max-age=60');
    return publicPerson(person);
  });

  app.get('/v1/me/person', async (req, reply) => {
    const accountId = await options.currentAccountId(req);
    if (!accountId)
      return reply
        .code(401)
        .send({ error: { code: 'unauthorized', message: 'Sign in to ISF ID' } });
    const link = await db.personAccount.findUnique({
      where: { accountId },
      include: { person: { include } },
    });
    reply.header('cache-control', 'no-store');
    return { person: link ? servicePerson(link.person) : null };
  });

  // Trusted products only: full cards, lookup by an external key and the change feed.
  app.get('/internal/v1/people', async (req, reply) => {
    if (!serviceAuthorized(req, options.serviceToken))
      return reply.code(401).send({ error: { code: 'unauthorized', message: 'Unauthorized' } });
    const parsed = searchQuery.safeParse(req.query);
    if (!parsed.success)
      return reply
        .code(400)
        .send({ error: { code: 'validation_error', message: parsed.error.message } });
    const where = searchWhere(parsed.data);
    const [total, rows] = await Promise.all([
      db.person.count({ where }),
      db.person.findMany({
        where,
        include,
        orderBy: [{ displayName: 'asc' }, { number: 'asc' }],
        skip: (parsed.data.page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    reply.header('cache-control', 'no-store');
    return { items: rows.map(servicePerson), total, page: parsed.data.page, pageSize };
  });

  app.get('/internal/v1/people/by-source', async (req, reply) => {
    if (!serviceAuthorized(req, options.serviceToken))
      return reply.code(401).send({ error: { code: 'unauthorized', message: 'Unauthorized' } });
    const parsed = z
      .object({
        system: z.string().trim().min(1).max(40),
        externalId: z.string().trim().min(1).max(200),
      })
      .strict()
      .safeParse(req.query);
    if (!parsed.success)
      return reply
        .code(400)
        .send({ error: { code: 'validation_error', message: parsed.error.message } });
    const link = await db.personSourceLink.findUnique({
      where: { system_externalId: parsed.data },
      include: { person: { include } },
    });
    if (!link || link.status !== 'verified')
      return reply.code(404).send({ error: { code: 'not_found', message: 'Person not found' } });
    reply.header('cache-control', 'no-store');
    return servicePerson(link.person);
  });

  app.get('/internal/v1/people/changes', async (req, reply) => {
    if (!serviceAuthorized(req, options.serviceToken))
      return reply.code(401).send({ error: { code: 'unauthorized', message: 'Unauthorized' } });
    const parsed = z
      .object({
        after: z.coerce.bigint().min(0n).default(0n),
        limit: z.coerce.number().int().min(1).max(1000).default(500),
      })
      .strict()
      .safeParse(req.query);
    if (!parsed.success)
      return reply
        .code(400)
        .send({ error: { code: 'validation_error', message: parsed.error.message } });
    const changes = await db.personChange.findMany({
      where: { seq: { gt: parsed.data.after } },
      orderBy: { seq: 'asc' },
      take: parsed.data.limit,
    });
    const people = await db.person.findMany({
      where: { id: { in: [...new Set(changes.map((change) => change.personId))] } },
      include,
    });
    const byId = new Map(people.map((person) => [person.id, person]));
    reply.header('cache-control', 'no-store');
    return {
      changes: changes.map((change) => ({
        seq: change.seq.toString(),
        kind: change.kind,
        at: change.createdAt.toISOString(),
        person: byId.has(change.personId) ? servicePerson(byId.get(change.personId)!) : null,
      })),
      next: changes.length
        ? changes[changes.length - 1]!.seq.toString()
        : parsed.data.after.toString(),
    };
  });

  app.get('/internal/v1/people/:number', async (req, reply) => {
    if (!serviceAuthorized(req, options.serviceToken))
      return reply.code(401).send({ error: { code: 'unauthorized', message: 'Unauthorized' } });
    const { number } = req.params as { number: string };
    if (!numberPattern.test(number))
      return reply.code(404).send({ error: { code: 'not_found', message: 'Person not found' } });
    const person = await db.person.findUnique({ where: { number }, include });
    if (!person)
      return reply.code(404).send({ error: { code: 'not_found', message: 'Person not found' } });
    reply.header('cache-control', 'no-store');
    return servicePerson(person);
  });
}

export type ApplyResult = {
  created: number;
  linked: number;
  skippedExisting: number;
  skippedConflicts: number;
};

/**
 * Writes a reviewed plan. Idempotent: a person whose primary key is already linked is left as is
 * (missing verified keys are attached); keys owned by another person are never moved.
 */
export async function applyPeoplePlan(
  db: PrismaClient,
  plan: Plan,
  options: { actor: string; max: number },
): Promise<ApplyResult> {
  const result: ApplyResult = { created: 0, linked: 0, skippedExisting: 0, skippedConflicts: 0 };
  const batch = 200;
  for (let offset = 0; offset < plan.people.length; offset += batch) {
    const slice = plan.people.slice(offset, offset + batch);
    await db.$transaction(
      async (tx) => {
        for (const planned of slice) {
          if (result.created >= options.max) return;
          const existing = await tx.personSourceLink.findMany({
            where: {
              OR: planned.sources.map((source) => ({
                system: source.system,
                externalId: source.externalId,
              })),
            },
          });
          const owners = [...new Set(existing.map((link) => link.personId))];
          if (owners.length > 1) {
            result.skippedConflicts++;
            continue;
          }
          let personId = owners[0];
          if (!personId) {
            const [row] = await tx.$queryRaw<
              { nextval: bigint }[]
            >`SELECT nextval('person_number_seq') AS nextval`;
            if (!row) throw new Error('person_number_seq returned no value');
            const nextval = row.nextval;
            await tx.person.create({
              data: {
                id: planned.id,
                number: formatPersonNumber(nextval),
                displayName: planned.displayName,
                familyName: planned.familyName,
                givenName: planned.givenName,
                patronymic: planned.patronymic,
                latinName: planned.latinName,
                aliases: planned.aliases,
                sex: planned.sex,
                birthDate: planned.birthDate,
                birthYear: planned.birthYear,
                country: planned.country,
                region: planned.region,
                city: planned.city,
                fieldSources: planned.fieldSources,
              },
            });
            for (const role of planned.roles)
              await tx.personRole.create({
                data: {
                  id: crypto.randomUUID(),
                  personId: planned.id,
                  role: role.role,
                  status: role.status,
                  source: role.source,
                  verifiedBy: options.actor,
                  verifiedAt: new Date(),
                },
              });
            await tx.personChange.create({
              data: { personId: planned.id, kind: 'created', actor: options.actor },
            });
            personId = planned.id;
            result.created++;
          } else {
            result.skippedExisting++;
          }
          const missing = planned.sources.filter(
            (source) =>
              source.system !== 'account' &&
              !existing.some(
                (link) => link.system === source.system && link.externalId === source.externalId,
              ),
          );
          for (const source of missing)
            await tx.personSourceLink.create({
              data: {
                id: crypto.randomUUID(),
                personId,
                system: source.system,
                externalId: source.externalId,
                evidence: source.evidence,
              },
            });
          if (
            planned.accountId &&
            !(await tx.personAccount.findFirst({
              where: { OR: [{ personId }, { accountId: planned.accountId }] },
            }))
          ) {
            await tx.personAccount.create({
              data: { personId, accountId: planned.accountId, linkedBy: options.actor },
            });
            await tx.personSourceLink.create({
              data: {
                id: crypto.randomUUID(),
                personId,
                system: 'account',
                externalId: planned.accountId,
                evidence: 'claim confirmed by streetlifting.pro secretariat',
              },
            });
          }
          if (missing.length && owners[0]) {
            await tx.personChange.create({
              data: { personId, kind: 'linked', actor: options.actor },
            });
            result.linked++;
          }
        }
      },
      { timeout: 120_000 },
    );
    if (result.created >= options.max) break;
  }
  return result;
}
