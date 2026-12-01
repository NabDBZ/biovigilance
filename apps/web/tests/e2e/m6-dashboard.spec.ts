import { m6DashboardSchema } from '@biovigil/contracts/m6';
import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';
import { boardItems } from './helpers/m6-fixtures';

// Lot M6-26 : tableau de bord (valeurs vérifiées sur des données synthétiques) et suivi.
// API de M6 interceptée, réponses validées par les contrats ; axe-core en FR et en EN.
const dashboard = m6DashboardSchema.parse({
  from: '2026-12-01',
  to: '2027-02-28',
  transmissionsByAuthorityMonth: [
    { authority: 'HC_MHPD', month: '2027-01', count: 2 },
    { authority: 'HC_OCS', month: '2027-02', count: 1 },
  ],
  medianSendToHcReceiptMinutes: 20,
  hcValidationRejectionRate: 0.5,
  overdueAcknowledgements: 1,
  manualSendsWithoutProof: 1,
  certificatesExpiringWithin60Days: 2,
  sentBeforeUpstreamDeadlineRate: 0.75,
  channelsDown: 1,
});

for (const [locale, m] of [
  ['fr', messages.fr.m6],
  ['en', messages.en.m6],
] as const) {
  test.describe(`M6 tableau de bord (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await actAs(page.context(), 'author');
    });

    test(`@REQ-M6-008 indicateurs et éléments à suivre (${locale})`, async ({ page }) => {
      const queries: URLSearchParams[] = [];
      await page.route('**/api/v1/m6/dashboard**', (r) => {
        queries.push(new URL(r.request().url()).searchParams);
        return r.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(dashboard),
        });
      });
      await page.route('**/api/v1/m6/board**', (r) =>
        r.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(boardItems),
        }),
      );
      await page.goto(`/${locale}/submissions/dashboard`);
      await expect(page.getByRole('heading', { level: 1, name: m.dashboard.title })).toBeVisible();
      await expect(page.getByTestId('kpi-median')).toContainText('20');
      await expect(page.getByTestId('kpi-rejection')).toContainText('50');
      await expect(page.getByTestId('kpi-overdue')).toContainText('1');
      await expect(page.getByTestId('kpi-certs')).toContainText('2');
      await expect(page.getByTestId('kpi-before')).toContainText('75');
      await expect(page.getByTestId('kpi-down')).toContainText('1');
      await expect(page.getByTestId('by-authority').getByRole('row')).toHaveCount(3);
      await expect(page.getByTestId('board-row')).toHaveCount(3);
      await expect(page.getByTestId('board-row').first()).toContainText(m.board.owners.qp_rsd);
      await expectNoAxeViolations(page);
      await page.getByLabel(m.dashboard.from, { exact: true }).fill('2026-12-01');
      await page.getByLabel(m.dashboard.to, { exact: true }).fill('2027-02-28');
      await page.getByRole('button', { name: m.dashboard.apply }).click();
      await expect
        .poll(() =>
          queries.some((q) => q.get('from') === '2026-12-01' && q.get('to') === '2027-02-28'),
        )
        .toBe(true);
    });
  });
}
