import { describe, expect, it } from 'vitest';
import {
  planQualificationSync,
  type PersonForSync,
  type SiteQualification,
} from './qualifications.js';

const q = (over: Partial<SiteQualification> = {}): SiteQualification => ({
  attempt: 3,
  subject: 'acc-1',
  role: 'referee',
  category: 'referee-national',
  qualifiedAt: '2026-12-12',
  validUntil: '2030-12-12',
  certificate: 'ISF-KC-2026-000003-Q',
  revoked: false,
  ...over,
});
const person = (roles: PersonForSync['roles'] = []): Map<string, PersonForSync> =>
  new Map([['acc-1', { id: 'p1', number: 'ISF-003465', roles }]]);
const TODAY = '2026-12-12';

describe('planQualificationSync', () => {
  it('verifies a declared role with the committee level', () => {
    const plan = planQualificationSync(
      [q()],
      person([{ role: 'referee', level: 'regional', status: 'declared', verifiedBy: null }]),
      TODAY,
    );
    expect(plan.actions).toEqual([
      expect.objectContaining({
        kind: 'verify',
        role: 'referee',
        level: 'national',
        create: false,
        verifiedBy: 'site-committee:ISF-KC-2026-000003-Q',
        validTo: '2030-12-12',
      }),
    ]);
  });

  it('creates the role when the person has none and keeps secretary level', () => {
    const plan = planQualificationSync(
      [q({ role: 'secretary', category: 'secretary' })],
      person([]),
      TODAY,
    );
    expect(plan.actions[0]).toMatchObject({
      kind: 'verify',
      role: 'secretary',
      level: null,
      create: true,
    });
  });

  it('is idempotent', () => {
    const plan = planQualificationSync(
      [q()],
      person([
        {
          role: 'referee',
          level: 'national',
          status: 'verified',
          verifiedBy: 'site-committee:ISF-KC-2026-000003-Q',
        },
      ]),
      TODAY,
    );
    expect(plan).toMatchObject({ actions: [], unchanged: 1 });
  });

  it('takes the highest level among several approvals', () => {
    const plan = planQualificationSync(
      [
        q({
          category: 'referee-regional',
          attempt: 9,
          certificate: 'R',
          qualifiedAt: '2026-12-20',
        }),
        q(),
      ],
      person([]),
      TODAY,
    );
    expect(plan.actions[0]).toMatchObject({
      level: 'national',
      verifiedBy: 'site-committee:ISF-KC-2026-000003-Q',
    });
  });

  it('never matches by name: unknown account is held', () => {
    const plan = planQualificationSync([q({ subject: 'acc-2' })], person([]), TODAY);
    expect(plan.held).toEqual([expect.objectContaining({ reason: 'no_person_for_account' })]);
  });

  it('leaves a role verified by someone else', () => {
    const plan = planQualificationSync(
      [q()],
      person([
        {
          role: 'referee',
          level: 'international',
          status: 'verified',
          verifiedBy: 'manual:secretariat',
        },
      ]),
      TODAY,
    );
    expect(plan.held[0]?.reason).toBe('verified_elsewhere');
    expect(plan.actions).toEqual([]);
  });

  it('returns a revoked or expired qualification to declared', () => {
    const roles = [
      {
        role: 'referee',
        level: 'national',
        status: 'verified',
        verifiedBy: 'site-committee:ISF-KC-2026-000003-Q',
      },
    ];
    expect(
      planQualificationSync([q({ revoked: true })], person(roles), TODAY).actions[0],
    ).toMatchObject({ kind: 'unverify' });
    expect(
      planQualificationSync([q({ validUntil: '2026-01-01' })], person(roles), TODAY).actions[0],
    ).toMatchObject({ kind: 'unverify' });
  });
});
