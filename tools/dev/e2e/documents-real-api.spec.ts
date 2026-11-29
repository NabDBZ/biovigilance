/**
 * Démo D1 contre l'API réelle : connexion OIDC par l'émetteur de développement (compte
 * synthétique, MFA simulée), document créé par l'API, puis bibliothèque `/fr/documents`, fiche
 * et éditeur (contenu lu par `GET /document-versions/{id}/content`). REQ-M0-013 REQ-M0-025.
 * Données synthétiques seulement.
 */
import { expect, test, type Page } from '@playwright/test';

const API = 'http://localhost:4000';

async function login(page: Page, account: string): Promise<void> {
  await page.goto(`${API}/api/v1/m0/auth/login`);
  await page.locator(`a[href*="login_hint=${account}"]`).click();
  await page.waitForURL(/localhost:3000/);
}

test('REQ-M0-013 REQ-M0-025 : bibliothèque, fiche et éditeur sur l’API réelle', async ({
  page,
}) => {
  await login(page, 'pv_specialist');
  const me = await page.request.get(`${API}/api/v1/m0/me`);
  expect(me.status()).toBe(200);
  expect(((await me.json()) as { roles: string[] }).roles).toContain('pv_specialist');

  const title = `SOP synthétique de démonstration ${Date.now()}`;
  const created = await page.request.post(`${API}/api/v1/m0/documents`, {
    data: {
      type: 'sop',
      title,
      module: 'm0',
      language: 'fr',
      classificationCode: 'PV-03-02',
      source: {
        kind: 'generated',
        tiptapJson: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Objet fictif.' }] }],
        },
      },
    },
  });
  expect(created.status()).toBe(201);
  const doc = (await created.json()) as { id: string };

  await page.goto('/fr/documents');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('library-count')).toBeVisible();
  await expect(page.getByText(title)).toBeVisible();

  await page.goto(`/fr/documents/${doc.id}`);
  await expect(page.getByText(title).first()).toBeVisible();

  await page.goto(`/fr/documents/${doc.id}/edit`);
  await expect(page.getByText('Objet fictif.')).toBeVisible();
});
