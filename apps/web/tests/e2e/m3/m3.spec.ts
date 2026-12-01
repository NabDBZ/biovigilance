import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from '../helpers/documents';
import { IDS, mockM3Api } from './fixtures';

// Lot M3-16 : écrans de M3 (stratégies, exécutions, tri L1 et L2, cas, synthèse de période) sur
// une API de M3 simulée (interception, données synthétiques). Axe-core sans violation, FR et EN.
// Premier rendu d'une page après le démarrage du serveur : délai généreux.
test.describe.configure({ timeout: 90_000 });

const SCREENS = [
  { path: '/m3', title: 'dashboard.title' },
  { path: '/m3/strategies', title: 'strategies.title' },
  { path: `/m3/strategies/${IDS.strategy}`, title: 'strategies.detailTitle' },
  { path: '/m3/runs', title: 'runs.title' },
  { path: '/m3/screening/l1', title: 'l1.title' },
  { path: `/m3/screening/l2/${IDS.article}`, title: 'l2.title' },
  { path: '/m3/cases', title: 'cases.title' },
  { path: '/m3/period-summary', title: 'periodSummary.title' },
] as const;

const at = (o: unknown, key: string): string =>
  key.split('.').reduce((v, k) => (v as Record<string, unknown>)[k], o) as string;

for (const locale of ['fr', 'en'] as const) {
  const t = messages[locale].m3;
  for (const s of SCREENS) {
    test(`@REQ-M3-008 @REQ-M3-020 écran ${s.path} (${locale}) : rendu et accessibilité`, async ({
      page,
    }) => {
      await mockM3Api(page);
      await page.goto(`/${locale}${s.path}`);
      const title = at(t, s.title).replace('{version}', '1');
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(page.getByRole('status').filter({ hasText: t.common.loading })).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  }
}

test('@REQ-M3-001 @REQ-M3-008 tableau de bord : état, échéance avec compte à rebours, responsable, prochaine action', async ({
  page,
}) => {
  await mockM3Api(page);
  const t = messages.fr.m3;
  await page.goto('/fr/m3');
  const rows = page.getByTestId('dossier-row');
  await expect(rows).toHaveCount(3);
  const first = rows.first();
  await expect(first).toContainText(t.states.to_screen_l1);
  await expect(first).toContainText(t.roles.pv_specialist);
  await expect(first).toContainText(t.actions.screen_l1);
  await expect(first).toContainText('Dans 2 jours');
  await expect(rows.nth(1)).toContainText(t.common.countdown.overdue.short);
  await expect(page.getByTestId('coverage-row')).toContainText(t.dashboard.noGap);
  await expect(page.getByTestId('ncbi-notice')).toBeVisible();
});

test('@REQ-M3-006 @REQ-M3-007 tri L1 au clavier : surlignage et raccourci « N »', async ({
  page,
}) => {
  const api = await mockM3Api(page);
  const t = messages.fr.m3;
  await page.goto('/fr/m3/screening/l1');
  const current = page.getByTestId('l1-current');
  await expect(
    current
      .locator('mark')
      .filter({ hasText: /oxycodone/i })
      .first(),
  ).toBeVisible();
  await expect(
    current
      .locator('mark')
      .filter({ hasText: /overdose|pregnancy/i })
      .first(),
  ).toBeVisible();
  await page.keyboard.press('n');
  await expect(page.getByText(t.l1.empty)).toBeVisible();
  expect(api.screenings).toEqual([
    expect.objectContaining({
      level: 'L1',
      l1Decision: 'not_relevant',
      notRelevantReason: 'no_safety_content',
    }),
  ]);
});

test('@REQ-M3-009 @REQ-M3-010 tri L2 et cas : grille des critères, jour 0, transmission à M1', async ({
  page,
}) => {
  await mockM3Api(page);
  const t = messages.en.m3;
  await page.goto(`/en/m3/screening/l2/${IDS.article}`);
  await expect(page.getByTestId('criteria-row')).toHaveCount(1);
  await expect(page.getByTestId('outcome-item')).toContainText(t.day0Bases.notice_retrieval);
  await page.goto('/en/m3/cases');
  await expect(page.getByTestId('case-row')).toContainText(t.states.sent);
});
