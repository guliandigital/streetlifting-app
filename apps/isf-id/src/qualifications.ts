/**
 * Committee-approved qualifications from streetlifting.pro become verified roles in ISF ID.
 *
 * The site publishes approved exams (`/api/certificates/?op=qualifications`, bearer token): ISF ID account
 * (subject), role, category, decision date, qualification certificate, revoked flag. The person is found
 * only through the linked ISF ID account — never by name. A role verified by anything other than the site
 * committee is left alone; a revoked or expired qualification returns the role it verified to "declared".
 */
export type SiteQualification = {
  attempt: number;
  subject: string;
  role: 'referee' | 'secretary';
  category: string;
  qualifiedAt: string;
  validUntil: string;
  certificate: string;
  revoked: boolean;
};

export type CurrentRole = {
  role: string;
  level: string | null;
  status: string;
  verifiedBy: string | null;
};

export type PersonForSync = { id: string; number: string; roles: CurrentRole[] };

export type QualificationAction =
  | {
      kind: 'verify';
      personId: string;
      number: string;
      role: string;
      level: string | null;
      validFrom: string;
      validTo: string | null;
      evidence: string;
      verifiedBy: string;
      create: boolean;
    }
  | {
      kind: 'unverify';
      personId: string;
      number: string;
      role: string;
      verifiedBy: string;
      reason: string;
    };

export type QualificationPlan = {
  actions: QualificationAction[];
  held: { subject: string; role: string; certificate: string; reason: string }[];
  unchanged: number;
};

export const SOURCE = 'site-committee';
const RANK: Record<string, number> = { regional: 1, national: 2, international: 3 };

/** referee-national → national; secretary qualifications carry no level of their own. */
export function levelOf(q: SiteQualification): string | null {
  if (q.role !== 'referee') return null;
  const level = q.category.replace(/^referee-/, '');
  return RANK[level] ? level : null;
}

const active = (q: SiteQualification, today: string) =>
  !q.revoked && (!q.validUntil || q.validUntil >= today);
const verifiedByOf = (q: SiteQualification) =>
  `${SOURCE}:${q.certificate || `attempt-${q.attempt}`}`;

function evidenceOf(q: SiteQualification): string {
  const what = q.role === 'referee' ? `referee category ${q.category}` : 'competition secretary';
  return `ISF committee approved ${what} on ${q.qualifiedAt}; qualification certificate ${q.certificate || '—'} (streetlifting.pro exam attempt ${q.attempt})`;
}

/** Best active qualification per person and role: highest level, then the latest decision. */
function best(list: SiteQualification[]): SiteQualification {
  return [...list].sort(
    (a, b) =>
      (RANK[levelOf(b) ?? ''] ?? 0) - (RANK[levelOf(a) ?? ''] ?? 0) ||
      b.qualifiedAt.localeCompare(a.qualifiedAt),
  )[0]!;
}

export function planQualificationSync(
  feed: SiteQualification[],
  peopleByAccount: Map<string, PersonForSync>,
  today: string,
): QualificationPlan {
  const plan: QualificationPlan = { actions: [], held: [], unchanged: 0 };
  const groups = new Map<string, SiteQualification[]>();
  for (const q of feed) {
    if (!q.subject || !['referee', 'secretary'].includes(q.role)) continue;
    const key = `${q.subject}|${q.role}`;
    groups.set(key, [...(groups.get(key) ?? []), q]);
  }
  for (const list of groups.values()) {
    const { subject, role } = list[0]!;
    const person = peopleByAccount.get(subject);
    const live = list.filter((q) => active(q, today));
    if (!person) {
      if (live.length)
        plan.held.push({
          subject,
          role,
          certificate: best(live).certificate,
          reason: 'no_person_for_account',
        });
      continue;
    }
    const current = person.roles.find((r) => r.role === role) ?? null;
    const ours = current?.verifiedBy?.startsWith(`${SOURCE}:`) ?? false;
    if (current?.status === 'verified' && !ours) {
      if (live.length)
        plan.held.push({
          subject,
          role,
          certificate: best(live).certificate,
          reason: 'verified_elsewhere',
        });
      else plan.unchanged += 1;
      continue;
    }
    if (!live.length) {
      if (current?.status === 'verified' && ours)
        plan.actions.push({
          kind: 'unverify',
          personId: person.id,
          number: person.number,
          role,
          verifiedBy: current.verifiedBy!,
          reason: 'qualification revoked or expired',
        });
      else plan.unchanged += 1;
      continue;
    }
    const q = best(live);
    const level = levelOf(q) ?? current?.level ?? null;
    const verifiedBy = verifiedByOf(q);
    if (
      current?.status === 'verified' &&
      current.verifiedBy === verifiedBy &&
      current.level === level
    ) {
      plan.unchanged += 1;
      continue;
    }
    plan.actions.push({
      kind: 'verify',
      personId: person.id,
      number: person.number,
      role,
      level,
      validFrom: q.qualifiedAt,
      validTo: q.validUntil || null,
      evidence: evidenceOf(q),
      verifiedBy,
      create: !current,
    });
  }
  return plan;
}
