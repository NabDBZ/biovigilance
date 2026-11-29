/**
 * Réponses **synthétiques** de l'API de M5 pour les tests de bout en bout (interception
 * `page.route`), validées par les schémas des contrats avant l'envoi. Aucune donnée de Biomed.
 */
import {
  m5AuthorizationSchema,
  m5BaselineSchema,
  m5DashboardSchema,
  m5MilestoneSchema,
  m5MonthlyReportSchema,
  m5NpvRunSchema,
} from '@biovigil/contracts/m5';
import type { Page, Route } from '@playwright/test';

const uuid = (n: number) => `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
export const PRODUCT = uuid(0x5e01);
export const PRESENTATION = uuid(0x5e02);
const BASELINE = uuid(0x5e03);
const AUTH = uuid(0x5e04);
const NOW = '2027-01-15T15:00:00.000Z';

const addDays = (d: string, n: number) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** 78 jalons synthétiques (critère de rendu du lot M5-34). */
export const MILESTONES = Array.from({ length: 78 }, (_, i) =>
  m5MilestoneSchema.parse({
    id: uuid(0x6000 + i),
    baselineId: BASELINE,
    planCode: `SYN${String(i + 1).padStart(2, '0')}`,
    kind: 'milestone',
    name: `Jalon synthétique ${i + 1}`,
    phase: null,
    wave: i === 77 ? 'tdah' : null,
    productIds: [],
    authorizationDetailId: null,
    critical: i % 5 === 0,
    baseStartDate: addDays('2026-12-01', i * 7),
    baseEndDate: addDays('2026-12-01', i * 7 + 30),
    forecastEndDate: addDays('2026-12-01', i * 7 + 30 + (i % 3 === 0 ? 61 : 0)),
    actualStartDate: null,
    actualEndDate: null,
    varianceDays: i % 3 === 0 ? 61 : 0,
    status: i % 3 === 0 ? 'at_risk' : 'not_started',
    dependsOn: [],
    sourceRef: 'synthetic',
  }),
);

const authorization = m5AuthorizationSchema.parse({
  id: AUTH,
  authorizationId: uuid(0x5e05),
  subtype: 'admin_submission_loa',
  status: 'in_preparation',
  scenario: 'D',
  authority: 'HC_PDD',
  dossierNumber: null,
  installationLabel: null,
  licensorPartnerId: null,
  substanceIds: [],
  presentationIds: [PRESENTATION],
  serviceStandardCode: 'HC_ADMIN_45',
  feeCode: 'HC_FEE_ADMIN_SUB',
  feeExpectedCad: '524.50',
  feeSmeApplied: true,
  feeCreditApplied: false,
  feeInvoicedCad: null,
  feePaidAt: null,
  plannedSubmissionAt: '2027-05-03T14:00:00.000Z',
  submittedAt: null,
  acknowledgedAt: null,
  clockStoppedDays: 0,
  decisionAt: null,
  issuedAt: null,
  expiresAt: null,
  standardDueAt: null,
  submissionId: null,
  conditions: null,
  notes: null,
  createdAt: NOW,
  updatedAt: NOW,
});

const dashboard = m5DashboardSchema.parse({
  asOf: NOW,
  scenario: 'D',
  matrix: [
    {
      productId: PRODUCT,
      cells: [
        { subtype: 'admin_submission_loa', authorizationId: AUTH, status: 'in_preparation' },
        { subtype: 'market_notification', authorizationId: null, status: null },
      ],
    },
  ],
  nextMilestones: [
    {
      milestoneId: (MILESTONES[0] as { id: string }).id,
      planCode: 'SYN01',
      forecastEndDate: '2027-01-31',
      status: 'at_risk',
      critical: true,
    },
  ],
  kpis: [
    { code: 'AUTH_IN_REVIEW', value: 0, unit: 'count' },
    { code: 'AUTH_STD_EXCEEDED', value: 1, unit: 'count' },
    { code: 'CP_VARIANCE_DAYS', value: 61, unit: 'days' },
    { code: 'ALERTS_OPEN_BY_SEVERITY', value: 2, unit: 'count' },
  ],
});

const run = (id: number, isReference: boolean, base: number, delta: number) =>
  m5NpvRunSchema.parse({
    id: uuid(id),
    modelVersion: 'model_d.ts@spec-3.6+synthetic-demo@1',
    isReference,
    triggerMilestoneId: null,
    baseNpv: base,
    deltaVsReference: delta,
    scenarios: [
      { name: 'prudent', npv: 1.1, trough: -3.2, paybackYear: 2032, ebitda2033: 1.2 },
      { name: 'base', npv: base, trough: -2.5, paybackYear: 2030, ebitda2033: 3.4 },
      { name: 'kit', npv: base + 1, trough: -2.4, paybackYear: 2030, ebitda2033: 3.6 },
      { name: 'favorable', npv: base + 4, trough: -2.1, paybackYear: 2029, ebitda2033: 5.1 },
    ],
    createdBy: isReference ? 'system' : 'user',
    createdAt: NOW,
  });

const report = m5MonthlyReportSchema.parse({
  id: uuid(0x5e10),
  period: '2026-12',
  status: 'approved',
  documentId: uuid(0x5e11),
  npvRunId: uuid(0x5e20),
  snapshotAt: '2027-01-01T05:00:00.000Z',
});

/** Intercepte l'API de M5 (et la liste des produits de M0) avec les réponses synthétiques. */
export async function mockM5Api(page: Page): Promise<{ patches: unknown[] }> {
  const patches: unknown[] = [];
  const json = (route: Route, body: unknown) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/v1/m0/referentials/product**', (r) =>
    json(r, {
      items: [
        {
          id: PRODUCT,
          brandName: 'SYNTH Méthylphénidate ER',
          dosageForm: 'comprimé',
          route: 'orale',
          sterile: false,
          status: 'development',
          substanceIds: [],
          presentations: [
            { id: PRESENTATION, productId: PRODUCT, strength: '36 mg', dinStatus: 'pending' },
          ],
        },
      ],
    }),
  );
  await page.route('**/api/v1/m5/**', async (r) => {
    const url = new URL(r.request().url());
    const p = url.pathname.replace('/api/v1/m5', '');
    if (p === '/dashboard') return json(r, dashboard);
    if (p === '/authorizations') return json(r, { items: [authorization], total: 1 });
    if (p.startsWith('/authorizations/')) return json(r, authorization);
    if (p === '/baselines')
      return json(r, [
        m5BaselineSchema.parse({
          id: BASELINE,
          scenario: 'D',
          name: 'SYNTH — plan D',
          version: 1,
          status: 'draft',
          day0: '2026-12-01',
          importedFrom: null,
          importedSha256: null,
          frozenAt: null,
          signatureDocVersionId: null,
        }),
      ]);
    if (p.endsWith('/milestones')) return json(r, MILESTONES);
    if (p.startsWith('/milestones/') && r.request().method() === 'PATCH') {
      patches.push(r.request().postDataJSON());
      return json(r, { milestone: MILESTONES[0], successors: [] });
    }
    if (p === '/npv/runs')
      return json(r, {
        items: [run(0x5e21, false, 9.5, -0.8), run(0x5e20, true, 10.3, 0)],
        total: 2,
      });
    if (p === '/npv/recalculate') return json(r, run(0x5e22, false, 9.4, -0.9));
    if (p === '/reports/monthly') return json(r, { items: [report], total: 1 });
    return r.fulfill({ status: 404, body: '{}' });
  });
  return { patches };
}
