/**
 * ISF Technical Rules v6.1 §§8.1, 8.1.1, 9.4 — decision on an attempt.
 *
 * v6.1 changed the decision rule compared with the 2-of-3 majority model:
 *
 *   - one referee's red light makes the attempt a no lift;
 *   - a majority (at least two red lights for the SAME reason) is required only
 *     for shoulder depth in the dip and depth and knee lock-out in the squat;
 *     a red light for depth plus another for lock-out in the squat is not a
 *     no lift;
 *   - each red light must be explained with a reason indicator or a colour card
 *     (red, black, yellow, blue);
 *   - the Chief Referee announces the decision;
 *   - only a split decision (different lights) may be appealed; the Jury may
 *     also change a decision on its own initiative for a serious referee
 *     mistake, by majority, right after the attempt (§§7.9, 8.8).
 *
 * The function is pure and version-explicit; the runtime keeps using
 * `resolveJudgeMajority` until the federation rule pack is switched over.
 */

export type JudgeSignal = 'white' | 'red';

/** Reason for which v6.1 requires at least two red lights for the same reason. */
export type MajorityReason = 'dip_shoulder_depth' | 'squat_depth' | 'squat_knee_lockout';

/** Any other reason: a single red light is enough to make the attempt a no lift. */
export type JudgeReason = MajorityReason | 'other';

export interface JudgeCallV61 {
  signal: JudgeSignal;
  /**
   * Reason shown by the referee with the red light. Required for a red signal in
   * the protocol; an unexplained red light is treated as a non-majority reason.
   */
  reason?: JudgeReason;
}

export type AttemptDecisionV61 = 'good_lift' | 'no_lift' | 'pending';

const MAJORITY_REASONS: ReadonlySet<JudgeReason> = new Set<JudgeReason>([
  'dip_shoulder_depth',
  'squat_depth',
  'squat_knee_lockout',
]);

const isMajorityReason = (reason: JudgeReason | undefined): reason is MajorityReason =>
  reason !== undefined && MAJORITY_REASONS.has(reason);

/**
 * Decision on one attempt under v6.1. Returns `pending` until all referees have
 * signalled. A red light outside the majority reasons makes the attempt a no
 * lift at once; majority reasons only decide when two referees give the same
 * reason.
 */
export function resolveAttemptDecisionV61(
  calls: readonly JudgeCallV61[],
  referees = 3,
): AttemptDecisionV61 {
  if (calls.length < referees) return 'pending';

  const reds = calls.filter((call) => call.signal === 'red');
  if (reds.length === 0) return 'good_lift';

  // A single red light for any other reason is a no lift.
  if (reds.some((call) => !isMajorityReason(call.reason))) return 'no_lift';

  const counts = new Map<MajorityReason, number>();
  for (const call of reds) {
    const reason = call.reason as MajorityReason;
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  // Two red lights for different majority reasons do not add up: e.g. one red for
  // squat depth and one for knee lock-out is not a no lift (§8.1).
  return [...counts.values()].some((count) => count >= 2) ? 'no_lift' : 'good_lift';
}

/** True when the attempt produced a split decision, the only case that can be appealed. */
export function isSplitDecisionV61(calls: readonly JudgeCallV61[], referees = 3): boolean {
  if (calls.length < referees) return false;
  return (
    calls.some((call) => call.signal === 'white') && calls.some((call) => call.signal === 'red')
  );
}
