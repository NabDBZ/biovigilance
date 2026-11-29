import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';
import { mockM5Api } from './helpers/m5-fixtures';

// Jalon D6 (lots M5-33, M5-34, M5-39) : tableau des homologations (E1), fiche autorisation (E3),
// ligne du temps (E4), indicateurs et rapport (E14). API de M5 interceptée avec des réponses
// synthétiques validées par les contrats ; axe-core sans violation en FR et en EN.
const fr = messages.fr.m5;
const en = messages.en.m5;

for (const [locale, m] of [
  ['fr', fr],
  ['en', en],
] as const) {
  test.describe(`M5 (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await actAs(page.context(), 'author');
      await mockM5Api(page);
    });

    test(`E1 tableau des homologations : dossier, état, échéance, responsable, prochaine action (${locale})`, async ({
      page,
    }) => {
      await page.goto(`/${locale}/registration`);
      await expect(
        page.getByRole('heading', { level: 1, name: m.registration.title }),
      ).toBeVisible();
      await expect(page.getByRole('rowheader', { name: 'SYNTH Méthylphénidate ER' })).toBeVisible();
      const dossiers = page.getByTestId('dossiers');
      await expect(
        dossiers.getByRole('link', { name: m.subtypes.admin_submission_loa }),
      ).toBeVisible();
      await expect(dossiers.getByText(m.statuses.in_preparation)).toBeVisible();
      await expect(dossiers.getByText(m.actions.submit)).toBeVisible();
      await expect(dossiers.getByText(m.roles.regulatory_affairs)).toBeVisible();
      await expect(dossiers.getByText('36 mg')).toBeVisible();
      await expectNoAxeViolations(page);
      await dossiers.getByRole('link', { name: m.subtypes.admin_submission_loa }).click();
      await expect(
        page.getByRole('heading', { level: 1, name: m.subtypes.admin_submission_loa }),
      ).toBeVisible();
      await expect(page.getByText('HC_FEE_ADMIN_SUB')).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test(`E4 ligne du temps : 78 jalons rendus en moins d’une seconde, saisie de prévision (${locale})`, async ({
      page,
    }) => {
      await page.goto(`/${locale}/timeline`);
      const started = Date.now();
      await expect(page.getByTestId('gantt').locator('li')).toHaveCount(78);
      expect(Date.now() - started).toBeLessThan(1000);
      await expect(page.getByTestId('milestones-table').getByRole('row')).toHaveCount(79);
      await expectNoAxeViolations(page);
      await page.getByLabel(m.timeline.form.date).fill('2027-03-31');
      await page.getByLabel(m.timeline.form.reason).fill('Retard SYNTH');
      await page.getByRole('button', { name: m.timeline.form.submit }).click();
      await expect(
        page.getByRole('status').filter({ hasText: m.timeline.form.saved }),
      ).toBeVisible();
    });

    test(`E14 VAN recalculée et rapports (${locale})`, async ({ page }) => {
      await page.goto(`/${locale}/reporting`);
      await expect(page.getByRole('heading', { level: 1, name: m.reporting.title })).toBeVisible();
      await expect(page.getByTestId('npv-delta')).toContainText('-0.80');
      await expect(page.getByTestId('reports').getByText(m.reportStatuses.approved)).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: m.reporting.recalc }).click();
      await expect(
        page.getByRole('status').filter({ hasText: m.reporting.recalcDone }),
      ).toBeVisible();
    });
  });
}
