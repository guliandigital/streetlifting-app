import { createHash } from 'node:crypto';

/**
 * Pure planner for the first import into the ISF ID people registry.
 * People are joined only by verified keys (archive id, app card, federation profile,
 * confirmed account claim). Names are never used to join; equal names are only reported.
 */
export type ArchiveAthlete = {
  id: string;
  nameRu: string;
  nameEn: string;
  sex: string | null;
  country: string | null;
};
export type AppAthlete = {
  id: string;
  organizationId: string;
  sourceAthleteId: string | null;
  name: string;
  surname: string;
  givenName: string;
  patronymic: string;
  sex: string | null;
  birthDate: string | null;
  birthYear: number | null;
  country: string | null;
  region: string | null;
  city: string | null;
};
export type FederationProfile = { id: string; isfId: string; athleteIds: string[] };
/** Confirmed pair from the site secretariat: ISF ID subject ↔ archive athlete. */
export type AccountClaim = { accountId: string; archiveId: string };
export type PassportAthlete = {
  id: string;
  name: string;
  birthDate: string | null;
  federationCardNumber: string | null;
};

export type PlanInput = {
  archive: ArchiveAthlete[];
  appAthletes: AppAthlete[];
  federationProfiles: FederationProfile[];
  accounts: { id: string }[];
  claims: AccountClaim[];
  passportAthletes: PassportAthlete[];
};

export type SourceKey = {
  system: 'archive' | 'app-athlete' | 'app-federation' | 'account';
  externalId: string;
  evidence: string;
};
export type PlannedPerson = {
  id: string;
  primaryKey: string;
  displayName: string;
  familyName: string | null;
  givenName: string | null;
  patronymic: string | null;
  latinName: string | null;
  aliases: string[];
  sex: 'M' | 'F' | null;
  birthDate: string | null;
  birthYear: number | null;
  country: string | null;
  region: string | null;
  city: string | null;
  fieldSources: Record<string, { system: string; externalId: string }>;
  sources: SourceKey[];
  accountId: string | null;
  roles: { role: 'athlete'; status: 'verified'; source: string }[];
};
export type PlanConflict = { keys: string[]; reason: 'several-archive-ids' | 'several-accounts' };
export type Plan = {
  people: PlannedPerson[];
  conflicts: PlanConflict[];
  sameNameGroups: { name: string; primaryKeys: string[] }[];
  /** App-only cards whose name equals another person's name: likely the same human, held for manual review. */
  heldForReview: { primaryKey: string; displayName: string; sameNameAs: string[] }[];
  excludedTestCards: string[];
  counts: {
    archive: number;
    appAthletes: number;
    appAthletesLinkedToArchive: number;
    federationProfiles: number;
    accounts: number;
    accountsWithConfirmedClaim: number;
    accountsWithoutPerson: number;
    claimsIgnored: number;
    passportAthletesForManualReview: number;
    people: number;
    conflicts: number;
    sameNameGroups: number;
    heldForReview: number;
    excludedTestCards: number;
  };
};

/** Deterministic UUID for a person derived from its primary source key; reruns produce the same id. */
export function personIdFor(primaryKey: string): string {
  const hex = createHash('sha256').update(`isf-id:person:${primaryKey}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Imported names sometimes carry a leading list index ("1 Chechel Dmitriy"); it is not part of the name. */
export function cleanName(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\d+ (?=\p{L})/u, '');
}

const sexOf = (value: string | null | undefined): 'M' | 'F' | null =>
  value === 'M' || value === 'F' ? value : null;
const single = <T>(values: (T | null | undefined)[]): T | null => {
  const known = [
    ...new Set(
      values.filter((value): value is T => value !== null && value !== undefined && value !== ''),
    ),
  ];
  return known.length === 1 ? known[0]! : null;
};

class UnionFind {
  private parent = new Map<string, string>();
  add(key: string) {
    if (!this.parent.has(key)) this.parent.set(key, key);
  }
  find(key: string): string {
    let root = key;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    let current = key;
    while (current !== root) {
      const next = this.parent.get(current)!;
      this.parent.set(current, root);
      current = next;
    }
    return root;
  }
  union(a: string, b: string) {
    this.add(a);
    this.add(b);
    const ra = this.find(a),
      rb = this.find(b);
    if (ra !== rb) this.parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
  }
  groups() {
    const result = new Map<string, string[]>();
    for (const key of this.parent.keys()) {
      const root = this.find(key);
      result.set(root, [...(result.get(root) ?? []), key]);
    }
    return [...result.values()].map((keys) => keys.sort());
  }
}

/** Order-insensitive name key: "Шамба Элла" and "Элла Шамба" compare equal. Used only for reporting and holding back. */
export function nameKey(value: string | null | undefined): string {
  return cleanName(value)
    .toLocaleLowerCase()
    .replace(/ё/g, 'е')
    .split(/[\s-]+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

/** QA cards created on production while testing releases; they are not people. */
export const isTestCard = (name: string) => /^qa(\s|$)/i.test(cleanName(name));

export function planPeopleImport(rawInput: PlanInput): Plan {
  const excludedTestCards = rawInput.appAthletes
    .filter((row) => isTestCard(row.name))
    .map((row) => row.id);
  const input = {
    ...rawInput,
    appAthletes: rawInput.appAthletes.filter((row) => !isTestCard(row.name)),
  };
  const archive = new Map(input.archive.map((row) => [row.id, row]));
  const app = new Map(input.appAthletes.map((row) => [row.id, row]));
  const accounts = new Set(input.accounts.map((row) => row.id));
  const uf = new UnionFind();
  for (const row of input.archive) uf.add(`archive:${row.id}`);
  let appLinked = 0;
  for (const row of input.appAthletes) {
    uf.add(`app-athlete:${row.id}`);
    if (row.sourceAthleteId && archive.has(row.sourceAthleteId)) {
      uf.union(`app-athlete:${row.id}`, `archive:${row.sourceAthleteId}`);
      appLinked++;
    }
  }
  for (const profile of input.federationProfiles) {
    uf.add(`app-federation:${profile.isfId}`);
    for (const athleteId of profile.athleteIds)
      if (app.has(athleteId))
        uf.union(`app-federation:${profile.isfId}`, `app-athlete:${athleteId}`);
  }
  let claimsIgnored = 0;
  const claimed = new Set<string>();
  for (const claim of input.claims) {
    if (!accounts.has(claim.accountId) || !archive.has(claim.archiveId)) {
      claimsIgnored++;
      continue;
    }
    uf.union(`account:${claim.accountId}`, `archive:${claim.archiveId}`);
    claimed.add(claim.accountId);
  }

  const people: PlannedPerson[] = [];
  const conflicts: PlanConflict[] = [];
  for (const keys of uf.groups()) {
    const byKind = (kind: string) =>
      keys.filter((key) => key.startsWith(`${kind}:`)).map((key) => key.slice(kind.length + 1));
    const archiveIds = byKind('archive'),
      appIds = byKind('app-athlete'),
      federationIds = byKind('app-federation'),
      accountIds = byKind('account');
    if (archiveIds.length > 1) {
      conflicts.push({ keys, reason: 'several-archive-ids' });
      continue;
    }
    if (accountIds.length > 1) {
      conflicts.push({ keys, reason: 'several-accounts' });
      continue;
    }
    if (!archiveIds.length && !appIds.length) continue; // a federation profile without cards, or a lone account: nothing to import
    const archived = archiveIds[0] ? archive.get(archiveIds[0])! : null;
    const cards = appIds.map((id) => app.get(id)!).sort((a, b) => a.id.localeCompare(b.id));
    const primaryKey = archived ? `archive:${archived.id}` : `app-athlete:${cards[0]!.id}`;
    const fieldSources: PlannedPerson['fieldSources'] = {};
    const from = (field: string, system: string, externalId: string) => {
      fieldSources[field] = { system, externalId };
    };
    const ruName = cleanName(archived?.nameRu),
      enName = cleanName(archived?.nameEn);
    const cardName = single(cards.map((card) => cleanName(card.name)));
    const displayName = ruName || enName || cardName || cleanName(cards[0]?.name) || '—';
    if (archived && (ruName || enName)) from('displayName', 'archive', archived.id);
    else from('displayName', 'app-athlete', cards[0]!.id);
    const latinName = enName || null;
    if (latinName) from('latinName', 'archive', archived!.id);
    const aliases = [
      ...new Set(
        [ruName, enName, ...cards.map((card) => cleanName(card.name))].filter(
          (name) => name && name !== displayName,
        ),
      ),
    ];
    const cardParts = (field: 'surname' | 'givenName' | 'patronymic') =>
      single(cards.map((card) => card[field].trim() || null));
    const sex = sexOf(archived?.sex) ?? single(cards.map((card) => sexOf(card.sex)));
    if (sex)
      from(
        'sex',
        archived && sexOf(archived.sex) ? 'archive' : 'app-athlete',
        archived && sexOf(archived.sex) ? archived.id : cards[0]!.id,
      );
    const birthDate = single(cards.map((card) => card.birthDate));
    const birthYear = birthDate
      ? Number(birthDate.slice(0, 4))
      : single(cards.map((card) => card.birthYear));
    if (birthDate || birthYear)
      from(
        'birthDate',
        'app-athlete',
        cards.find((card) => card.birthDate === birthDate || card.birthYear === birthYear)!.id,
      );
    const country =
      (archived?.country?.trim() || null) ??
      single(cards.map((card) => card.country?.trim() || null));
    if (country)
      from(
        'country',
        archived?.country?.trim() ? 'archive' : 'app-athlete',
        archived?.country?.trim() ? archived.id : cards[0]!.id,
      );
    const region = single(cards.map((card) => card.region?.trim() || null)),
      city = single(cards.map((card) => card.city?.trim() || null));
    if (region)
      from('region', 'app-athlete', cards.find((card) => card.region?.trim() === region)!.id);
    if (city) from('city', 'app-athlete', cards.find((card) => card.city?.trim() === city)!.id);
    const sources: SourceKey[] = [
      ...archiveIds.map((id) => ({
        system: 'archive' as const,
        externalId: id,
        evidence: 'ISF results archive (records-truth)',
      })),
      ...appIds.map((id) => ({
        system: 'app-athlete' as const,
        externalId: id,
        evidence:
          app.get(id)!.sourceAthleteId === archived?.id && archived
            ? 'streetlifting.app card sourceAthleteId'
            : 'streetlifting.app card',
      })),
      ...federationIds.map((id) => ({
        system: 'app-federation' as const,
        externalId: id,
        evidence: 'streetlifting.app federation registry link',
      })),
      ...accountIds.map((id) => ({
        system: 'account' as const,
        externalId: id,
        evidence: 'claim confirmed by streetlifting.pro secretariat',
      })),
    ];
    people.push({
      id: personIdFor(primaryKey),
      primaryKey,
      displayName,
      familyName: cardParts('surname'),
      givenName: cardParts('givenName'),
      patronymic: cardParts('patronymic'),
      latinName,
      aliases,
      sex,
      birthDate,
      birthYear: birthYear ?? null,
      country,
      region,
      city,
      fieldSources,
      sources,
      accountId: accountIds[0] ?? null,
      roles: [
        { role: 'athlete', status: 'verified', source: archived ? 'archive' : 'app-athlete' },
      ],
    });
  }
  people.sort((a, b) => a.primaryKey.localeCompare(b.primaryKey));

  const byName = new Map<string, Set<string>>();
  const names = new Map<string, string>();
  for (const person of people) {
    for (const name of [person.displayName, person.latinName, ...person.aliases]) {
      const key = nameKey(name);
      if (!key) continue;
      byName.set(key, new Set([...(byName.get(key) ?? []), person.primaryKey]));
      names.set(person.primaryKey, person.displayName);
    }
  }
  const sameNameGroups = [...byName.entries()]
    .filter(([, keys]) => keys.size > 1)
    .map(([name, keys]) => ({ name, primaryKeys: [...keys].sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const held = new Map<string, Set<string>>();
  for (const group of sameNameGroups)
    for (const key of group.primaryKeys.filter((key) => key.startsWith('app-athlete:')))
      held.set(
        key,
        new Set([...(held.get(key) ?? []), ...group.primaryKeys.filter((other) => other !== key)]),
      );
  const heldForReview = [...held.entries()]
    .map(([primaryKey, others]) => ({
      primaryKey,
      displayName: names.get(primaryKey) ?? '',
      sameNameAs: [...others].sort(),
    }))
    .sort((a, b) => a.primaryKey.localeCompare(b.primaryKey));
  const created = people.filter((person) => !held.has(person.primaryKey));

  return {
    people: created,
    conflicts,
    sameNameGroups,
    heldForReview,
    excludedTestCards,
    counts: {
      archive: input.archive.length,
      appAthletes: input.appAthletes.length,
      appAthletesLinkedToArchive: appLinked,
      federationProfiles: input.federationProfiles.length,
      accounts: input.accounts.length,
      accountsWithConfirmedClaim: claimed.size,
      accountsWithoutPerson: input.accounts.length - claimed.size,
      claimsIgnored,
      passportAthletesForManualReview: input.passportAthletes.length,
      people: created.length,
      conflicts: conflicts.length,
      sameNameGroups: sameNameGroups.length,
      heldForReview: heldForReview.length,
      excludedTestCards: excludedTestCards.length,
    },
  };
}
