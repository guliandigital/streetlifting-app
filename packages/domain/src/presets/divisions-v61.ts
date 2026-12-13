/**
 * ISF Technical Rules v6.1 §3.5 — sport divisions.
 *
 * A division is the athlete's doping-control status; it does not pick a
 * Multirep load set (the load set is a separate nomination named by kettlebell
 * weight, see multirep-loads-v61.ts):
 *
 *   Tested   — with doping control (WADA Code, anti-doping declaration, samples);
 *              results count in the ISF Tested ranking;
 *   Untested — without doping control (no samples, no anti-doping declaration);
 *              results count in the separate ISF Untested ranking;
 *   Adaptive — athletes with confirmed health impairments; participation
 *              requires approval by the organizers and the ISF; results are
 *              recorded separately and no ISF records are kept. Whether the
 *              Adaptive division is held with doping control is stated in the
 *              Competition Regulations (then the Tested-division rules apply).
 *
 * An athlete may be entered in both Tested and Untested only where the
 * Competition Regulations allow it (§3.5). ISF records are not divided by the
 * Tested/Untested division (§10.2): records are kept by discipline, sex,
 * bodyweight and age category, and the Adaptive division has no ISF records.
 */

export type SportDivisionCode = 'tested' | 'untested' | 'adaptive';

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
  {
    code: 'adaptive',
    labelEn: 'Adaptive',
    labelRu: 'Адаптивный',
    dopingControl: false,
    isfRecords: false,
  },
];
