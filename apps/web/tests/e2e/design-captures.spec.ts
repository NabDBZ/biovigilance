import { messages } from '@biovigil/i18n';
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { M1_IDS } from '../m1/handlers';
import { mockM1Api } from './m1/fixtures';

// Captures de la refonte visuelle (phase 1), à la demande, données synthétiques :
//   CAPTURE_DESIGN=avant|apres E2E_PORT=… MOCK_API_PORT=… pnpm --filter @biovigil/web test:e2e design-captures
// Sortie : `docs/design/captures/<avant|apres>-<écran>.png` (deviceScaleFactor 2).
const PREFIX = process.env.CAPTURE_DESIGN;
test.skip(!PREFIX, 'CAPTURE_DESIGN=avant|apres pour régénérer les captures');
test.use({ deviceScaleFactor: 2 });

const fr = messages.fr;

const STATUSES = [
  ['data_entry', 2 * 1440 + 90, true],
  ['coding', -(1 * 1440 + 120), true],
  ['medical_review', 3 * 1440 + 265, true],
  ['triage', 9 * 1440, false],
  ['approval', 300, true],
  ['submitted', 40 * 1440, false],
] as const;

/** Liste de cas synthétiques plus fournie que la simulation de base (rendu de la table). */
async function richCaseList(page: Page) {
  await page.route('**/api/v1/m1/cases', (route) => {
    const now = Date.now();
    const items = STATUSES.map(([status, minutes, serious], i) => ({
      id: i === 2 ? M1_IDS.case : `0190a0b0-0000-7000-8000-00000000010${i}`,
      caseNumber: `BIO-ICSR-2027-00012${i}`,
      safetyReportId: `CA-BIOMED-SYNTH-00012${i}`,
      status,
      isSerious: serious,
      isDomestic: true,
      reportType: 'spontaneous',
      day0At: '2027-03-04T14:00:00.000Z',
      initialReceiptAt: '2027-03-04T14:00:00.000Z',
      occurrenceCountry: 'CA',
      nextAction: 'sign_review',
      ownerRole: 'medical_reviewer',
      updatedAt: '2027-03-04T15:00:00.000Z',
      deadline: {
        id: `0190a0b0-0000-7000-8000-00000000020${i}`,
        rule: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
        dueAt: new Date(now + minutes * 60_000).toISOString(),
        status: 'open',
      },
    }));
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items }),
    });
  });
}

async function capture(page: Page, name: string, fullPage = true) {
  await expect(page.getByRole('status').filter({ hasText: fr.m1.common.loading })).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.screenshot({
    path: fileURLToPath(
      new URL(`../../../../docs/design/captures/${PREFIX}-${name}.png`, import.meta.url),
    ),
    fullPage,
  });
}

test('captures de la refonte (FR, bureau)', async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockM1Api(page, baseURL ?? '');
  await richCaseList(page);
  await page.goto('/fr');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await capture(page, 'accueil');
  await page.goto('/fr/pv/cases');
  await expect(page.getByTestId('case-row').first()).toBeVisible();
  await capture(page, 'liste-cas');
  await page.goto(`/fr/pv/cases/${M1_IDS.case}`);
  await expect(page.getByTestId('case-banner')).toBeVisible();
  await capture(page, 'detail-cas');
});

test('capture de la navigation mobile (FR)', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockM1Api(page, baseURL ?? '');
  await page.goto('/fr');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await capture(page, 'accueil-mobile', false);
  const toggle = page.getByTestId('nav-toggle');
  if ((await toggle.count()) > 0) await toggle.click();
  await capture(page, 'navigation-mobile', false);
});
