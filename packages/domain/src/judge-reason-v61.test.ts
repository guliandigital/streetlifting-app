import { describe, expect, it } from 'vitest';
import {
  ISF_V61_MAJORITY_REASON_CODES,
  isV61Rulebook,
  normalizeJudgeReasonCodeV61,
  resolveAttemptDecisionForRulebook,
  toJudgeCallV61,
} from './judge-reason-v61.js';

describe('normalizeJudgeReasonCodeV61', () => {
  it('maps every canonical majority reason code', () => {
    for (const code of ISF_V61_MAJORITY_REASON_CODES) {
      expect(normalizeJudgeReasonCodeV61(code)).toBe(code);
    }
  });

  it('maps aliases and normalizes case, spaces and hyphens', () => {
    expect(normalizeJudgeReasonCodeV61('DIP-DEPTH')).toBe('dip_shoulder_depth');
    expect(normalizeJudgeReasonCodeV61(' squat depth ')).toBe('squat_depth');
    expect(normalizeJudgeReasonCodeV61('squat-lockout')).toBe('squat_knee_lockout');
    expect(normalizeJudgeReasonCodeV61('Lockout_Squat')).toBe('squat_knee_lockout');
  });

  it('treats unknown or missing codes as other', () => {
    expect(normalizeJudgeReasonCodeV61('kipping')).toBe('other');
    expect(normalizeJudgeReasonCodeV61('')).toBe('other');
    expect(normalizeJudgeReasonCodeV61(null)).toBe('other');
    expect(normalizeJudgeReasonCodeV61(undefined)).toBe('other');
  });
});

describe('toJudgeCallV61', () => {
  it('keeps white calls without a reason', () => {
    expect(toJudgeCallV61('white')).toEqual({ signal: 'white' });
    expect(toJudgeCallV61('white', 'squat_depth')).toEqual({ signal: 'white' });
  });

  it('attaches the normalized reason to red calls', () => {
    expect(toJudgeCallV61('red', 'squat_depth')).toEqual({
      signal: 'red',
      reason: 'squat_depth',
    });
    expect(toJudgeCallV61('red')).toEqual({ signal: 'red', reason: 'other' });
  });
});

describe('isV61Rulebook', () => {
  it('recognizes v6.1 spellings and rejects other rulebooks', () => {
    expect(isV61Rulebook('ISF-v6.1')).toBe(true);
    expect(isV61Rulebook('ISF v6.1')).toBe(true);
    expect(isV61Rulebook('isf-6-1')).toBe(true);
    expect(isV61Rulebook('ISF-v5.1')).toBe(false);
    expect(isV61Rulebook('ISF v5.2')).toBe(false);
    expect(isV61Rulebook(null)).toBe(false);
    expect(isV61Rulebook(undefined)).toBe(false);
  });
});

describe('resolveAttemptDecisionForRulebook', () => {
  it('keeps the 2-of-3 majority for v5.1 competitions', () => {
    expect(
      resolveAttemptDecisionForRulebook('ISF-v5.1', [
        { signal: 'white' },
        { signal: 'white' },
        { signal: 'red' },
      ]),
    ).toBe('good_lift');
    expect(
      resolveAttemptDecisionForRulebook('ISF-v5.1', [
        { signal: 'white' },
        { signal: 'red' },
        { signal: 'red' },
      ]),
    ).toBe('no_lift');
  });

  it('applies the v6.1 one-red-light rule when the rulebook is v6.1', () => {
    expect(
      resolveAttemptDecisionForRulebook('ISF-v6.1', [
        { signal: 'white' },
        { signal: 'white' },
        { signal: 'red', reason: 'other' },
      ]),
    ).toBe('no_lift');
    expect(
      resolveAttemptDecisionForRulebook('ISF-v6.1', [
        { signal: 'white' },
        { signal: 'white' },
        { signal: 'red', reason: 'dip_shoulder_depth' },
      ]),
    ).toBe('good_lift');
    expect(
      resolveAttemptDecisionForRulebook('ISF-v6.1', [
        { signal: 'white' },
        { signal: 'red', reason: 'squat_depth' },
        { signal: 'red', reason: 'squat_knee_lockout' },
      ]),
    ).toBe('good_lift');
  });

  it('is pending until all referees have signalled', () => {
    expect(
      resolveAttemptDecisionForRulebook('ISF-v6.1', [{ signal: 'white' }, { signal: 'white' }], 3),
    ).toBe('pending');
  });
});
