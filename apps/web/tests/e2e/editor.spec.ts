import AxeBuilder from '@axe-core/playwright';
import { messages } from '@biovigil/i18n';
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// Éditeur TipTap de base (lot M0-30) : saisie, barre d'outils au clavier, champs fusionnés,
// lecture seule d'une version signée et accessibilité WCAG 2.1 AA (01_architecture §7).
const fr = messages.fr.core;
const en = messages.en.core;

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}) : ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary).toEqual([]);
}

function textbox(page: Page, locale: 'fr' | 'en' = 'fr') {
  return page.getByRole('textbox', { name: (locale === 'fr' ? fr : en).editor.content });
}

test('saisie dans un brouillon et mise en forme par la barre d’outils', async ({ page }) => {
  await page.goto('/fr/documents/demo-draft/edit');
  const editor = textbox(page);
  await expect(editor).toHaveAttribute('contenteditable', 'true');
  await expect(page.getByTestId('version-status')).toHaveText(fr.documents.versionStatus.draft);

  // Saisie à la fin du document.
  await editor.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Texte saisi au clavier');
  await expect(editor.getByText('Texte saisi au clavier')).toBeVisible();

  // Gras par le bouton de la barre d'outils (bascule annoncée par aria-pressed).
  const toolbar = page.getByRole('toolbar', { name: fr.editor.toolbar.label });
  const bold = toolbar.getByRole('button', { name: fr.editor.toolbar.bold, exact: true });
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
  await bold.click();
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.type(' en gras');
  await expect(editor.locator('strong', { hasText: 'en gras' })).toBeVisible();
});

test('barre d’outils accessible au clavier : Alt+F10, flèches, Entrée, Échap', async ({ page }) => {
  await page.goto('/fr/documents/demo-draft/edit');
  const editor = textbox(page);
  await editor.click();
  await page.keyboard.press('Control+End');

  await page.keyboard.press('Alt+F10');
  const toolbar = page.getByRole('toolbar', { name: fr.editor.toolbar.label });
  const bold = toolbar.getByRole('button', { name: fr.editor.toolbar.bold, exact: true });
  await expect(bold).toBeFocused();
  // Un seul arrêt de tabulation : les autres boutons ont tabindex=-1.
  await expect(toolbar.locator('button[tabindex="0"]')).toHaveCount(1);

  await page.keyboard.press('ArrowRight');
  const italic = toolbar.getByRole('button', { name: fr.editor.toolbar.italic, exact: true });
  await expect(italic).toBeFocused();
  await page.keyboard.press('End');
  await expect(toolbar.getByRole('button', { name: fr.editor.toolbar.redo })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(bold).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(toolbar.getByRole('button', { name: fr.editor.toolbar.redo })).toBeFocused();

  // Activer « Titre 2 » au clavier puis revenir au texte avec Échap.
  await page.keyboard.press('Home');
  for (let i = 0; i < 6; i += 1) await page.keyboard.press('ArrowRight');
  const h2 = toolbar.getByRole('button', { name: fr.editor.toolbar.heading2 });
  await expect(h2).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(h2).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(editor).toBeFocused();
  await page.keyboard.type('Nouvelle section');
  await expect(editor.locator('h2', { hasText: 'Nouvelle section' })).toBeVisible();
});

test('@REQ-M0-034 insertion d’un champ fusionné avec aperçu de sa valeur', async ({ page }) => {
  await page.goto('/fr/documents/demo-draft/edit');
  const editor = textbox(page);
  await editor.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Teneur : ');

  const picker = page.getByRole('group', { name: fr.editor.mergeField.picker });
  await picker.getByLabel(fr.editor.mergeField.select).selectOption('presentation.strength');
  await picker.getByLabel(fr.editor.mergeField.lock).check();
  await picker.getByRole('button', { name: fr.editor.mergeField.insert }).click();

  const label = fr.mergeFields.labels.presentation.strength;
  const inserted = editor.getByRole('img', {
    name: fr.editor.mergeField.ariaLocked.replace('{label}', label).replace('{value}', '10 mg'),
  });
  await expect(inserted).toHaveText('10 mg');
  await expect(inserted).toHaveAttribute('data-locked', '');
  // Le panneau d'aperçu liste le champ et sa valeur.
  await expect(page.locator('[data-merge-preview="presentation.strength"]')).toHaveText('10 mg');

  // Verrouillage : tout sélectionner puis supprimer ne retire pas le champ verrouillé.
  await editor.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await expect(inserted).toBeVisible();
});

test('@REQ-M0-027 une version signée s’affiche en lecture seule', async ({ page }) => {
  await page.goto('/fr/documents/demo-signed/edit');
  const editor = textbox(page);
  await expect(editor).toHaveAttribute('contenteditable', 'false');
  await expect(editor).toHaveAttribute('aria-readonly', 'true');
  await expect(page.getByRole('toolbar')).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText(
    fr.editor.readOnly
      .replace('{version}', '1.0')
      .replace('{status}', fr.documents.versionStatus.signed),
  );
  // Les champs affichent les valeurs figées de l'instantané.
  await expect(page.locator('[data-merge-preview="doc.number"]')).toHaveText('BIO-SOP-DEMO-002');
  await expect(page.getByText(fr.editor.mergeField.frozen)).toBeVisible();
  const before = await editor.innerText();
  await editor.click();
  await page.keyboard.type('modification interdite');
  expect(await editor.innerText()).toBe(before);
});

test('un identifiant de document inconnu renvoie 404', async ({ page }) => {
  const response = await page.goto('/fr/documents/inexistant/edit');
  expect(response?.status()).toBe(404);
});

test('éditeur en anglais : libellés de la barre d’outils et des champs', async ({ page }) => {
  await page.goto('/en/documents/demo-draft/edit');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const toolbar = page.getByRole('toolbar', { name: en.editor.toolbar.label });
  await expect(
    toolbar.getByRole('button', { name: en.editor.toolbar.bold, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('group', { name: en.editor.mergeField.picker })).toBeVisible();
  await expect(textbox(page, 'en')).toBeVisible();
});

for (const locale of ['fr', 'en'] as const) {
  for (const id of ['demo-draft', 'demo-signed'] as const) {
    test(`axe-core : aucune violation WCAG 2.1 AA sur l’éditeur (${locale}, ${id})`, async ({
      page,
    }) => {
      await page.goto(`/${locale}/documents/${id}/edit`);
      await expect(textbox(page, locale)).toBeVisible();
      await expectNoAxeViolations(page);
    });
  }
}

// Capture de référence de l'éditeur, à la demande seulement :
//   CAPTURE_SCREENSHOTS=1 pnpm --filter @biovigil/web test:e2e editor
test.describe('capture', () => {
  test.skip(!process.env.CAPTURE_SCREENSHOTS, 'CAPTURE_SCREENSHOTS=1 pour régénérer la capture');
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  test('capture de l’éditeur en français', async ({ page }) => {
    await page.goto('/fr/documents/demo-draft/edit');
    await textbox(page).waitFor();
    await page.screenshot({
      path: fileURLToPath(new URL('../screenshots/editeur-fr.png', import.meta.url)),
      fullPage: true,
    });
  });
});
