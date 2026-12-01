import { messages } from '@biovigil/i18n';
import {
  m2DashboardSchema,
  m2ForeignAuthoritySchema,
  m2InspectionPackageSchema,
  m2KpiResponseSchema,
  m2ReportDetailSchema,
} from '@biovigil/contracts/m2';
import { expect, test, type Page } from '@playwright/test';
import { actAs, apiCreateDraft, expectNoAxeViolations } from '../helpers/documents';

// Lot M2-21 : tableau de bord (dossiers : état, échéance avec compte à rebours à la minute,
// responsable, prochaine action), espace de travail d'un rapport (éditeur TipTap de M0), paquet
// d'inspection. API de M2 interceptée avec des réponses synthétiques validées par les contrats ;
// documents servis par l'API simulée de M0 ; axe-core sans violation en FR et en EN.
const uuid = (n: number) => `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
const REPORT = uuid(0x2a01);
const FA = uuid(0x2a02);
const SUBSTANCE = uuid(0x2a03);
const JOB = uuid(0x2a04);
const SOON = () => new Date(Date.now() + (65 * 60 + 10) * 60_000).toISOString();
const LATER = () => new Date(Date.now() + 40 * 86_400_000).toISOString();

const dashboard = () =>
  m2DashboardSchema.parse({
    asOf: new Date().toISOString(),
    counters: {
      reportsOpen: 1,
      hcRequestsOpen: 0,
      signalsOpen: 0,
      foreignActionsOpen: 1,
      noticesOpen: 0,
      rmpCommitmentsOverdue: 0,
      riskCommunicationsOpen: 0,
      deadlinesMissed: 0,
    },
    upcomingDeadlines: [],
    dossiers: [
      {
        kind: 'foreign_action',
        id: FA,
        number: 'BIO-FA-2027-0001',
        title: 'SYNTH : communication de sécurité',
        status: 'detected',
        dueAt: SOON(),
        rule: 'M2_HC_FOREIGN_ACTION_72H',
        hourly: true,
        ownerRole: 'pv_specialist',
        nextAction: 'triage',
      },
      {
        kind: 'report',
        id: REPORT,
        number: 'BIO-ASR-2027-0001',
        title: 'asr 2026-06-15 → 2027-06-14',
        status: 'drafting',
        dueAt: LATER(),
        rule: 'M2_HC_ASR_FINALIZE_70D',
        hourly: false,
        ownerRole: 'pv_specialist',
        nextAction: 'conclude_and_submit_for_review',
      },
    ],
  });

const kpis = m2KpiResponseSchema.parse({
  from: '2026-11-29',
  to: '2027-11-29',
  kpis: [
    { code: 'asr_finalized_within_70d', numerator: 1, denominator: 1, rate: 1 },
    { code: 'schedule_gaps', numerator: 0, denominator: 0, rate: null },
  ],
});

const m2AuthorityPage = {
  items: [
    m2ForeignAuthoritySchema.parse({
      id: uuid(0x2c01),
      code: 'TGA',
      name: 'Therapeutic Goods Administration',
      country: 'AU',
      partA: true,
      partB: true,
      partC: true,
      humanDrugs: true,
      method: 'rss',
      sourceUrls: ['https://example.org/feed.xml'],
      checkEveryHours: 24,
      hcListVersion: '2026-10-01',
      active: true,
      inactiveJustification: null,
      lastRunAt: new Date(Date.now() - 3600_000).toISOString(),
      lastRunStatus: 'ok',
      nextDueAt: new Date(Date.now() + 23 * 3600_000).toISOString(),
    }),
  ],
  total: 1,
};

async function mockM2Api(page: Page, documentId: string | null) {
  const report = m2ReportDetailSchema.parse({
    id: REPORT,
    number: 'BIO-ASR-2027-0001',
    type: 'asr',
    scheduleId: null,
    substanceId: SUBSTANCE,
    presentationIds: [],
    format: 'pbrer',
    periodStart: '2026-06-15',
    periodEnd: '2027-06-14',
    dataLockedAt: '2027-06-15T04:00:00.000Z',
    status: 'drafting',
    documentId,
    finalVersionId: null,
    noteToReviewerVersionId: null,
    rsiDocumentVersionId: null,
    licensorPbrerAttachmentId: null,
    foreignReviewAttachmentIds: [],
    sigChangeConclusion: 'pending',
    sigChangeRationale: null,
    language: 'fr',
    hcRequestId: null,
    submissionId: null,
    retentionUntil: '2052-06-15',
    createdAt: '2026-06-15T12:00:00.000Z',
    updatedAt: '2027-06-20T12:00:00.000Z',
    deadlines: [
      {
        id: uuid(0x2b01),
        rule: 'M2_HC_ASR_FINALIZE_70D',
        ruleVersion: 1,
        entity: { module: 'm2', type: 'm2_periodic_report', id: REPORT },
        day0: '2027-06-14',
        dueAt: LATER(),
        status: 'open',
        escalationLevel: 0,
      },
    ],
  });
  const pkg = m2InspectionPackageSchema.parse({
    jobId: JOB,
    status: 'index_only',
    from: '2026-11-29',
    to: '2027-11-29',
    substanceId: null,
    generatedAt: new Date().toISOString(),
    indexDocumentId: uuid(0x2b02),
    packageFileId: null,
    packageSha256: null,
    items: [
      {
        kind: 'periodic_report',
        number: 'BIO-ASR-2027-0001',
        status: 'final',
        at: '2027-06-15T12:00:00.000Z',
        documentVersionId: null,
      },
    ],
  });
  await page.route('**/api/v1/m2/**', async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    const body = p.endsWith('/dashboard')
      ? dashboard()
      : p.endsWith('/kpis')
        ? kpis
        : p.endsWith(`/reports/${REPORT}`)
          ? report
          : p.endsWith('/foreign-authorities')
            ? m2AuthorityPage
            : p.endsWith('/inspection-packages') && route.request().method() === 'POST'
              ? { jobId: JOB }
              : p.endsWith(`/inspection-packages/${JOB}`)
                ? pkg
                : undefined;
    if (!body) return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } });
    return route.fulfill({
      status: p.endsWith('/inspection-packages') ? 202 : 200,
      json: body,
    });
  });
}

for (const locale of ['fr', 'en'] as const) {
  const m = messages[locale].m2;
  test.describe(`M2 (${locale})`, () => {
    test(`tableau de bord : état, compte à rebours à la minute, responsable, prochaine action (${locale})`, async ({
      page,
    }) => {
      await actAs(page.context(), 'author');
      await mockM2Api(page, null);
      await page.goto(`/${locale}/m2`);
      await expect(
        page.getByRole('heading', { level: 1, name: m.screens.dashboard.title }),
      ).toBeVisible();
      const table = page.getByTestId('dossiers');
      await expect(table.getByText('BIO-FA-2027-0001')).toBeVisible();
      await expect(table.getByText(m.statuses.detected)).toBeVisible();
      await expect(table.getByText(m.rules.M2_HC_FOREIGN_ACTION_72H)).toBeVisible();
      await expect(table.getByText(m.roles.pv_specialist).first()).toBeVisible();
      await expect(table.getByText(m.nextActions.triage)).toBeVisible();
      await expect(
        table.getByTestId('countdown').filter({ hasText: /^6[45] h \d+ min/ }),
      ).toHaveCount(1);
      await expect(
        table.getByTestId('countdown').filter({ hasText: /\b(39|40) (jours|days)\b/ }),
      ).toHaveCount(1);
      await expect(page.getByTestId('kpis')).toContainText(m.kpis.schedule_gaps);
      await expectNoAxeViolations(page);
    });

    test(`espace de travail d’un rapport : échéance et éditeur TipTap (${locale})`, async ({
      page,
    }) => {
      const doc = await apiCreateDraft(page, `SYNTH RSA M2 ${locale} ${Date.now()}`);
      await actAs(page.context(), 'author');
      await mockM2Api(page, doc.id);
      await page.goto(`/${locale}/m2/reports/${REPORT}`);
      await expect(page.getByRole('heading', { level: 1 })).toContainText('BIO-ASR-2027-0001');
      await expect(page.getByTestId('report-status')).toHaveText(m.statuses.drafting);
      await expect(page.getByTestId('report-deadlines')).toContainText(
        m.rules.M2_HC_ASR_FINALIZE_70D,
      );
      await expect(page.locator('.ProseMirror')).toBeVisible();
      await expect(page.getByRole('link', { name: m.screens.report.openEditor })).toHaveAttribute(
        'href',
        new RegExp(`/documents/${doc.id}/edit$`),
      );
      await expectNoAxeViolations(page);
    });

    test(`paquet d’inspection : index horodaté (${locale})`, async ({ page }) => {
      await actAs(page.context(), 'author');
      await mockM2Api(page, null);
      await page.goto(`/${locale}/m2/inspection`);
      await page.getByRole('button', { name: m.screens.inspection.generate }).click();
      await expect(page.getByTestId('package-status')).toHaveText(
        m.screens.inspection.status.index_only,
      );
      await expect(page.getByTestId('package-items')).toContainText('BIO-ASR-2027-0001');
      await expectNoAxeViolations(page);
    });

    test(`veille étrangère : grille des autorités (${locale})`, async ({ page }) => {
      await actAs(page.context(), 'author');
      await mockM2Api(page, null);
      await page.goto(`/${locale}/m2/foreign-watch`);
      const grid = page.getByTestId('authorities');
      await expect(grid.getByText('TGA')).toBeVisible();
      await expect(grid.getByText(m.methods.rss)).toBeVisible();
      await expect(grid.getByTestId('countdown')).toHaveCount(1);
      await expectNoAxeViolations(page);
    });
  });
}
