import { messages } from '@biovigil/i18n';
import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import {
  DEMO_IDS,
  DEMO_MONOGRAPH_LINES,
  demoPassageDetails,
} from '../../../app/[locale]/(safety)/m2/_components/ai-sources/demo-fixture';
import { grantAiAccess } from '../helpers/ai';
import { actAs, expectNoAxeViolations } from '../helpers/documents';
import { buildSyntheticPdf } from '../helpers/synthetic-pdf';

// IA-01 §6, lot L6 — visionneuse de sources sur la page de démonstration (données fictives,
// produit « Velquorastat ») : PDF fictif servi par une route simulée, ouverture à la page exacte,
// passage surligné dans la couche texte de pdf.js, fil de section, intégrité, navigation et zoom,
// dialogue modal accessible (Échap, retour du focus) et axe-core sans violation en FR et en EN.
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const details = demoPassageDetails(sha);
const pdf = Buffer.from(buildSyntheticPdf(DEMO_MONOGRAPH_LINES));

async function mockSources(page: Page) {
  await page.route('**/api/v1/m2/ai/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    const passage = /\/passages\/([0-9a-f-]{36})$/.exec(p)?.[1];
    if (passage && details[passage]) return route.fulfill({ json: details[passage] });
    if (p.endsWith(`/sources/${DEMO_IDS.monograph}/file`)) {
      return route.fulfill({ body: pdf, contentType: 'application/pdf' });
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } });
  });
}

for (const locale of ['fr', 'en'] as const) {
  const s = messages[locale].m2.ai_draft.sources;
  test.describe(`visionneuse de sources IA (${locale})`, () => {
    test(`REQ-IA-013 REQ-IA-014 monographie PDF : page exacte, passage surligné, fil, intégrité, navigation, zoom (${locale})`, async ({
      page,
    }) => {
      await actAs(page.context(), 'author');
      await grantAiAccess(page, ['m2.ai_draft.read']);
      await mockSources(page);
      await page.goto(`/${locale}/m2/ai/sources-demo`);
      await expect(page.getByRole('heading', { level: 1, name: s.demo.title })).toBeVisible();

      const panel = page.getByTestId('ai-sources-panel');
      await expect(panel.getByText('Velquorastat 25 mg tablets (rev. 2026-03-18)')).toBeVisible();

      // Ouverture au clavier depuis le brouillon.
      const opener = page.locator('button[data-citation]').first();
      await opener.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: /\[PM §Hepatotoxicity\]/ });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByTestId('section-trail')).toContainText('Hepatotoxicity');
      await expect(dialog.getByTestId('section-trail')).toContainText('p. 9');
      await expect(dialog.getByTestId('integrity')).toContainText(s.viewer.integrity.verified);

      // PDF ouvert sur la page 9, passage surligné dans la couche texte de pdf.js.
      await expect(dialog.locator('.bv-pdf-page')).toHaveAttribute('data-page-number', '9');
      const marks = dialog.locator('.textLayer .bv-passage-mark');
      await expect(marks).toHaveCount(3);
      await expect(marks.first()).toHaveText(
        'Transient elevations of liver enzymes were reported in synthetic',
      );
      await expect(dialog.locator('.textLayer .bv-sr-only').first()).toHaveText(
        s.viewer.mark_start,
      );
      await expect(dialog.getByText(s.viewer.pdf.text_mismatch)).toHaveCount(0);
      await expectNoAxeViolations(page);

      // Navigation et zoom.
      await dialog.getByRole('button', { name: s.viewer.pdf.next }).click();
      await expect(dialog.locator('.bv-pdf-page')).toHaveAttribute('data-page-number', '10');
      await expect(marks).toHaveCount(0);
      await dialog.getByRole('button', { name: s.viewer.pdf.back_to_passage }).click();
      await expect(dialog.locator('.bv-pdf-page')).toHaveAttribute('data-page-number', '9');
      await expect(marks).toHaveCount(3);
      const before = await dialog.locator('.bv-pdf-page canvas').boundingBox();
      await dialog.getByRole('button', { name: s.viewer.pdf.zoom_in }).click();
      await expect(
        dialog.getByText(s.viewer.pdf.zoom_level.replace('{percent}', '150')),
      ).toBeVisible();
      await expect
        .poll(async () => (await dialog.locator('.bv-pdf-page canvas').boundingBox())?.width ?? 0)
        .toBeGreaterThan((before?.width ?? 0) + 50);
      await expect(marks).toHaveCount(3);

      // Focus piégé : la tabulation ne sort jamais du dialogue modal.
      for (let i = 0; i < 20; i += 1) {
        await page.keyboard.press('Tab');
        const outside = await page.evaluate(() => {
          const el = document.activeElement;
          return !!el && el !== document.body && !el.closest('dialog');
        });
        expect(outside).toBe(false);
      }

      // Échap ferme le dialogue et rend le focus à la citation.
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test(`source modifiée, résumé PubMed (NCBI), donnée interne, source introuvable (${locale})`, async ({
      page,
    }) => {
      await actAs(page.context(), 'author');
      await grantAiAccess(page, ['m2.ai_draft.read']);
      await mockSources(page);
      await page.goto(`/${locale}/m2/ai/sources-demo`);
      const panel = page.getByTestId('ai-sources-panel');

      await panel.getByRole('button', { name: /\[PM §Renal\]/ }).click();
      let dialog = page.getByRole('dialog');
      await expect(dialog.getByTestId('integrity')).toContainText(s.viewer.integrity.modified);
      await expect(dialog.locator('.bv-pdf-page')).toHaveAttribute('data-page-number', '4');
      await dialog.getByRole('button', { name: s.viewer.close }).click();
      await expect(dialog).toBeHidden();

      await panel.getByRole('button', { name: /\[1\]/ }).click();
      dialog = page.getByRole('dialog');
      await expect(dialog.getByTestId('ncbi-notice')).toContainText('NCBI');
      await expect(dialog.locator('mark.bv-passage-mark')).toContainText(
        'A synthetic patient developed',
      );
      await expect(dialog.getByRole('link', { name: s.viewer.pubmed.open })).toHaveAttribute(
        'href',
        'https://pubmed.ncbi.nlm.nih.gov/99999901/',
      );
      await expectNoAxeViolations(page);
      await page.keyboard.press('Escape');

      await panel.getByRole('button', { name: /\[(Data|Données)\]/ }).click();
      dialog = page.getByRole('dialog');
      await expect(dialog).toContainText('interval_case_count');
      await page.keyboard.press('Escape');

      await panel.getByRole('button', { name: /\[2\]/ }).click();
      dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('alert')).toContainText(s.viewer.errors.not_found_title);
      await expectNoAxeViolations(page);
    });
  });
}
