import AxeBuilder from '@axe-core/playwright';
import { expect, type BrowserContext, type Page } from '@playwright/test';

/** API simulée servie par `tests/mock-api/server.ts` (voir `playwright.config.ts`). */
export const MOCK_API = `http://127.0.0.1:${process.env.MOCK_API_PORT ?? 4010}/api/v1/m0`;

export type MockUser = 'author' | 'reviewer' | 'approver' | 'admin' | 'inspector';

/** Choisit l'utilisateur fictif de l'API simulée (témoin `bv_mock_user`, partagé entre ports). */
export async function actAs(context: BrowserContext, user: MockUser): Promise<void> {
  await context.addCookies([
    { name: 'bv_mock_user', value: user, domain: '127.0.0.1', path: '/', sameSite: 'Lax' },
  ]);
}

/** Aucune violation WCAG 2.1 A/AA (ni bonne pratique) détectée par axe-core. */
export async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}) : ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary).toEqual([]);
}

interface DocumentJson {
  id: string;
  number: string;
  title: string;
  currentVersion: { id: string; version: string; status: string; hashSha256?: string };
}

/** Crée un brouillon par l'API simulée (en tant qu'auteur), avec le plan AQ puis PV. */
export async function apiCreateDraft(page: Page, title: string): Promise<DocumentJson> {
  await actAs(page.context(), 'author');
  const response = await page.request.post(`${MOCK_API}/documents`, {
    data: {
      type: 'sop',
      title,
      module: 'm0',
      language: 'fr',
      classificationCode: 'CORE-SOP',
      source: { kind: 'blank' },
      signaturePlanOverride: [
        { order: 1, meaning: 'reviewed', assigneeRole: 'qa' },
        { order: 2, meaning: 'approved', assigneeRole: 'pv_head' },
      ],
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as DocumentJson;
}

/** Soumet en revue par l'API simulée (en tant qu'auteur). */
export async function apiSubmit(page: Page, versionId: string): Promise<void> {
  await actAs(page.context(), 'author');
  const response = await page.request.post(
    `${MOCK_API}/document-versions/${versionId}/submit-for-review`,
  );
  expect(response.ok()).toBe(true);
}

/** Document de l'API simulée par titre (données d'amorçage). */
export async function apiFindByTitle(page: Page, title: string): Promise<DocumentJson> {
  const response = await page.request.get(`${MOCK_API}/documents?limit=100`);
  const { items } = (await response.json()) as { items: DocumentJson[] };
  const doc = items.find((d) => d.title === title);
  if (!doc) throw new Error(`document introuvable : ${title}`);
  return doc;
}

/** Titre unique par test (l'API simulée est partagée par les tests parallèles). */
export function uniqueTitle(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
}
