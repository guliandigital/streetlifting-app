import { describe, expect, it } from 'vitest';
import {
  cleanName,
  personIdFor,
  planPeopleImport,
  type AppAthlete,
  type PlanInput,
} from './people-plan.js';
import { formatPersonNumber } from './people.js';

const card = (id: string, extra: Partial<AppAthlete> = {}): AppAthlete => ({
  id,
  organizationId: 'org-1',
  sourceAthleteId: null,
  name: 'Иванов Иван',
  surname: 'Иванов',
  givenName: 'Иван',
  patronymic: '',
  sex: 'M',
  birthDate: null,
  birthYear: null,
  country: null,
  region: null,
  city: null,
  ...extra,
});
const empty: PlanInput = {
  archive: [],
  appAthletes: [],
  federationProfiles: [],
  accounts: [],
  claims: [],
  passportAthletes: [],
};

describe('people import plan', () => {
  it('joins an archive athlete with its app cards and keeps one person', () => {
    const plan = planPeopleImport({
      ...empty,
      archive: [
        { id: 'ath-1', nameRu: 'Петров Пётр', nameEn: '1 Petrov Petr', sex: 'M', country: 'RUS' },
      ],
      appAthletes: [
        card('a1', { sourceAthleteId: 'ath-1', birthDate: '1990-05-01', city: 'Москва' }),
        card('a2', { sourceAthleteId: 'ath-1', organizationId: 'org-2', birthDate: '1990-05-01' }),
      ],
    });
    expect(plan.people).toHaveLength(1);
    const [person] = plan.people;
    expect(person).toMatchObject({
      displayName: 'Петров Пётр',
      latinName: 'Petrov Petr',
      sex: 'M',
      country: 'RUS',
      birthDate: '1990-05-01',
      birthYear: 1990,
      city: 'Москва',
    });
    expect(person!.sources.map((source) => `${source.system}:${source.externalId}`)).toEqual([
      'archive:ath-1',
      'app-athlete:a1',
      'app-athlete:a2',
    ]);
    expect(person!.id).toBe(personIdFor('archive:ath-1'));
  });

  it('never joins people by equal names; app-only namesakes are held for review', () => {
    const plan = planPeopleImport({
      ...empty,
      appAthletes: [card('a1'), card('a2', { organizationId: 'org-2', name: 'Иван Иванов' })],
    });
    expect(plan.people).toHaveLength(0);
    expect(plan.sameNameGroups).toEqual([
      { name: 'иван иванов', primaryKeys: ['app-athlete:a1', 'app-athlete:a2'] },
    ]);
    expect(plan.heldForReview.map((row) => row.primaryKey)).toEqual([
      'app-athlete:a1',
      'app-athlete:a2',
    ]);
  });

  it('keeps the archive person and holds back an unlinked app card with the swapped name', () => {
    const plan = planPeopleImport({
      ...empty,
      archive: [
        {
          id: 'ath-e2891cc358',
          nameRu: 'Шамба Элла',
          nameEn: 'Shamba Ella',
          sex: 'F',
          country: 'ABH',
        },
      ],
      appAthletes: [
        card('a1', { name: 'Элла Шамба', sex: 'F' }),
        card('qa', { name: 'QA Production Athlete' }),
      ],
    });
    expect(plan.people.map((person) => person.primaryKey)).toEqual(['archive:ath-e2891cc358']);
    expect(plan.heldForReview).toEqual([
      {
        primaryKey: 'app-athlete:a1',
        displayName: 'Элла Шамба',
        sameNameAs: ['archive:ath-e2891cc358'],
      },
    ]);
    expect(plan.excludedTestCards).toEqual(['qa']);
  });

  it('joins cards through a federation profile and drops disagreeing birth dates', () => {
    const plan = planPeopleImport({
      ...empty,
      appAthletes: [
        card('a1', { birthDate: '1990-01-01' }),
        card('a2', { birthDate: '1991-01-01' }),
      ],
      federationProfiles: [{ id: 'f1', isfId: 'ISF-ABC', athleteIds: ['a1', 'a2'] }],
    });
    expect(plan.people).toHaveLength(1);
    expect(plan.people[0]!.birthDate).toBeNull();
  });

  it('refuses a cluster that would merge two archive athletes', () => {
    const plan = planPeopleImport({
      ...empty,
      archive: [
        { id: 'ath-1', nameRu: 'А', nameEn: 'A', sex: 'M', country: null },
        { id: 'ath-2', nameRu: 'Б', nameEn: 'B', sex: 'M', country: null },
      ],
      appAthletes: [
        card('a1', { sourceAthleteId: 'ath-1' }),
        card('a2', { sourceAthleteId: 'ath-2' }),
      ],
      federationProfiles: [{ id: 'f1', isfId: 'ISF-X', athleteIds: ['a1', 'a2'] }],
    });
    expect(plan.people).toHaveLength(0);
    expect(plan.conflicts).toEqual([expect.objectContaining({ reason: 'several-archive-ids' })]);
  });

  it('links an account only through a confirmed claim', () => {
    const plan = planPeopleImport({
      ...empty,
      archive: [
        { id: 'ath-1', nameRu: 'Петров Пётр', nameEn: 'Petrov Petr', sex: 'M', country: 'RUS' },
      ],
      accounts: [{ id: 'acc-1' }, { id: 'acc-2' }],
      claims: [
        { accountId: 'acc-1', archiveId: 'ath-1' },
        { accountId: 'acc-9', archiveId: 'ath-1' },
      ],
    });
    expect(plan.people[0]!.accountId).toBe('acc-1');
    expect(plan.counts).toMatchObject({
      accountsWithConfirmedClaim: 1,
      accountsWithoutPerson: 1,
      claimsIgnored: 1,
    });
  });

  it('formats numbers and cleans list indexes from names', () => {
    expect(formatPersonNumber(123n)).toBe('ISF-000123');
    expect(cleanName(' 12  Chechel   Dmitriy ')).toBe('Chechel Dmitriy');
  });
});
