// M4-02 : sélection des règles de pénurie, de cessation, de rappel et d'incident RSD (M4 §6, §12-1).
// REQ-M4-021, REQ-M4-022, REQ-M4-023, REQ-M4-027, REQ-M4-007, REQ-M4-009, REQ-M4-040 à REQ-M4-045.
import { describe, expect, it } from 'vitest';
import { featureFlagIssues } from '../../src/index.js';
import {
  M4_DEADLINE_RULES,
  M4_FEATURE_FLAGS,
  m4FeatureFlag,
  m4Manifest,
  m4AddMonths,
  recallClassRules,
  rsdIncidentRules,
  selectDiscontinuationRule,
  selectShortageRule,
} from '../../src/m4/index.js';

const codes = new Set(M4_DEADLINE_RULES.map((r) => r.code));

describe('m4AddMonths (au jour précédent si le jour n’existe pas)', () => {
  it('ajoute et retranche des mois, fins de mois et 29 février', () => {
    expect(m4AddMonths('2027-01-15', 6)).toBe('2027-07-15');
    expect(m4AddMonths('2027-09-01', -6)).toBe('2027-03-01');
    expect(m4AddMonths('2027-08-31', -6)).toBe('2027-02-28');
    expect(m4AddMonths('2028-08-31', -6)).toBe('2028-02-29');
    expect(m4AddMonths('2028-02-29', 12)).toBe('2029-02-28');
    expect(m4AddMonths('2027-12-31', 2)).toBe('2028-02-29');
    expect(m4AddMonths('2027-01-31', -1)).toBe('2026-12-31');
    expect(m4AddMonths('2027-03-10T14:05:00Z', 1)).toBe('2027-04-10');
  });

  it('refuse une date mal formée ou inexistante', () => {
    expect(() => m4AddMonths('2027-02-30', 1)).toThrow(RangeError);
    expect(() => m4AddMonths('15/01/2027', 1)).toThrow(RangeError);
  });
});

describe('selectShortageRule (REQ-M4-021, REQ-M4-022, REQ-M4-023)', () => {
  it('scénario §13 : signal du 2027-01-15, rupture le 2027-09-01 → plus de 6 mois', () => {
    expect(selectShortageRule('2027-01-15', '2027-09-01')).toEqual({
      code: 'M4_SHORTAGE_ANTICIPATED_GT6M',
      rule: 'anticipated_gt_6m',
    });
  });

  it('scénario §13 : rupture le 2027-06-01 → 6 mois ou moins (5 jours)', () => {
    expect(selectShortageRule('2027-01-15', '2027-06-01').code).toBe(
      'M4_SHORTAGE_ANTICIPATED_LE6M_5D',
    );
  });

  it('borne : exactement 6 mois → règle de 5 jours ; 6 mois + 1 jour → au moins 6 mois avant', () => {
    expect(selectShortageRule('2027-01-15', '2027-07-15').code).toBe(
      'M4_SHORTAGE_ANTICIPATED_LE6M_5D',
    );
    expect(selectShortageRule('2027-01-15', '2027-07-16').code).toBe(
      'M4_SHORTAGE_ANTICIPATED_GT6M',
    );
    // Fin de mois : 2027-08-31 + 6 mois = 2028-02-29 (année bissextile).
    expect(selectShortageRule('2027-08-31', '2028-02-29').code).toBe(
      'M4_SHORTAGE_ANTICIPATED_LE6M_5D',
    );
    expect(selectShortageRule('2027-08-31', '2028-03-01').code).toBe(
      'M4_SHORTAGE_ANTICIPATED_GT6M',
    );
  });

  it('pénurie non prévue (aucun début prévu) → 5 jours après le constat', () => {
    expect(selectShortageRule('2027-01-15')).toEqual({
      code: 'M4_SHORTAGE_UNANTICIPATED_5D',
      rule: 'unanticipated',
    });
    expect(selectShortageRule('2027-01-15', null).rule).toBe('unanticipated');
  });

  it('confirmation tardive : l’échéance « 6 mois avant » dépassée bascule vers 5 jours', () => {
    expect(selectShortageRule('2027-01-15', '2027-09-01', '2027-03-01').code).toBe(
      'M4_SHORTAGE_ANTICIPATED_GT6M',
    );
    expect(selectShortageRule('2027-01-15', '2027-09-01', '2027-03-02').code).toBe(
      'M4_SHORTAGE_ANTICIPATED_LE6M_5D',
    );
  });

  it('les codes renvoyés sont des règles déclarées par M4', () => {
    for (const s of [
      selectShortageRule('2027-01-15'),
      selectShortageRule('2027-01-15', '2027-02-01'),
      selectShortageRule('2027-01-15', '2028-01-01'),
    ]) {
      expect(codes.has(s.code)).toBe(true);
    }
  });

  it('refuse un jour 0 ou une date de début invalides', () => {
    expect(() => selectShortageRule('2027-13-01', '2027-09-01')).toThrow(RangeError);
    expect(() => selectShortageRule('2027-01-15', '2027-02-31')).toThrow(RangeError);
  });
});

describe('selectDiscontinuationRule (REQ-M4-027)', () => {
  it('scénario §13 : décision du 2027-02-10 pour le 2027-08-31 → 5 jours', () => {
    expect(selectDiscontinuationRule('2027-02-10', '2027-08-31').code).toBe(
      'M4_DISCONTINUATION_LE12M_5D',
    );
  });

  it('plus de 12 mois → au moins 12 mois avant ; exactement 12 mois → 5 jours', () => {
    expect(selectDiscontinuationRule('2027-02-10', '2028-02-11').code).toBe(
      'M4_DISCONTINUATION_GT12M',
    );
    expect(selectDiscontinuationRule('2027-02-10', '2028-02-10').code).toBe(
      'M4_DISCONTINUATION_LE12M_5D',
    );
    expect(selectDiscontinuationRule('2028-02-29', '2029-03-01').code).toBe(
      'M4_DISCONTINUATION_GT12M',
    );
  });

  it('décision tardive : bascule vers la règle de 5 jours', () => {
    expect(selectDiscontinuationRule('2027-02-10', '2028-06-30', '2027-07-01').code).toBe(
      'M4_DISCONTINUATION_LE12M_5D',
    );
    expect(selectDiscontinuationRule('2027-02-10', '2028-06-30', '2027-06-30').code).toBe(
      'M4_DISCONTINUATION_GT12M',
    );
  });
});

describe('recallClassRules (REQ-M4-007, REQ-M4-009)', () => {
  it('classe I : 24 h et 5 j ouvr. ; II : 2 et 10 ; III : 3 et 15', () => {
    expect(recallClassRules('I')).toEqual({
      customerNotice: 'M4_RECALL_CUSTOMER_NOTICE_T1_24H',
      preliminaryReport: 'M4_RECALL_PRELIM_REPORT_T1_5BD',
    });
    expect(recallClassRules('II').customerNotice).toBe('M4_RECALL_CUSTOMER_NOTICE_T2_2BD');
    expect(recallClassRules('II').preliminaryReport).toBe('M4_RECALL_PRELIM_REPORT_T2_10BD');
    expect(recallClassRules('III').customerNotice).toBe('M4_RECALL_CUSTOMER_NOTICE_T3_3BD');
    expect(recallClassRules('III').preliminaryReport).toBe('M4_RECALL_PRELIM_REPORT_T3_15BD');
    for (const c of ['I', 'II', 'III'] as const) {
      expect(codes.has(recallClassRules(c).customerNotice)).toBe(true);
      expect(codes.has(recallClassRules(c).preliminaryReport)).toBe(true);
    }
  });
});

describe('rsdIncidentRules (REQ-M4-040 à REQ-M4-045)', () => {
  it('prudence : un incident indéterminé porte la police 24 h et les deux avis 72 h', () => {
    expect(rsdIncidentRules('undetermined')).toEqual([
      'M4_RSD_THEFT_POLICE_24H',
      'M4_RSD_THEFT_MINISTER_72H',
      'M4_RSD_LOSS_MINISTER_72H',
    ]);
  });

  it('chaque type renvoie ses règles ; la perte explicable n’en a aucune', () => {
    expect(rsdIncidentRules('theft')).toEqual([
      'M4_RSD_THEFT_POLICE_24H',
      'M4_RSD_THEFT_MINISTER_72H',
    ]);
    for (const t of ['unexplained_loss', 'inventory_discrepancy', 'transit_loss']) {
      expect(rsdIncidentRules(t)).toEqual(['M4_RSD_LOSS_MINISTER_72H']);
    }
    expect(rsdIncidentRules('licence_permit_loss')).toEqual(['M4_RSD_LICENCE_PERMIT_LOSS_72H']);
    expect(rsdIncidentRules('suspicious_transaction')).toEqual(['M4_RSD_SUSPICIOUS_TX_72H']);
    expect(rsdIncidentRules('explained_loss')).toEqual([]);
    for (const t of ['theft', 'undetermined', 'suspicious_transaction']) {
      for (const c of rsdIncidentRules(t)) expect(codes.has(c)).toBe(true);
    }
  });
});

describe('indicateurs de M4 (valeurs prudentes, CLAUDE.md §7)', () => {
  it('sont valides, préfixés m4. et déclarés au manifeste', () => {
    expect(featureFlagIssues('m4', M4_FEATURE_FLAGS)).toEqual([]);
    expect(m4Manifest.featureFlags).toHaveLength(M4_FEATURE_FLAGS.length);
  });

  it('valeurs prudentes des questions ouvertes (QO-33 à QO-36, QO-45, QO-64)', () => {
    expect(m4FeatureFlag('RSD_DAY0_FROM_AGENT_DISCOVERY').prudentDefault).toBe(true);
    expect(m4FeatureFlag('RSD_MONTHLY_FORMATS').prudentDefault).toBe('xlsx+pdf');
    expect(m4FeatureFlag('RSD_MONTHLY_UNITS').prudentDefault).toBe('units+mg');
    expect(m4FeatureFlag('RSD_WET_INK_DESTRUCTION').prudentDefault).toBe(true);
    expect(m4FeatureFlag('RSD_WRITTEN_ORDER_REQUIRED').prudentDefault).toBe(true);
    expect(m4FeatureFlag('SHORTAGE_DAY0_FROM_SIGNAL').prudentDefault).toBe(true);
    expect(m4FeatureFlag('RSD_EXPLAINED_LOSS_THRESHOLD_ZERO').prudentDefault).toBe(true);
    expect(m4FeatureFlag('REAL_SEND_ENABLED').prudentDefault).toBe(false);
    expect(() => m4FeatureFlag('X' as never)).toThrow();
  });
});
