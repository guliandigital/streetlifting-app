import { describe, expect, it } from 'vitest';
import {
  countryCode,
  planSiteImport,
  type ExistingPerson,
  type SiteProfile,
} from './people-site.js';

const archived: ExistingPerson = {
  id: 'p1',
  number: 'ISF-000001',
  names: ['Шамба Элла', 'Shamba Ella'],
  archiveIds: ['ath-1'],
  accountId: null,
};
const profile = (subject: string, overrides: Partial<SiteProfile> = {}): SiteProfile => ({
  subject,
  fullName: 'Иванов Иван',
  fullNameLatin: 'Ivanov Ivan',
  cardKey: '',
  data: {
    roles: ['referee', 'organizer'],
    branch_level: 'national',
    official_category: 'National referee',
    country: 'RU',
    sex: 'M',
  },
  ...overrides,
});

describe('site people import plan', () => {
  it('links the account of a confirmed claim and adds the declared roles', () => {
    const plan = planSiteImport(
      {
        claims: [{ subject: 'acc-1', card_key: 'ath-1', status: 'verified' }],
        profiles: [
          profile('acc-1', { fullName: 'Шамба Элла', data: { roles: ['athlete', 'referee'] } }),
        ],
      },
      [archived],
      new Set(['acc-1']),
    );
    expect(plan.actions).toEqual([
      expect.objectContaining({
        kind: 'link-account',
        accountId: 'acc-1',
        personId: 'p1',
        archiveId: 'ath-1',
      }),
    ]);
    expect(plan.actions[0]?.roles.map((role) => role.role)).toEqual(['athlete', 'referee']);
  });

  it('holds a profile whose claim is pending or whose name equals an existing person', () => {
    const plan = planSiteImport(
      {
        claims: [{ subject: 'acc-2', card_key: 'ath-9', status: 'pending' }],
        profiles: [
          profile('acc-2'),
          profile('acc-3', { fullName: 'Элла Шамба', fullNameLatin: '' }),
        ],
      },
      [archived],
      new Set(['acc-2', 'acc-3']),
    );
    expect(plan.actions).toEqual([]);
    expect(plan.held.map((row) => [row.accountId, row.reason])).toEqual([
      ['acc-2', 'claim-pending'],
      ['acc-3', 'namesake'],
    ]);
  });

  it('creates a person for an official with no card, roles declared, IOC country', () => {
    const plan = planSiteImport(
      { claims: [], profiles: [profile('acc-4')] },
      [archived],
      new Set(['acc-4']),
    );
    expect(plan.actions).toEqual([
      expect.objectContaining({
        kind: 'create',
        displayName: 'Иванов Иван',
        country: 'RUS',
        roles: [
          { role: 'organizer', level: 'national', evidence: null },
          { role: 'referee', level: 'national', evidence: 'National referee' },
        ],
      }),
    ]);
    expect(countryCode('VN')).toBe('VIE');
  });

  it('ignores subjects that are not ISF ID accounts', () => {
    const plan = planSiteImport({ claims: [], profiles: [profile('ghost')] }, [], new Set());
    expect(plan.ignored).toEqual([{ accountId: 'ghost', reason: 'not-an-account' }]);
  });
});
