import { messages } from '@biovigil/i18n';
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { M1_IDS } from '../../m1/handlers';
import { mockM1Api } from './fixtures';

// Captures FR (haute densité) du parcours D2 dans les écrans de M1 (lot M1-20), à la demande :
//   CAPTURE_SCREENSHOTS=1 E2E_PORT=… MOCK_API_PORT=… pnpm --filter @biovigil/web test:e2e d2-screenshots
// API de M1 simulée (MSW, données synthétiques) ; voir `docs/demos/D2/README.md`.
test.skip(!process.env.CAPTURE_SCREENSHOTS, 'CAPTURE_SCREENSHOTS=1 pour régénérer les captures');
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const fr = messages.fr.m1;

async function capture(page: Page, name: string) {
  await expect(page.getByRole('status').filter({ hasText: fr.common.loading })).toHaveCount(0);
  await page.screenshot({
    path: fileURLToPath(
      new URL(`../../../../../docs/demos/D2/ecrans/${name}.png`, import.meta.url),
    ),
    fullPage: true,
  });
}

test('captures du parcours D2 (FR)', async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  const state = await mockM1Api(page, baseURL ?? '');
  await page.goto('/fr/pv/intake');
  await capture(page, '01-reception');
  await page.goto('/fr/pv/cases');
  await capture(page, '02-liste-des-cas');
  const tabs: [string, string][] = [
    ['general', '03-fiche-du-cas'],
    ['coding', '04-codage-meddra'],
    ['triage', '05-triage'],
    ['narrative', '06-recit'],
    ['causality', '07-causalite'],
    ['review', '08-revue-et-signature'],
  ];
  for (const [tab, name] of tabs) {
    if (tab === 'triage') state.status = 'triage';
    if (tab === 'review') state.status = 'medical_review';
    await page.goto(`/fr/pv/cases/${M1_IDS.case}?tab=${tab}`);
    if (tab === 'coding') {
      await page.getByLabel(fr.workspace.coding.search).fill('somno');
      await page.getByRole('button', { name: fr.workspace.coding.searchButton }).click();
      await expect(page.getByTestId('meddra-hit').first()).toBeVisible();
    }
    await capture(page, name);
  }
  state.status = 'submission_pending';
  await page.goto(`/fr/pv/cases/${M1_IDS.case}?tab=e2b`);
  await capture(page, '09-envoi-e2b');
  await page.getByRole('button', { name: fr.workspace.e2b.submit }).click();
  await expect(page.getByTestId('sign-done')).toBeVisible();
  await capture(page, '10-signature-soumission');
  await page.goto('/fr/pv/acks');
  await capture(page, '11-accuses');
});
