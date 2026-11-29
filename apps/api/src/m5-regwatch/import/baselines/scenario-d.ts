/**
 * Plan de référence du scénario D (spec M5 §5.5, graine `scenario_d_baseline.json`).
 *
 * Mois depuis le jour 0 (1er décembre 2026). **[estimation]** : valeurs de la spec, à valider par
 * le pilote avant le gel (QO-67) ; aucune donnée financière. Les sources citées (NOTES §3, R2 §4,
 * SPEC_refonte, timeline.json) sont des documents antérieurs **absents du dépôt** : `sourceRef`
 * renvoie à la ligne de la spec qui les résume.
 *
 * Chaînage vague → VAN (§5.5) : D15 → TDAH ; D16 → dépendance et testostérone ; D17 → tapentadol et
 * hydromorphone ; S04 → sémaglutide.
 *
 * @packageDocumentation
 */
import type { PlanInput, PlanMilestoneInput } from '../../milestones/milestone.service.js';

type Row = [
  code: string,
  name: string,
  deps: string,
  start: number | null,
  end: number,
  opt: number | null,
  pess: number | null,
  forecast: number,
  source: string,
];

/** Lignes du tableau 5.5 (« (s) » = dépendance souple). */
const ROWS: Row[] = [
  ['D01', 'Lancement ; portée de la LEPP vérifiée par écrit', '', 0, 1, 0.25, 2, 1, 'R2 §4 (1)'],
  [
    'D02',
    'RP, RQ et RQS désignés ; vérifications des casiers lancées',
    'D01',
    0,
    2,
    2,
    4,
    2,
    'R2 §4 (2) ; timeline B04',
  ],
  [
    'D03',
    '1re entente de licence TDAH signée et LoA reçue',
    'D01',
    0,
    3,
    3,
    9,
    6,
    'NOTES §3 ; R2 §4',
  ],
  ['D04', 'Installation (Biomed ou 3PL) et plan de sécurité', 'D01', 1, 4, 3, 6, 4, 'timeline B05'],
  [
    'D05',
    'Dépôt de la licence RSD (dossier complet, toutes les substances)',
    'D02,D04',
    4,
    5,
    5,
    7,
    6,
    'NOTES §3 ; R1 B-1 ; R2',
  ],
  ['D06', 'Délivrance de la licence RSD', 'D05', 5, 16, 16, 22, 18, 'Norme de 270 j ; R2'],
  [
    'D07',
    'Dépôt des présentations administratives de la vague 1',
    'D03',
    3,
    4,
    4,
    9,
    7,
    'NOTES §3 ; R2',
  ],
  ['D08', 'DIN de la vague 1 attribués', 'D07', 4, 12, 12, 18, 15.5, 'NOTES §3 ; R2 ; M5Benchmark'],
  [
    'D09',
    'Dépôt de la modification de la LEPP (avec les bâtiments étrangers)',
    'D03,D05(s)',
    6,
    6,
    6,
    8,
    6,
    'SPEC_refonte §3 ; R1 B-1',
  ],
  ['D10', 'Modification de la LEPP accordée', 'D09,D06(s)', 6, 17, 17, 28, 22, 'R2'],
  ['D11', 'Reconnaissance du fabricant (RAMQ) confirmée', '', 0, 3, 1, 12, 3, 'NOTES §3'],
  ['D12', 'Soumission à l’APP (TPF), vague 1', 'D08', 12, 12.5, 12.5, 18.5, 15.5, 'Infolettre 242'],
  [
    'D13',
    'INESSS puis inscription à la Liste, vague 1',
    'D08,D11,D12',
    12.5,
    15,
    15,
    21,
    18.5,
    'SPEC_refonte §3 ; R2',
  ],
  ['D14', 'Permis d’importation, 1er lot et libération', 'D06,D10,D08', 16, 17, 17, 30, 21, 'R2'],
  [
    'D15',
    '1re expédition contrôlée, vague 1 (TDAH)',
    'D13,D14',
    17,
    18,
    17,
    30,
    22,
    'NOTES §3 ; R2',
  ],
  [
    'D16',
    '1re expédition, vague 2 (dépendance, testostérone)',
    'D15',
    18,
    21,
    21,
    33,
    25,
    'SPEC_refonte §2',
  ],
  [
    'D17',
    '1re expédition, vague 3 (tapentadol, hydromorphone inj.)',
    'D16',
    21,
    24,
    24,
    36,
    28,
    'SPEC_refonte §2',
  ],
  ['S01', 'Sémaglutide : entente et LoA', 'D01', 0, 3, 3, 7, 5, 'NOTES §3 ; R2'],
  ['S02', 'Sémaglutide : DIN attribué', 'S01', 3, 12, 10, 18, 14, 'NOTES §3'],
  [
    'S03',
    'Sémaglutide : avis d’activité stérile (60 j) et bâtiment étranger',
    'S01',
    3,
    12,
    10,
    18,
    14,
    'README ; R2',
  ],
  ['S04', 'Sémaglutide : 1re expédition', 'S02,S03', 13, 15, 13, 22, 17.5, 'NOTES §3 ; R2'],
];

const GATES: [string, string, number, number][] = [
  ['G0', 'Porte G0 (aujourd’hui)', 0, 0],
  ['G1', 'Porte G1 (M3-M5)', 5, 5],
  ['G2', 'Porte G2 (délivrance RSD)', 16, 18],
  ['G3', 'Porte G3 (M24+)', 24, 24],
];

const WAVES: Record<string, string> = {
  D15: 'tdah',
  D16: 'dependance_sterile',
  D17: 'douleur_hopital',
  S04: 'semaglutide',
};

/** Jalons du chemin critique de la vague 1 et des vagues suivantes. */
const CRITICAL = new Set([
  'D01',
  'D02',
  'D04',
  'D05',
  'D06',
  'D10',
  'D14',
  'D15',
  'D16',
  'D17',
  'S01',
  'S02',
  'S03',
  'S04',
]);

function deps(spec: string): PlanMilestoneInput['dependsOn'] {
  if (!spec) return [];
  return spec.split(',').map((d) => {
    const soft = d.endsWith('(s)');
    return { planCode: soft ? d.slice(0, -3) : d, ...(soft ? { soft: true } : {}) };
  });
}

/** Plan D (graine M5-29a). */
export const SCENARIO_D_BASELINE: PlanInput = {
  scenario: 'D',
  name: 'D — licence croisée (spec M5 §5.5, [estimation] à valider par le pilote)',
  day0: '2026-12-01',
  importedFrom: 'docs/specs/modules/M5_veille_homologations.md#5.5',
  milestones: [
    ...ROWS.map(([code, name, d, start, end, opt, pess, forecast, source]) => ({
      planCode: code,
      name,
      ...(start === null ? {} : { startMonth: start }),
      endMonth: end,
      ...(opt === null ? {} : { endOptMonth: opt }),
      ...(pess === null ? {} : { endPessMonth: pess }),
      forecastMonth: forecast,
      forecastNote: 'R2 §4 (prévision initiale, cas central)',
      dependsOn: deps(d),
      critical: CRITICAL.has(code),
      ...(WAVES[code] ? { wave: WAVES[code] } : {}),
      sourceRef: `spec M5 §5.5 ${code} (${source})`,
    })),
    ...GATES.map(([code, name, end, forecast]) => ({
      planCode: code,
      name,
      kind: 'gate' as const,
      endMonth: end,
      forecastMonth: forecast,
      forecastNote: 'R2 §5.3',
      sourceRef: `spec M5 §5.5 G0-G3 (R2 §5.3)`,
    })),
  ],
};
