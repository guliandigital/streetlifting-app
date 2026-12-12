/**
 * First import of people into ISF ID.
 *
 *   node dist/people-import-cli.js --out preview.json [--claims claims.json]            # dry run (default)
 *   node dist/people-import-cli.js --out applied.json --apply --plan-hash <sha256> [--max 10000]
 *
 * Env: DATABASE_URL (ISF ID, written only with --apply), EVENT_DATABASE_URL (streetlifting.app, read-only),
 * PASSPORT_DATABASE_URL (old passport, optional, read-only, report only).
 * --apply refuses to run unless --plan-hash equals the hash of the plan built now, i.e. the reviewed preview.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { PrismaClient } from '../generated/prisma/index.js';
import { applyPeoplePlan } from './people.js';
import { planPeopleImport, type AccountClaim, type PlanInput } from './people-plan.js';

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function readOnlyClient(url: string) {
  return new PrismaClient({ datasources: { db: { url } } });
}

async function readEvent(url: string) {
  const db = readOnlyClient(url);
  try {
    return await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
      const archive = await tx.$queryRawUnsafe<PlanInput['archive']>(
        `SELECT id, "nameRu", "nameEn", sex, country FROM "IsfAthlete" ORDER BY id`,
      );
      // Cards of restored backup copies and test tournaments are rehearsal data, not people.
      const appAthletes = await tx.$queryRawUnsafe<PlanInput['appAthletes']>(`
        SELECT a.id, a."organizationId", a."sourceAthleteId", a.name, a.surname, a."givenName", a.patronymic, NULLIF(a.sex, '') AS sex,
               a."birthDate", a."birthYear", NULLIF(a.country, '') AS country, NULLIF(a.region, '') AS region, NULLIF(a.city, '') AS city
        FROM "Athlete" a
        WHERE NOT EXISTS (
          SELECT 1 FROM "EntryAthlete" ea JOIN "Tournament" t ON t.id = ea."tournamentId"
          WHERE ea."athleteId" = a.id AND (t."isTest" = true OR EXISTS (SELECT 1 FROM "TournamentRestore" r WHERE r."tournamentId" = t.id))
        )
        ORDER BY a.id`);
      const links = await tx.$queryRawUnsafe<{ isfId: string; athleteId: string }[]>(`
        SELECT p."isfId", l."athleteId" FROM "FederationAthleteProfile" p JOIN "FederationAthleteLink" l ON l."profileId" = p.id ORDER BY p."isfId", l."athleteId"`);
      const profiles = new Map<string, string[]>();
      for (const link of links)
        profiles.set(link.isfId, [...(profiles.get(link.isfId) ?? []), link.athleteId]);
      return {
        archive,
        appAthletes,
        federationProfiles: [...profiles].map(([isfId, athleteIds]) => ({
          id: isfId,
          isfId,
          athleteIds,
        })),
      };
    });
  } finally {
    await db.$disconnect();
  }
}

async function readPassport(url: string | undefined): Promise<PlanInput['passportAthletes']> {
  if (!url) return [];
  const db = readOnlyClient(url);
  try {
    return await db.$queryRawUnsafe<PlanInput['passportAthletes']>(`
      SELECT id::text, trim(concat_ws(' ', "lastName", "firstName", "middleName")) AS name, "dateOfBirth"::text AS "birthDate", "federationCardNumber"
      FROM athlete ORDER BY id`);
  } finally {
    await db.$disconnect();
  }
}

async function main() {
  const out = argument('out');
  if (!out) throw new Error('--out <file> is required');
  const apply = process.argv.includes('--apply');
  const eventUrl = process.env.EVENT_DATABASE_URL;
  if (!eventUrl) throw new Error('EVENT_DATABASE_URL is required');
  const claimsFile = argument('claims');
  const claims: AccountClaim[] = claimsFile ? JSON.parse(readFileSync(claimsFile, 'utf8')) : [];
  const isfId = new PrismaClient();
  try {
    const [event, passportAthletes, accounts] = await Promise.all([
      readEvent(eventUrl),
      readPassport(process.env.PASSPORT_DATABASE_URL),
      isfId.identityAccount.findMany({
        where: { status: 'active' },
        select: { id: true },
        orderBy: { id: 'asc' },
      }),
    ]);
    const plan = planPeopleImport({ ...event, accounts, claims, passportAthletes });
    const planHash = createHash('sha256').update(JSON.stringify(plan.people)).digest('hex');
    const report: Record<string, unknown> = {
      generatedAt: new Date().toISOString(),
      mode: apply ? 'apply' : 'preview',
      planHash,
      counts: plan.counts,
      conflicts: plan.conflicts,
      sameNameGroups: plan.sameNameGroups,
      heldForReview: plan.heldForReview,
      excludedTestCards: plan.excludedTestCards,
      appOnlyPeople: plan.people
        .filter((person) => !person.primaryKey.startsWith('archive:'))
        .map((person) => ({
          primaryKey: person.primaryKey,
          displayName: person.displayName,
          city: person.city,
        })),
      sample: plan.people.slice(0, 5).map(({ birthDate: _private, ...person }) => person),
    };
    if (apply) {
      if (argument('plan-hash') !== planHash)
        throw new Error(
          `Plan changed since the reviewed preview (now ${planHash}); build a new preview first`,
        );
      const max = Number(argument('max') ?? '10000');
      if (!Number.isInteger(max) || max < 1 || max > 50_000)
        throw new Error('--max must be 1..50000');
      report.applied = await applyPeoplePlan(isfId, plan, { actor: 'import:2026-12-11', max });
      report.totals = {
        people: await isfId.person.count(),
        sourceLinks: await isfId.personSourceLink.count(),
        changes: await isfId.personChange.count(),
      };
    }
    writeFileSync(out, JSON.stringify(report, null, 2));
    process.stdout
      .write(`${JSON.stringify({ mode: report.mode, planHash, counts: plan.counts, applied: report.applied ?? null, totals: report.totals ?? null }, null, 2)}
`);
  } finally {
    await isfId.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
