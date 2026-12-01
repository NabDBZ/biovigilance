import { m7DossierSchema } from '@biovigil/contracts/m7';
import { messages } from '@biovigil/i18n';
import { expect, test, type Page } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';

// Lots M7-27 à M7-29 : écrans de qualité. Chaque dossier affiche son état, son échéance avec
// compte à rebours, son responsable et la prochaine action. API de M7 interceptée avec des
// réponses synthétiques validées par les contrats ; axe-core sans violation en FR et en EN.

const uuid = (n: number) => `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000 + 3_600_000).toISOString();

const DOSSIERS = [
  {
    kind: 'capa',
    id: uuid(1),
    number: 'BIO-CAPA-2026-001',
    title: 'Corriger la file des ICSR',
    status: 'in_progress',
    dueAt: inDays(-2),
    owner: { userId: uuid(0xa1) },
    nextAction: 'implement',
  },
  {
    kind: 'deviation',
    id: uuid(2),
    number: 'BIO-DEV-2026-001',
    title: 'Écart synthétique',
    status: 'opened',
    dueAt: inDays(10),
    owner: { userId: uuid(0xa2) },
    nextAction: 'investigate',
  },
  {
    kind: 'privacy_incident',
    id: uuid(3),
    number: 'BIO-INC-RP-2026-001',
    title: 'BIO-INC-RP-2026-001',
    status: 'reported',
    dueAt: inDays(2),
    owner: { role: 'privacy_officer' },
    nextAction: 'contain',
  },
  {
    kind: 'continuity',
    id: uuid(4),
    number: 'N3',
    title: 'N3',
    status: 'to_reconcile',
    dueAt: null,
    owner: { userId: uuid(0xa3) },
    nextAction: 'reconcile',
  },
].map((d) => m7DossierSchema.parse(d));

async function mockM7Api(page: Page) {
  await page.route('**/api/v1/m7/dossiers**', (route) => {
    const kind = new URL(route.request().url()).searchParams.get('kind');
    const items = DOSSIERS.filter((d) => !kind || d.kind === kind);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items }),
    });
  });
}

for (const locale of ['fr', 'en'] as const) {
  const m = messages[locale].m7.quality;
  test.describe(`M7 qualité (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await actAs(page.context(), 'author');
      await mockM7Api(page);
    });

    test(`REQ-M7-027 REQ-M7-037 tableau des dossiers : état, échéance avec compte à rebours, responsable, prochaine action (${locale})`, async ({
      page,
    }) => {
      await page.goto(`/${locale}/quality`);
      await expect(page.getByRole('heading', { level: 1, name: m.title })).toBeVisible();
      const table = page.getByTestId('dossiers');
      await expect(table.getByRole('rowheader', { name: /BIO-CAPA-2026-001/ })).toBeVisible();
      await expect(table.getByText(m.statuses.in_progress)).toBeVisible();
      await expect(table.getByText(m.actions.implement)).toBeVisible();
      await expect(table.getByText(m.roles.privacy_officer)).toBeVisible();
      await expect(table.getByText(m.countdown.none)).toBeVisible();
      await expect(
        table.getByText(locale === 'fr' ? 'En retard de 2 jours' : '2 days overdue'),
      ).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test(`REQ-M7-020 REQ-M7-027 sections : déviations et continuité (${locale})`, async ({
      page,
    }) => {
      await page.goto(`/${locale}/quality/deviations`);
      await expect(
        page.getByRole('heading', { level: 1, name: m.sections.deviations }),
      ).toBeVisible();
      const table = page.getByTestId('dossiers');
      await expect(table.getByRole('row')).toHaveCount(2);
      await expect(table.getByText(m.actions.investigate)).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByRole('link', { name: m.sections.continuity }).click();
      await expect(
        page.getByRole('heading', { level: 1, name: m.sections.continuity }),
      ).toBeVisible();
      await expect(page.getByTestId('dossiers').getByText(m.actions.reconcile)).toBeVisible();
      await expectNoAxeViolations(page);
    });
  });
}
