import { describe, expect, it } from 'vitest';
import {
  isSplitDecisionV61,
  resolveAttemptDecisionV61,
  type JudgeCallV61,
} from './judge-decision-v61.js';

const white: JudgeCallV61 = { signal: 'white' };
const other: JudgeCallV61 = { signal: 'red', reason: 'other' };
const dipDepth: JudgeCallV61 = { signal: 'red', reason: 'dip_shoulder_depth' };
const squatDepth: JudgeCallV61 = { signal: 'red', reason: 'squat_depth' };
const squatLockout: JudgeCallV61 = { signal: 'red', reason: 'squat_knee_lockout' };

describe('resolveAttemptDecisionV61 (ISF v6.1 §8.1)', () => {
  it('is pending until all three referees have signalled', () => {
    expect(resolveAttemptDecisionV61([])).toBe('pending');
    expect(resolveAttemptDecisionV61([white])).toBe('pending');
    expect(resolveAttemptDecisionV61([white, white])).toBe('pending');
  });

  it('is a good lift when all lights are white', () => {
    expect(resolveAttemptDecisionV61([white, white, white])).toBe('good_lift');
  });

  it('is a no lift on one red light for a non-majority reason', () => {
    expect(resolveAttemptDecisionV61([white, white, other])).toBe('no_lift');
    expect(resolveAttemptDecisionV61([white, other, other])).toBe('no_lift');
  });

  it('is a good lift when a single red light is given for a majority reason', () => {
    expect(resolveAttemptDecisionV61([white, white, dipDepth])).toBe('good_lift');
    expect(resolveAttemptDecisionV61([white, white, squatDepth])).toBe('good_lift');
    expect(resolveAttemptDecisionV61([white, white, squatLockout])).toBe('good_lift');
  });

  it('is a no lift when two referees give the same majority reason', () => {
    expect(resolveAttemptDecisionV61([white, dipDepth, dipDepth])).toBe('no_lift');
    expect(resolveAttemptDecisionV61([squatDepth, squatDepth, squatLockout])).toBe('no_lift');
  });

  it('does not add up different majority reasons (depth + lock-out in the squat)', () => {
    expect(resolveAttemptDecisionV61([white, squatDepth, squatLockout])).toBe('good_lift');
    expect(resolveAttemptDecisionV61([dipDepth, squatDepth, squatLockout])).toBe('good_lift');
  });

  it('counts a majority reason together with a non-majority red light as a no lift', () => {
    expect(resolveAttemptDecisionV61([dipDepth, dipDepth, other])).toBe('no_lift');
  });
});

describe('isSplitDecisionV61 (§§7.9, 8.8)', () => {
  it('is true only when white and red lights are mixed', () => {
    expect(isSplitDecisionV61([white, white, other])).toBe(true);
    expect(isSplitDecisionV61([white, dipDepth, dipDepth])).toBe(true);
    expect(isSplitDecisionV61([white, white, white])).toBe(false);
    expect(isSplitDecisionV61([other, dipDepth, squatDepth])).toBe(false);
  });

  it('is false while the decision is not complete', () => {
    expect(isSplitDecisionV61([white])).toBe(false);
    expect(isSplitDecisionV61([red0()])).toBe(false);
  });
});

function red0(): JudgeCallV61 {
  return { signal: 'red', reason: 'other' };
}
