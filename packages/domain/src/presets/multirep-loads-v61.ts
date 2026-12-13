/**
 * ISF Technical Rules v6.1 §2.2 — Multirep load sets.
 *
 * Verbatim from v6.1 §2.2 (in force from 1 January 2027; v6.0 applied until
 * 31 December 2026 and carried the same loads):
 *
 * Men
 *   Sub-Juniors (13–17): Pull-Ups 8 kg, Dips 16 kg, Two-Lift 8 + 16 kg;
 *   Juniors (18–22) and Masters (40+): 16 kg, 24 kg, 16 + 24 kg;
 *   Open (13 and over), set 24 + 32 kg: Pull-Ups 24 kg, Dips 32 kg;
 *   Open (13 and over), set 32 + 48 kg: Pull-Ups 32 kg, Dips 48 kg.
 * Women
 *   Sub-Juniors, Juniors and Masters: 8 kg, 12 kg, 8 + 12 kg;
 *   Open: 12 kg, 16 kg, 12 + 16 kg.
 *
 * v6.1 renamed the divisions: the load set is a nomination in its own right
 * ("назван по весу гирь"), while the sport division is only the doping status
 * (Tested / Untested, see divisions-v61.ts). The former `amateur` / `pro`
 * labels therefore no longer describe a load set; the two opens sets are open
 * to every man aged 13 and over, whichever sets are held is stated in the
 * Competition Regulations (v6.1 §2.2).
 */

import type { AgeCategoryCode } from './age-categories.js';

/** One nomination of Multirep loads: the junior/masters load or one of the two open sets. */
export type MultirepLoadSet = 'standard' | 'set_24_32' | 'set_32_48';
export type MultirepLoadExercise = 'PU' | 'DI';

export interface MultirepLoadPreset {
  sex: 'M' | 'F';
  exercise: MultirepLoadExercise;
  loadSet: MultirepLoadSet;
  ageCategoryCodes: ReadonlyArray<AgeCategoryCode>;
  loadKg: number;
}

const MASTERS: ReadonlyArray<AgeCategoryCode> = [
  'masters_m1',
  'masters_m2',
  'masters_m3',
  'masters_m4',
  'masters_m5',
  'masters_m6',
];

export const ISF_V61_MULTIREP_PRESETS: ReadonlyArray<MultirepLoadPreset> = [
  // Men
  { sex: 'M', exercise: 'PU', loadSet: 'standard', ageCategoryCodes: ['youth'], loadKg: 8 },
  {
    sex: 'M',
    exercise: 'PU',
    loadSet: 'standard',
    ageCategoryCodes: ['junior', ...MASTERS],
    loadKg: 16,
  },
  { sex: 'M', exercise: 'PU', loadSet: 'set_24_32', ageCategoryCodes: ['open'], loadKg: 24 },
  { sex: 'M', exercise: 'PU', loadSet: 'set_32_48', ageCategoryCodes: ['open'], loadKg: 32 },
  { sex: 'M', exercise: 'DI', loadSet: 'standard', ageCategoryCodes: ['youth'], loadKg: 16 },
  {
    sex: 'M',
    exercise: 'DI',
    loadSet: 'standard',
    ageCategoryCodes: ['junior', ...MASTERS],
    loadKg: 24,
  },
  { sex: 'M', exercise: 'DI', loadSet: 'set_24_32', ageCategoryCodes: ['open'], loadKg: 32 },
  { sex: 'M', exercise: 'DI', loadSet: 'set_32_48', ageCategoryCodes: ['open'], loadKg: 48 },
  // Women
  {
    sex: 'F',
    exercise: 'PU',
    loadSet: 'standard',
    ageCategoryCodes: ['youth', 'junior', ...MASTERS],
    loadKg: 8,
  },
  { sex: 'F', exercise: 'PU', loadSet: 'standard', ageCategoryCodes: ['open'], loadKg: 12 },
  {
    sex: 'F',
    exercise: 'DI',
    loadSet: 'standard',
    ageCategoryCodes: ['youth', 'junior', ...MASTERS],
    loadKg: 12,
  },
  { sex: 'F', exercise: 'DI', loadSet: 'standard', ageCategoryCodes: ['open'], loadKg: 16 },
];
