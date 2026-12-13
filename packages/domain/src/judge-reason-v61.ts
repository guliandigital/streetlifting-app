import { resolveJudgeMajority } from './judge-decision.js';
import {
  resolveAttemptDecisionV61,
  type JudgeCallV61,
  type JudgeReason,
  type AttemptDecisionV61,
} from './judge-decision-v61.js';

/**
 * Canonical reason codes for ISF v6.1 red lights.
 *
 * v6.1 requires each red light to be explained (§8.1.1) and gives a majority
 * rule only for three reasons (§8.1): shoulder depth in the dip and depth and
 * knee lock-out in the squat. Everything else is a single-red no lift.
 *
 * The protocol currently stores a free-text `reasonCode`, so this module defines
 * the canonical vocabulary and maps the aliases the UI/protocol may already send.
 * An unknown or missing code is treated as "other": one red light then makes the
 * attempt a no lift, which is the safe default.
 */

export const ISF_V61_MAJORITY_REASON_CODES = [
  'dip_shoulder_depth',
  'squat_depth',
  'squat_knee_lockout',
] as const;

type MajorityReasonCode = (typeof ISF_V61_MAJORITY_REASON_CODES)[number];

const REASON_ALIASES: ReadonlyArray<readonly [string, MajorityReasonCode]> = [
  ['dip_shoulder_depth', 'dip_shoulder_depth'],
  ['dip_depth', 'dip_shoulder_depth'],
  ['shoulder_depth_dip', 'dip_shoulder_depth'],
  ['dip_shoulder', 'dip_shoulder_depth'],
  ['squat_depth', 'squat_depth'],
  ['depth_squat', 'squat_depth'],
  ['squat_knee_lockout', 'squat_knee_lockout'],
  ['squat_lockout', 'squat_knee_lockout'],
  ['lockout_squat', 'squat_knee_lockout'],
  ['squat_knee_lock', 'squat_knee_lockout'],
];

export function normalizeJudgeReasonCodeV61(code: string | null | undefined): JudgeReason {
  if (!code) return 'other';
  const normalized = code
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  for (const [alias, reason] of REASON_ALIASES) {
    if (normalized === alias) return reason;
  }
  return 'other';
}

export function toJudgeCallV61(signal: 'white' | 'red', reasonCode?: string | null): JudgeCallV61 {
  if (signal === 'white') return { signal };
  return { signal, reason: normalizeJudgeReasonCodeV61(reasonCode) };
}

/** True when the competition rulebook is v6.1 or later. */
export function isV61Rulebook(rulebook: string | null | undefined): boolean {
  if (!rulebook) return false;
  const normalized = rulebook.trim().toLowerCase().replace(/\s+/g, '');
  return normalized.includes('6.1') || normalized.includes('6-1');
}

/**
 * Decision on an attempt for a concrete competition rulebook: v6.1 uses the
 * one-red-light rule with majority reasons, earlier rulebooks keep the 2-of-3
 * majority model.
 */
export function resolveAttemptDecisionForRulebook(
  rulebook: string | null | undefined,
  calls: readonly JudgeCallV61[],
  referees = 3,
): AttemptDecisionV61 {
  if (isV61Rulebook(rulebook)) return resolveAttemptDecisionV61(calls, referees);
  return resolveJudgeMajority(
    referees,
    calls.map((call) => (call.signal === 'red' ? 'red' : 'white')),
  );
}
