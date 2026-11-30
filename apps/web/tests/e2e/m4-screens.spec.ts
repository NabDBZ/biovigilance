import { messages } from '@biovigil/i18n';
import { expect, test, type Page } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';

// Écrans complets de M4 (lot M4-27) : formulaires de saisie (plainte, ERS E4, incident RSD) et
// écrans E6, E7, E9, E10 (détail), E11 à E17. Chaque dossier affiche son état, son échéance avec
// compte à rebours à la minute, le responsable et la prochaine action. API de M4 interceptée avec
// des réponses synthétiques validées par les contrats ; axe-core sans violation en FR et en EN.
import { fixtures } from './helpers/m4-fixtures';

async function mockApi(page: Page) {
  const f = fixtures();
  await page.route('**/api/v1/m4/**', async (route) => {
    const p = new URL(route.request().url()).pathname.replace(/^.*\/api\/v1\/m4/, '');
    const method = route.request().method();
    const map: Record<string, unknown> = {
      [`/rsd/incidents/${f.incident.id}`]: f.incident,
      [`/recalls/${f.consignees.recallId}/consignees`]: f.consignees,
      '/shortage-signals': f.signals,
      '/no-sale-watch': f.noSale,
      [`/rsd/monthly-reports/${f.monthly.id}`]: f.monthly,
      '/imports': { items: [f.batch] },
      [`/imports/${f.batch.id}/errors`]: f.errors,
      '/rsd/loss-thresholds': f.thresholds,
    };
    if (method === 'POST' && p === '/hha') return route.fulfill({ status: 201, json: f.hha });
    const body = map[p];
    if (!body) return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } });
    return route.fulfill({ status: 200, json: body });
  });
  return f;
}

for (const locale of ['fr', 'en'] as const) {
  const m = messages[locale].m4;
  test.describe(`M4 écrans complets (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await actAs(page.context(), 'author');
    });

    test(`E10 détail : état, police 24 h à la minute, responsable, prochaine action (${locale})`, async ({
      page,
    }) => {
      const f = await mockApi(page);
      await page.goto(`/${locale}/m4/rsd/incidents/${f.incident.id}`);
      const s = page.getByTestId('dossier-summary');
      await expect(s.getByText(m.statuses.qualified, { exact: true })).toBeVisible();
      await expect(s.getByText(m.rules.M4_RSD_THEFT_POLICE_24H, { exact: true })).toBeVisible();
      await expect(s.getByTestId('countdown')).toHaveText(/^2[23] h \d+ min/);
      await expect(s.getByText(m.roles.qp_rsd, { exact: true })).toBeVisible();
      await expect(s.getByText(m.actions.report_police, { exact: true })).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test(`E4 ERS : classe proposée après enregistrement (${locale})`, async ({ page }) => {
      await mockApi(page);
      await page.goto(`/${locale}/m4/hha/new`);
      await page.getByLabel(m.full.hha.hazard, { exact: true }).fill('Danger synthétique');
      await page.getByLabel(m.full.hha.exposure, { exact: true }).fill('Population synthétique');
      await page
        .getByLabel(m.full.hha.section.replace('{code}', 'A1'), { exact: true })
        .fill('Réponse synthétique');
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: m.full.save }).click();
      await expect(page.getByTestId('proposed-class')).toContainText('II');
    });

    test(`formulaires de saisie : plainte et incident RSD (${locale})`, async ({ page }) => {
      await mockApi(page);
      await page.goto(`/${locale}/m4/complaints/new`);
      await expect(
        page.getByRole('heading', { level: 1, name: m.full.complaint.title }),
      ).toBeVisible();
      await expectNoAxeViolations(page);
      await page.goto(`/${locale}/m4/rsd/new`);
      await expect(page.getByLabel(m.full.incident.knowledgeAt)).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test(`E6, E7, E9 : destinataires, prévision, DIN sans vente (${locale})`, async ({ page }) => {
      const f = await mockApi(page);
      await page.goto(`/${locale}/m4/recalls/${f.consignees.recallId}/consignees`);
      await expect(page.getByTestId('consignees')).toContainText(m.full.levelsDist.wholesaler);
      await expectNoAxeViolations(page);
      await page.goto(`/${locale}/m4/forecast`);
      await expect(page.getByTestId('signals')).toContainText('2027-05-03');
      await expectNoAxeViolations(page);
      await page.goto(`/${locale}/m4/no-sale`);
      await expect(page.getByTestId('no-sale')).toContainText('99000004');
      await expectNoAxeViolations(page);
    });

    test(`E11, E12 : inventaire (écart en temps réel) et rapport mensuel (${locale})`, async ({
      page,
    }) => {
      const f = await mockApi(page);
      await page.goto(`/${locale}/m4/rsd/counts`);
      await page.getByLabel(m.full.count.theoretical).fill('120');
      await page.getByLabel(m.full.count.physical).fill('118');
      await expect(page.getByTestId('variance')).toHaveText('-2');
      await expectNoAxeViolations(page);
      await page.goto(`/${locale}/m4/rsd/monthly/${f.monthly.id}`);
      await expect(page.getByTestId('monthly-lines')).toContainText('-2.000000');
      await expect(page.getByTestId('dossier-summary')).toContainText(m.actions.reconcile);
      await expectNoAxeViolations(page);
    });

    test(`E15, E16, E17 : registres, imports, paramètres (${locale})`, async ({ page }) => {
      await mockApi(page);
      await page.goto(`/${locale}/m4/rsd/registers`);
      await expect(page.getByTestId('registers')).toContainText(m.full.registers.kinds.receipts);
      await expectNoAxeViolations(page);
      await page.goto(`/${locale}/m4/imports`);
      const table = page.getByTestId('imports');
      await expect(table).toContainText(m.full.imports.statuses.validating);
      await table.getByRole('button', { name: m.full.imports.kinds.stock_movements }).click();
      await expect(page.getByTestId('import-errors')).toContainText('W_MISSING_WRITTEN_ORDER');
      await expectNoAxeViolations(page);
      await page.goto(`/${locale}/m4/settings`);
      await expect(page.getByTestId('thresholds')).toContainText(m.full.settings.pending);
      await expectNoAxeViolations(page);
    });
  });
}
