import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, apiCreateDraft, expectNoAxeViolations, uniqueTitle } from './helpers/documents';

// Lot M0-31 : suivi des modifications dans l'éditeur (extensions maison MIT).
const fr = messages.fr.core;

test('@REQ-M0-017 mode suivi : la saisie devient une suggestion attribuée, acceptable', async ({
  page,
}) => {
  await actAs(page.context(), 'author');
  const doc = await apiCreateDraft(page, uniqueTitle('Suivi synthétique'));
  await page.goto(`/fr/documents/${doc.id}/edit`);
  await page.getByTestId('track-changes-toggle').click();
  await expect(page.getByTestId('track-changes-toggle')).toHaveAttribute('aria-pressed', 'true');
  const editor = page.getByRole('textbox', { name: fr.editor.content });
  await editor.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' suggestion');
  const list = page.getByTestId('suggestions');
  await expect(list.locator('[data-suggestion-kind="insertion"]')).toContainText('suggestion');
  await expect(list).toContainText('Camille Rédactrice (synthétique)');
  await expectNoAxeViolations(page);
  await list.getByRole('button', { name: fr.editor.suggestions.accept }).first().click();
  await expect(page.getByText(fr.editor.suggestions.empty)).toBeVisible();
  await expect(editor).toContainText('suggestion');
});
