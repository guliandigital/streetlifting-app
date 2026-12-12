import { createHash } from 'node:crypto';
import type { PrismaClient } from '../generated/prisma/index.js';
import { cleanName, nameKey } from './people-plan.js';
import { formatPersonNumber, PERSON_ROLES } from './people.js';

/**
 * Second import: people data held by streetlifting.pro (Passport profiles and "this is my card" claims).
 * Joins only by verified keys: an ISF ID account (the site's `subject`) and a claim confirmed by the
 * site secretariat. A profile whose owner still has a pending claim, or whose name equals an existing
 * person's, is held for review instead of creating a possible duplicate. Roles from a profile are
 * self-declared and stay `declared` until the ISF centre confirms them.
 */

export type SiteClaim = { subject: string; card_key: string; status: string };
export type SiteProfile = {
  subject: string;
  fullName: string;
  fullNameLatin: string;
  cardKey: string;
  data: {
    first_name?: string;
    last_name?: string;
    middle_name?: string;
    sex?: string;
    birth_date?: string;
    country?: string;
    city?: string;
    roles?: string[];
    official_category?: string;
    branch_level?: string;
  };
};
export type SiteExport = { claims: SiteClaim[]; profiles: SiteProfile[] };

export type ExistingPerson = {
  id: string;
  number: string;
  names: string[];
  archiveIds: string[];
  accountId: string | null;
};

export type SiteRole = { role: string; level: string | null; evidence: string | null };
export type SiteAction =
  | {
      kind: 'link-account';
      accountId: string;
      personId: string;
      personNumber: string;
      archiveId: string;
      roles: SiteRole[];
    }
  | {
      kind: 'add-roles';
      accountId: string;
      personId: string;
      personNumber: string;
      roles: SiteRole[];
    }
  | {
      kind: 'create';
      accountId: string;
      personId: string;
      displayName: string;
      latinName: string | null;
      familyName: string | null;
      givenName: string | null;
      patronymic: string | null;
      sex: 'M' | 'F' | null;
      birthDate: string | null;
      country: string | null;
      city: string | null;
      roles: SiteRole[];
    };
export type SiteHeld = {
  accountId: string;
  displayName: string;
  reason: 'claim-pending' | 'namesake' | 'claim-target-missing' | 'claim-target-has-account';
  detail: string[];
};
export type SitePlan = {
  actions: SiteAction[];
  held: SiteHeld[];
  ignored: { accountId: string; reason: 'not-an-account' }[];
  counts: Record<string, number>;
};

/** Site profiles store ISO 3166 alpha-2; ISF ID uses the IOC codes of the results archive. */
const COUNTRY: Record<string, string> = {
  AM: 'ARM',
  RU: 'RUS',
  UZ: 'UZB',
  KZ: 'KAZ',
  GR: 'GRE',
  BR: 'BRA',
  VN: 'VIE',
  BY: 'BLR',
  UA: 'UKR',
  GE: 'GEO',
  AZ: 'AZE',
  KG: 'KGZ',
  TJ: 'TJK',
  TM: 'TKM',
  MD: 'MDA',
  LV: 'LAT',
  LT: 'LTU',
  EE: 'EST',
  PL: 'POL',
  DE: 'GER',
  FR: 'FRA',
  IT: 'ITA',
  ES: 'ESP',
  PT: 'POR',
  NL: 'NED',
  BE: 'BEL',
  RS: 'SRB',
  CY: 'CYP',
  TR: 'TUR',
  IR: 'IRI',
  IN: 'IND',
  CN: 'CHN',
  US: 'USA',
  CA: 'CAN',
  MX: 'MEX',
  AR: 'ARG',
  CL: 'CHI',
  CO: 'COL',
  IL: 'ISR',
  AE: 'UAE',
  SA: 'KSA',
  EG: 'EGY',
  ZA: 'RSA',
  AU: 'AUS',
  GB: 'GBR',
};
export const countryCode = (value?: string | null) => {
  const code = (value ?? '').trim().toUpperCase();
  if (!code) return null;
  return code.length === 3 ? code : (COUNTRY[code] ?? null);
};

/** Branch level the owner picked; "none" means no level. */
const levelOf = (value?: string) => {
  const level = cleanName(value).toLowerCase();
  return level && level !== 'none' ? level : null;
};

const OFFICIAL_ROLES = new Set(['referee', 'secretary', 'organizer', 'coach', 'assistant']);

export function siteRoles(profile: SiteProfile): SiteRole[] {
  const known = new Set<string>(PERSON_ROLES);
  return [...new Set(profile.data.roles ?? [])]
    .filter((role) => known.has(role))
    .sort()
    .map((role) => ({
      role,
      level: OFFICIAL_ROLES.has(role) ? levelOf(profile.data.branch_level) : null,
      evidence:
        role === 'referee' || role === 'secretary'
          ? cleanName(profile.data.official_category) || null
          : null,
    }));
}

const sexOf = (value?: string) => (value === 'M' || value === 'F' ? value : null);
const personIdForAccount = (accountId: string) => {
  const hex = createHash('sha256').update(`site-profile:${accountId}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

export function planSiteImport(
  input: SiteExport,
  existing: ExistingPerson[],
  accountIds: Set<string>,
): SitePlan {
  const byArchive = new Map<string, ExistingPerson>();
  const byAccount = new Map<string, ExistingPerson>();
  const byName = new Map<string, ExistingPerson[]>();
  for (const person of existing) {
    for (const id of person.archiveIds) byArchive.set(id, person);
    if (person.accountId) byAccount.set(person.accountId, person);
    for (const name of person.names) {
      const key = nameKey(name);
      if (key) byName.set(key, [...(byName.get(key) ?? []), person]);
    }
  }
  const profiles = new Map(input.profiles.map((profile) => [profile.subject, profile]));
  const verified = new Map<string, string>();
  const pending = new Map<string, string[]>();
  for (const claim of input.claims) {
    if (claim.status === 'verified') verified.set(claim.subject, claim.card_key);
    else if (claim.status === 'pending')
      pending.set(claim.subject, [...(pending.get(claim.subject) ?? []), claim.card_key]);
  }
  const subjects = [...new Set([...verified.keys(), ...profiles.keys()])].sort();
  const actions: SiteAction[] = [];
  const held: SiteHeld[] = [];
  const ignored: SitePlan['ignored'] = [];
  for (const subject of subjects) {
    const profile = profiles.get(subject);
    const roles = profile ? siteRoles(profile) : [];
    const displayName =
      cleanName(profile?.fullName) || cleanName(profile?.fullNameLatin) || subject;
    if (!accountIds.has(subject)) {
      ignored.push({ accountId: subject, reason: 'not-an-account' });
      continue;
    }
    const linked = byAccount.get(subject);
    if (linked) {
      if (roles.length)
        actions.push({
          kind: 'add-roles',
          accountId: subject,
          personId: linked.id,
          personNumber: linked.number,
          roles,
        });
      continue;
    }
    const card = verified.get(subject);
    if (card) {
      const target = byArchive.get(card);
      if (!target)
        held.push({
          accountId: subject,
          displayName,
          reason: 'claim-target-missing',
          detail: [card],
        });
      else if (target.accountId)
        held.push({
          accountId: subject,
          displayName,
          reason: 'claim-target-has-account',
          detail: [target.number],
        });
      else
        actions.push({
          kind: 'link-account',
          accountId: subject,
          personId: target.id,
          personNumber: target.number,
          archiveId: card,
          roles,
        });
      continue;
    }
    if (!profile) continue;
    if (pending.has(subject)) {
      held.push({
        accountId: subject,
        displayName,
        reason: 'claim-pending',
        detail: pending.get(subject) ?? [],
      });
      continue;
    }
    const namesakes = [
      ...new Set(
        [profile.fullName, profile.fullNameLatin]
          .flatMap((name) => byName.get(nameKey(name)) ?? [])
          .map((person) => person.number),
      ),
    ].sort();
    if (namesakes.length) {
      held.push({ accountId: subject, displayName, reason: 'namesake', detail: namesakes });
      continue;
    }
    const data = profile.data;
    actions.push({
      kind: 'create',
      accountId: subject,
      personId: personIdForAccount(subject),
      displayName,
      latinName: cleanName(profile.fullNameLatin) || null,
      familyName: cleanName(data.last_name) || null,
      givenName: cleanName(data.first_name) || null,
      patronymic: cleanName(data.middle_name) || null,
      sex: sexOf(data.sex),
      birthDate: /^\d{4}-\d{2}-\d{2}$/.test(data.birth_date ?? '')
        ? (data.birth_date ?? null)
        : null,
      country: countryCode(data.country),
      city: cleanName(data.city) || null,
      roles: roles.length ? roles : [{ role: 'athlete', level: null, evidence: null }],
    });
  }
  const count = (kind: SiteAction['kind']) =>
    actions.filter((action) => action.kind === kind).length;
  return {
    actions,
    held,
    ignored,
    counts: {
      profiles: input.profiles.length,
      claims: input.claims.length,
      verifiedClaims: verified.size,
      pendingClaims: [...pending.values()].flat().length,
      linkAccount: count('link-account'),
      addRoles: count('add-roles'),
      create: count('create'),
      held: held.length,
      ignored: ignored.length,
    },
  };
}

export type SiteApplyResult = {
  linked: number;
  created: number;
  rolesAdded: number;
  skipped: number;
};

export async function applySitePlan(
  db: PrismaClient,
  plan: SitePlan,
  actor: string,
): Promise<SiteApplyResult> {
  const result: SiteApplyResult = { linked: 0, created: 0, rolesAdded: 0, skipped: 0 };
  await db.$transaction(
    async (tx) => {
      const addRoles = async (personId: string, roles: SiteRole[]) => {
        let added = 0;
        for (const role of roles) {
          const has = await tx.personRole.findUnique({
            where: { personId_role: { personId, role: role.role } },
          });
          if (has) continue;
          await tx.personRole.create({
            data: {
              id: crypto.randomUUID(),
              personId,
              role: role.role,
              level: role.level,
              evidence: role.evidence,
              status: 'declared',
              source: 'site-profile',
            },
          });
          added++;
        }
        result.rolesAdded += added;
        return added;
      };
      const linkAccount = async (personId: string, accountId: string, evidence: string) => {
        const taken = await tx.personAccount.findFirst({
          where: { OR: [{ personId }, { accountId }] },
        });
        if (taken) return false;
        await tx.personAccount.create({ data: { personId, accountId, linkedBy: actor } });
        await tx.personSourceLink.create({
          data: {
            id: crypto.randomUUID(),
            personId,
            system: 'account',
            externalId: accountId,
            evidence,
          },
        });
        return true;
      };
      for (const action of plan.actions) {
        if (action.kind === 'link-account') {
          if (
            !(await linkAccount(
              action.personId,
              action.accountId,
              `claim ${action.archiveId} confirmed by streetlifting.pro secretariat`,
            ))
          ) {
            result.skipped++;
            continue;
          }
          await addRoles(action.personId, action.roles);
          await tx.personChange.create({
            data: { personId: action.personId, kind: 'linked', actor },
          });
          result.linked++;
        } else if (action.kind === 'add-roles') {
          if (await addRoles(action.personId, action.roles))
            await tx.personChange.create({
              data: { personId: action.personId, kind: 'updated', actor },
            });
        } else {
          const exists =
            (await tx.person.findUnique({ where: { id: action.personId } })) ??
            (await tx.personAccount.findUnique({ where: { accountId: action.accountId } }));
          if (exists) {
            result.skipped++;
            continue;
          }
          const [row] = await tx.$queryRaw<
            { nextval: bigint }[]
          >`SELECT nextval('person_number_seq') AS nextval`;
          if (!row) throw new Error('person_number_seq returned no value');
          const fields = [
            'displayName',
            'latinName',
            'familyName',
            'givenName',
            'patronymic',
            'sex',
            'birthDate',
            'country',
            'city',
          ] as const;
          await tx.person.create({
            data: {
              id: action.personId,
              number: formatPersonNumber(row.nextval),
              displayName: action.displayName,
              latinName: action.latinName,
              familyName: action.familyName,
              givenName: action.givenName,
              patronymic: action.patronymic,
              aliases: [],
              sex: action.sex,
              birthDate: action.birthDate,
              birthYear: action.birthDate ? Number(action.birthDate.slice(0, 4)) : null,
              country: action.country,
              city: action.city,
              fieldSources: Object.fromEntries(
                fields
                  .filter((field) => action[field] !== null)
                  .map((field) => [field, 'site-profile']),
              ),
            },
          });
          await tx.personSourceLink.create({
            data: {
              id: crypto.randomUUID(),
              personId: action.personId,
              system: 'site-profile',
              externalId: action.accountId,
              evidence: 'Passport profile on streetlifting.pro, filled in by the account owner',
            },
          });
          await linkAccount(
            action.personId,
            action.accountId,
            'owner of the streetlifting.pro Passport profile',
          );
          await addRoles(action.personId, action.roles);
          await tx.personChange.create({
            data: { personId: action.personId, kind: 'created', actor },
          });
          result.created++;
        }
      }
    },
    { timeout: 120_000 },
  );
  return result;
}
