import { messages } from '@biovigil/i18n';
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { actAs, apiCreateDraft, apiFindByTitle, apiSubmit } from './helpers/documents';

// Captures de référence FR (haute densité) des écrans documentaires (lot M0-35), à la demande :
//   CAPTURE_SCREENSHOTS=1 pnpm --filter @biovigil/web test:e2e documents-screenshots
test.skip(!process.env.CAPTURE_SCREENSHOTS, 'CAPTURE_SCREENSHOTS=1 pour régénérer les captures');
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const fr = messages.fr.core;

async function capture(page: Page, name: string) {
  await page.screenshot({
    path: fileURLToPath(new URL(`../screenshots/${name}.png`, import.meta.url)),
    fullPage: true,
  });
}

test('captures des écrans documentaires en français', async ({ page }) => {
  test.setTimeout(120_000);
  await actAs(page.context(), 'author');
  await page.goto('/fr/documents');
  await expect(page.getByRole('table')).toBeVisible();
  await capture(page, 'bibliotheque-fr');

  await page.goto('/fr/documents/new');
  await expect(page.getByLabel(fr.documents.create.template, { exact: true })).toBeVisible();
  await capture(page, 'nouveau-document-fr');

  const draft = await apiCreateDraft(page, 'Procédure synthétique de démonstration');
  await page.goto(`/fr/documents/${draft.id}/edit`);
  await expect(page.getByRole('textbox', { name: fr.editor.content })).toBeVisible();
  await page.getByRole('textbox', { name: fr.editor.content }).click();
  await page.keyboard.type('Objet : décrire le traitement des cas synthétiques.');
  await capture(page, 'editeur-fr');

  await apiSubmit(page, draft.currentVersion.id);
  await actAs(page.context(), 'reviewer');
  await page.goto(`/fr/documents/${draft.id}`);
  await expect(page.getByTestId('progress-deadline').locator('time')).toBeVisible();
  await expect(page.getByTestId('audit-history')).toBeVisible();
  await capture(page, 'fiche-en-revue-fr');

  await page.goto(`/fr/documents/${draft.id}/sign?version=${draft.currentVersion.id}`);
  await expect(page.getByTestId('signature-manifestation')).toBeVisible();
  await capture(page, 'signature-fr');

  const signed = await apiFindByTitle(page, 'Politique synthétique de gestion des signaux');
  await page.goto(`/fr/documents/${signed.id}`);
  await expect(page.getByTestId('locked-notice')).toBeVisible();
  await expect(page.getByTestId('audit-history')).toBeVisible();
  await capture(page, 'fiche-signee-fr');
});
