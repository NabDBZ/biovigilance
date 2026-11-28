import { test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// Capture de référence de l'accueil FR (haute densité), régénérée à la demande seulement :
//   CAPTURE_SCREENSHOTS=1 pnpm --filter @biovigil/web test:e2e screenshot
test.skip(!process.env.CAPTURE_SCREENSHOTS, 'CAPTURE_SCREENSHOTS=1 pour régénérer la capture');
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

test('capture de l’accueil en français', async ({ page }) => {
  await page.goto('/fr');
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.screenshot({
    path: fileURLToPath(new URL('../screenshots/accueil-fr.png', import.meta.url)),
    fullPage: true,
  });
});
