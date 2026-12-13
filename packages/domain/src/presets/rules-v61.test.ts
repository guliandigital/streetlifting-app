import { describe, expect, it } from 'vitest';
import { ISF_V61_MULTIREP_PRESETS } from './multirep-loads-v61.js';
import { ISF_V61_SPORT_DIVISIONS } from './divisions-v61.js';

const row = (
  sex: 'M' | 'F',
  exercise: 'PU' | 'DI',
  loadSet: 'standard' | 'set_24_32' | 'set_32_48',
) =>
  ISF_V61_MULTIREP_PRESETS.filter(
    (item) => item.sex === sex && item.exercise === exercise && item.loadSet === loadSet,
  );

const loadFor = (
  sex: 'M' | 'F',
  exercise: 'PU' | 'DI',
  loadSet: 'standard' | 'set_24_32' | 'set_32_48',
  age: string,
) => {
  const matches = row(sex, exercise, loadSet).filter((item) =>
    item.ageCategoryCodes.includes(age as never),
  );
  expect(matches, `${sex} ${exercise} ${loadSet} ${age}`).toHaveLength(1);
  return matches[0]!.loadKg;
};

describe('ISF v6.1 Multirep load sets (§2.2)', () => {
  it('men Sub-Juniors use 8 kg pull-ups / 16 kg dips', () => {
    expect(loadFor('M', 'PU', 'standard', 'youth')).toBe(8);
    expect(loadFor('M', 'DI', 'standard', 'youth')).toBe(16);
  });

  it('men Juniors and Masters use 16 / 24 kg', () => {
    for (const age of [
      'junior',
      'masters_m1',
      'masters_m2',
      'masters_m3',
      'masters_m4',
      'masters_m5',
      'masters_m6',
    ]) {
      expect(loadFor('M', 'PU', 'standard', age)).toBe(16);
      expect(loadFor('M', 'DI', 'standard', age)).toBe(24);
    }
  });

  it('men Open has two named sets, both open to every man 13+', () => {
    expect(loadFor('M', 'PU', 'set_24_32', 'open')).toBe(24);
    expect(loadFor('M', 'DI', 'set_24_32', 'open')).toBe(32);
    expect(loadFor('M', 'PU', 'set_32_48', 'open')).toBe(32);
    expect(loadFor('M', 'DI', 'set_32_48', 'open')).toBe(48);
    // The two sets are nominations of their own: no "amateur"/"pro" division field.
    for (const item of ISF_V61_MULTIREP_PRESETS) {
      expect(item).not.toHaveProperty('division');
    }
  });

  it('women use 8 / 12 kg in Sub-Juniors, Juniors and Masters, and 12 / 16 kg in Open', () => {
    for (const age of ['youth', 'junior', 'masters_m1', 'masters_m6']) {
      expect(loadFor('F', 'PU', 'standard', age)).toBe(8);
      expect(loadFor('F', 'DI', 'standard', age)).toBe(12);
    }
    expect(loadFor('F', 'PU', 'standard', 'open')).toBe(12);
    expect(loadFor('F', 'DI', 'standard', 'open')).toBe(16);
  });
});

describe('ISF v6.1 sport divisions (§3.5, §10.2)', () => {
  it('has Tested, Untested and Adaptive', () => {
    expect(ISF_V61_SPORT_DIVISIONS.map((division) => division.code)).toEqual([
      'tested',
      'untested',
      'adaptive',
    ]);
  });

  it('keeps ISF records for Tested and Untested, not for Adaptive', () => {
    const byCode = new Map(ISF_V61_SPORT_DIVISIONS.map((division) => [division.code, division]));
    expect(byCode.get('tested')?.isfRecords).toBe(true);
    expect(byCode.get('untested')?.isfRecords).toBe(true);
    expect(byCode.get('adaptive')?.isfRecords).toBe(false);
    expect(byCode.get('tested')?.dopingControl).toBe(true);
    expect(byCode.get('untested')?.dopingControl).toBe(false);
  });
});
