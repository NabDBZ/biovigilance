import { messages } from '@biovigil/i18n';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  actAs,
  apiCreateDraft,
  apiFindByTitle,
  apiSubmit,
  expectNoAxeViolations,
  MOCK_API,
  uniqueTitle,
  type MockUser,
} from './helpers/documents';

// Lot M0-35 : bibliothèque (E5), fiche document (E6), éditeur (E7), signature (E9), sur l'API
// simulée (gestionnaires MSW de @biovigil/testing). Parcours de démonstration D1.
const fr = messages.fr.core;
const en = messages.en.core;
const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, v), text);

function editorBox(page: Page, locale: 'fr' | 'en' = 'fr') {
  return page.getByRole('textbox', { name: (locale === 'fr' ? fr : en).editor.content });
}

/** Signe l'étape en attente en tant que `user` : écran E9, réauthentification simulée, retour. */
async function signAs(
  page: Page,
  documentId: string,
  user: MockUser,
  meaning: 'reviewed' | 'approved',
) {
  await actAs(page.context(), user);
  await page.goto(`/fr/documents/${documentId}`);
  const label = fr.documents.common.meanings[meaning];
  await page
    .getByRole('link', { name: fill(fr.documents.detail.actions.sign, { meaning: label }) })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: fr.documents.sign.title }),
  ).toBeVisible();
  const manifestation = page.getByTestId('signature-manifestation');
  await expect(manifestation.getByTestId('sign-meaning')).toHaveText(label);
  await page.getByRole('button', { name: fr.documents.sign.reauth }).click();
  // Aller-retour vers l'IdP simulé (prompt=login + MFA), puis retour sur la page de rappel.
  await expect(page).toHaveURL(/\/fr\/documents\/sign\/callback\?state=.+&code=.+/);
  const result = page.getByTestId('signature-result');
  await expect(result).toContainText(fill(fr.documents.sign.result.success, { meaning: label }));
  return result;
}

test.describe('parcours D1 : créer, éditer, soumettre, signer, PDF/A', () => {
  test('@REQ-M0-027 @REQ-M0-028 @REQ-M0-031 @REQ-M0-032 @REQ-M0-047 créer → réviser → approuver → PDF/A', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const title = uniqueTitle('SOP D1 synthétique');
    await actAs(page.context(), 'author');

    // 1. Création depuis le gabarit signé, avec le plan de signature par défaut (AQ puis PV).
    await page.goto('/fr/documents');
    await page.getByRole('link', { name: fr.documents.library.newDocument }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: fr.documents.create.title }),
    ).toBeVisible();
    await expect(page.getByLabel(fr.documents.create.source.template)).toBeChecked();
    await page.getByLabel(fr.documents.create.docTitle).fill(title);
    await page.getByLabel(fr.documents.create.product).selectOption({ index: 1 });
    await page.getByRole('button', { name: fr.documents.create.submit }).click();

    // 2. Édition du brouillon et enregistrement (révision optimiste).
    await expect(page).toHaveURL(/\/fr\/documents\/[0-9a-f-]+\/edit$/);
    const documentId = /documents\/([0-9a-f-]+)\/edit/.exec(page.url())?.[1] ?? '';
    const editor = editorBox(page);
    await expect(editor).toHaveAttribute('contenteditable', 'true');
    await expect(editor).toContainText('Procédure normalisée (gabarit synthétique)');
    await editor.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Section ajoutée pendant la démonstration D1.');
    await expect(page.getByTestId('save-state')).toHaveText(fr.documents.edit.unsaved);
    await page.getByRole('button', { name: fr.documents.edit.save, exact: true }).click();
    await expect(page.getByTestId('save-state')).toHaveText(
      fill(fr.documents.edit.saved, { revision: '1' }),
    );

    // 3. Soumission en revue : le dialogue montre le plan de signature.
    await page.getByRole('button', { name: fr.documents.edit.submit }).click();
    const dialog = page.getByRole('dialog', { name: fr.documents.edit.submitDialog.title });
    await expect(dialog.getByTestId('signature-plan').locator('tbody tr')).toHaveCount(2);
    await dialog.getByRole('button', { name: fr.documents.edit.submitDialog.confirm }).click();
    await expect(page).toHaveURL(new RegExp(`/fr/documents/${documentId}$`));

    // Suivi de la progression : état, échéance avec compte à rebours, responsable, prochaine action.
    const progress = page.getByTestId('progress-card');
    await expect(progress.getByTestId('version-status-badge')).toHaveText(
      fr.documents.versionStatus.in_review,
    );
    await expect(progress.getByTestId('progress-deadline').locator('time')).toBeVisible();
    await expect(progress.getByTestId('progress-deadline')).toContainText(
      // Compte à rebours en clair (« Dans 3 jours »), forme plurielle du message ICU.
      'Dans 3 jours',
    );
    await expect(progress.getByTestId('progress-responsible')).toHaveText(fr.roles.qa);
    await expect(progress.getByTestId('progress-next')).toHaveText(
      fill(fr.documents.detail.progress.next.sign, {
        meaning: fr.documents.common.meanings.reviewed,
      }),
    );
    // L'auteur n'a pas d'étape : aucun bouton « Signer ».
    await expect(page.getByRole('link', { name: /Signer/ })).toHaveCount(0);

    // 4. Signature « reviewed » par l'AQ : manifestation complète, hachage de la cible.
    await actAs(page.context(), 'reviewer');
    await page.goto(`/fr/documents/${documentId}`);
    const versionHash = await page.request
      .get(`${MOCK_API}/documents/${documentId}`)
      .then(
        async (r) =>
          ((await r.json()) as { currentVersion: { hashSha256: string } }).currentVersion
            .hashSha256,
      );
    await page
      .getByRole('link', {
        name: fill(fr.documents.detail.actions.sign, {
          meaning: fr.documents.common.meanings.reviewed,
        }),
      })
      .click();
    const manifestation = page.getByTestId('signature-manifestation');
    await expect(manifestation.getByTestId('sign-statement')).toHaveText('J’ai revu ce document.');
    await expect(manifestation.getByTestId('sign-printed-name')).toHaveText(
      'Dominique Réviseure AQ (synthétique)',
    );
    await expect(manifestation.getByTestId('sign-target')).toContainText(title);
    await expect(manifestation.getByTestId('sign-hash')).toHaveText(versionHash);
    const reviewed = await signAs(page, documentId, 'reviewer', 'reviewed');
    await expect(reviewed).toContainText('Dominique Réviseure AQ (synthétique)');
    await page.getByRole('link', { name: fr.documents.common.backToDocument }).click();
    await expect(page.getByTestId('progress-responsible')).toHaveText(fr.roles.pv_head);

    // 5. Signature « approved » par le responsable PV : rendu PDF/A et verrouillage.
    await signAs(page, documentId, 'approver', 'approved');
    await page.getByRole('link', { name: fr.documents.common.backToDocument }).click();

    // 6. Version signée verrouillée, signatures affichées, PDF/A téléchargeable.
    await expect(page.getByTestId('locked-notice')).toBeVisible();
    await expect(page.getByTestId('progress-card').getByTestId('version-status-badge')).toHaveText(
      fr.documents.versionStatus.signed,
    );
    const signatures = page.getByTestId('signatures');
    await expect(signatures.locator('[data-signature-meaning="reviewed"]')).toContainText(
      'Dominique Réviseure AQ (synthétique)',
    );
    await expect(signatures.locator('[data-signature-meaning="approved"]')).toContainText(
      'Alex Responsable PV (synthétique)',
    );
    await expect(page.getByTestId('pdfa-rendition')).toContainText('PDF/A-2u');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: fr.documents.detail.renditions.pdfa }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.pdf$/);
    const bytes = await readFile((await download.path()) ?? '', 'utf8');
    expect(bytes.startsWith('%PDF')).toBe(true);
    expect(bytes).toContain(versionHash);

    // L'historique d'audit (lecture seule) trace création, soumission et signatures.
    const audit = page.getByTestId('audit-history');
    await expect(audit.locator('[data-audit-action="create"]').first()).toBeVisible();
    await expect(audit.locator('[data-audit-action="sign"]')).toHaveCount(2);

    // L'éditeur affiche la version signée en lecture seule.
    await page.getByRole('link', { name: fr.documents.detail.actions.view }).click();
    await expect(editorBox(page)).toHaveAttribute('contenteditable', 'false');
    await expect(page.getByRole('toolbar')).toHaveCount(0);
    await expect(page.getByTestId('locked-notice')).toBeVisible();
    await expect(page.getByRole('button', { name: fr.documents.edit.submit })).toHaveCount(0);
  });

  test('@REQ-M0-030 rejet avec motif : retour au brouillon', async ({ page }) => {
    const doc = await apiCreateDraft(page, uniqueTitle('Rejet synthétique'));
    await apiSubmit(page, doc.currentVersion.id);
    await actAs(page.context(), 'reviewer');
    await page.goto(`/fr/documents/${doc.id}/sign?version=${doc.currentVersion.id}`);
    await page.getByLabel(fr.documents.sign.reject.reason).fill('Section 2 incomplète (test).');
    await page.getByRole('button', { name: fr.documents.sign.reject.submit }).click();
    await expect(page).toHaveURL(new RegExp(`/fr/documents/${doc.id}$`));
    await expect(page.getByTestId('progress-card').getByTestId('version-status-badge')).toHaveText(
      fr.documents.versionStatus.draft,
    );
  });

  test('enregistrement : une révision périmée est signalée (CONFLICT)', async ({ page }) => {
    const doc = await apiCreateDraft(page, uniqueTitle('Conflit synthétique'));
    await page.goto(`/fr/documents/${doc.id}/edit`);
    const editor = editorBox(page);
    await expect(editor).toHaveAttribute('contenteditable', 'true');
    // Une autre session enregistre entre-temps (révision 0 → 1).
    const other = await page.request.put(
      `${MOCK_API}/document-versions/${doc.currentVersion.id}/content`,
      { data: { tiptapJson: { type: 'doc', content: [] }, revision: 0 } },
    );
    expect(other.ok()).toBe(true);
    await editor.click();
    await page.keyboard.type('Modification concurrente');
    await page.getByRole('button', { name: fr.documents.edit.save, exact: true }).click();
    const alert = page.locator('[role="alert"][data-error-code]');
    await expect(alert).toHaveAttribute('data-error-code', 'CONFLICT');
    await expect(alert).toContainText(fr.documents.common.errors.CONFLICT);
    // Recharger reprend la révision courante.
    await alert.getByRole('button', { name: fr.documents.edit.reload }).click();
    await expect(page.locator('[role="alert"][data-error-code]')).toHaveCount(0);
    await expect(editor).not.toContainText('Modification concurrente');
  });
});

test.describe('bibliothèque (E5)', () => {
  test('filtres : type, statut, produit, DIN, langue et recherche', async ({ page }) => {
    await actAs(page.context(), 'author');
    await page.goto('/fr/documents');
    const table = page.getByRole('table', { name: fr.documents.library.table.caption });
    await expect(table.getByRole('link', { name: 'Synthetic internal memo' })).toBeVisible();

    await page
      .getByLabel(fr.documents.library.filters.language, { exact: true })
      .selectOption('en');
    await expect(table.getByRole('link', { name: 'Synthetic internal memo' })).toBeVisible();
    await expect(
      table.getByRole('link', { name: 'Politique synthétique de gestion des signaux' }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: fr.documents.library.filters.reset }).click();

    await page.getByLabel(fr.documents.library.filters.product).selectOption({
      label: 'SYNTHÉTAMINE (synthétique)',
    });
    await page.getByLabel(fr.documents.library.filters.din).selectOption({ index: 1 });
    await expect(
      table.getByRole('link', { name: 'Politique synthétique de gestion des signaux' }),
    ).toBeVisible();
    await expect(table.getByRole('link', { name: 'Synthetic internal memo' })).toHaveCount(0);
    await page.getByRole('button', { name: fr.documents.library.filters.reset }).click();

    await page.getByLabel(fr.documents.library.filters.type).selectOption('template');
    await page.getByLabel(fr.documents.library.filters.status).selectOption('signed');
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await page.getByRole('button', { name: fr.documents.library.filters.reset }).click();

    await page.getByLabel(fr.documents.library.filters.search).fill('memo');
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await page.getByLabel(fr.documents.library.filters.search).fill('aucun-document-xyz');
    await expect(page.getByText(fr.documents.library.empty)).toBeVisible();
  });

  test('création d’un document vide', async ({ page }) => {
    await actAs(page.context(), 'author');
    await page.goto('/fr/documents/new');
    await page.getByLabel(fr.documents.create.source.blank).check();
    await page.getByLabel(fr.documents.create.docTitle).fill(uniqueTitle('Vide synthétique'));
    await page.getByLabel(fr.documents.create.docType).selectOption('report');
    await page.getByRole('button', { name: fr.documents.create.submit }).click();
    await expect(page).toHaveURL(/\/edit$/);
    await expect(page.getByTestId('version-status')).toHaveText(fr.documents.versionStatus.draft);
  });
});

test.describe('accessibilité WCAG 2.1 AA (axe-core)', () => {
  for (const locale of ['fr', 'en'] as const) {
    const m = locale === 'fr' ? fr : en;

    test(`bibliothèque et création (${locale})`, async ({ page }) => {
      await actAs(page.context(), 'author');
      await page.goto(`/${locale}/documents`);
      await expect(
        page.getByRole('heading', { level: 1, name: m.documents.library.title }),
      ).toBeVisible();
      await expect(page.getByRole('table')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.goto(`/${locale}/documents/new`);
      await expect(page.getByLabel(m.documents.create.template, { exact: true })).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test(`fiche, éditeur, signature et résultat (${locale})`, async ({ page }) => {
      test.setTimeout(90_000);
      const doc = await apiCreateDraft(page, uniqueTitle(`A11y ${locale}`));
      // Fiche et éditeur d'un brouillon.
      await page.goto(`/${locale}/documents/${doc.id}`);
      await expect(page.getByTestId('audit-history')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.goto(`/${locale}/documents/${doc.id}/edit`);
      await expect(editorBox(page, locale)).toBeVisible();
      await expectNoAxeViolations(page);
      // Dialogue de soumission.
      await page.getByRole('button', { name: m.documents.edit.submit }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: m.documents.edit.submitDialog.confirm }).click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/documents/${doc.id}$`));
      // Fiche en revue, puis écran de signature et résultat.
      await actAs(page.context(), 'reviewer');
      await page.reload();
      await expect(page.getByTestId('progress-deadline').locator('time')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.goto(`/${locale}/documents/${doc.id}/sign?version=${doc.currentVersion.id}`);
      await expect(page.getByTestId('signature-manifestation')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: m.documents.sign.reauth }).click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/documents/sign/callback`));
      await expect(page.getByTestId('signature-result')).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test(`version signée verrouillée (${locale})`, async ({ page }) => {
      await actAs(page.context(), 'author');
      const policy = await apiFindByTitle(page, 'Politique synthétique de gestion des signaux');
      await page.goto(`/${locale}/documents/${policy.id}`);
      await expect(page.getByTestId('locked-notice')).toBeVisible();
      await expect(page.getByTestId('pdfa-rendition')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.goto(`/${locale}/documents/${policy.id}/edit`);
      await expect(editorBox(page, locale)).toHaveAttribute('aria-readonly', 'true');
      await expectNoAxeViolations(page);
    });
  }
});
