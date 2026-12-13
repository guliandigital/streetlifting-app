/**
 * ISF Technical Rules v6.1 §3.5 — sport divisions.
 *
 * Based on the published v6.1 editions (§3.5, §10.2 and the official v6.1
 * change list): only two sport divisions exist.
 *
 *   Tested   — with doping control (WADA Code, anti-doping declaration,
 *              samples); results count in the ISF Tested ranking and records;
 *   Untested — without doping control (no samples, no declaration); results
 *              count in the separate ISF Untested ranking and records.
 *
 * The separate Adaptive division is removed: athletes with disabilities compete
 * in the Tested or Untested division under the same rules and their results
 * count toward rankings and records; a leg prosthesis or brace counts as part
 * of the body at the weigh-in and on the platform, and the arm strap on a hand
 * missing at least half of the fingers is allowed in any division.
 *
 * An athlete may be entered in both Tested and Untested only where the
 * Competition Regulations allow it (§3.5). ISF records are kept separately for
 * the Tested and Untested divisions (§10.2): a result counts toward the records
 * of the division in which the athlete competed, and for an athlete entered in
 * both — toward both. All records set before version 6.0 are Untested-division
 * records; a Tested-division record is registered only after a negative doping
 * test of the athlete at that competition and, as the first record in the
 * category, under §10.3 (at least the CMS standard).
 */

export type SportDivisionCode = 'tested' | 'untested';

export interface SportDivisionPreset {
  code: SportDivisionCode;
  labelEn: string;
  labelRu: string;
  dopingControl: boolean;
  isfRecords: boolean;
}

export const ISF_V61_SPORT_DIVISIONS: ReadonlyArray<SportDivisionPreset> = [
  {
    code: 'tested',
    labelEn: 'Tested (with doping control)',
    labelRu: 'Tested (с допинг-контролем)',
    dopingControl: true,
    isfRecords: true,
  },
  {
    code: 'untested',
    labelEn: 'Untested (without doping control)',
    labelRu: 'Untested (без допинг-контроля)',
    dopingControl: false,
    isfRecords: true,
  },
];
