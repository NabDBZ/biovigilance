import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from './helpers/documents';
import { mockM8Api } from './helpers/m8-fixtures';

// Écrans de statistiques de M8 (lots M8-12 à M8-14) : E1 produits, E2 protocoles, E3 conformité,
// E4 instantanés et rapports, E5 définitions. API de M8 simulée (réponses des services réels sur le
// jeu fixe `fixture-kpi@1`) ; infobulle « Définition », graphiques accessibles (tableau équivalent,
// clavier), petits nombres masqués pour la direction, passage au détail refusé à la direction ;
// axe-core sans violation en FR et en EN. REQ-M8-002, REQ-M8-003, REQ-M8-006.

for (const locale of ['fr', 'en'] as const) {
  const m = messages[locale].m8;
  test.describe(`M8 statistiques (${locale})`, () => {
    test(`E1 produits : sections, infobulle « Définition », tableau équivalent, clavier (${locale})`, async ({
      page,
    }) => {
      await mockM8Api(page, 'qa');
      await page.goto(`/${locale}/stats/products`);
      await expect(
        page.getByRole('heading', { level: 1, name: m.screens.products.title }),
      ).toBeVisible();
      for (const s of ['e1a', 'e1b', 'e1c', 'e1d', 'e1e'] as const) {
        await expect(page.getByRole('heading', { level: 2, name: m.sections[s] })).toBeVisible();
      }
      const card = page.getByTestId('metric-KPI-M8-001');
      await expect(card.getByRole('group').first()).toBeVisible();
      // Infobulle « Définition » : formule, source, période, exclusions, version.
      await card.getByRole('button', { name: new RegExp(m.definition.button) }).click();
      const region = card.getByRole('region', {
        name: new RegExp(`${m.definition.button} KPI-M8-001`),
      });
      await expect(region).toBeVisible();
      for (const label of [
        m.definition.formula,
        m.definition.source,
        m.definition.period,
        m.definition.exclusions,
      ]) {
        await expect(region.getByText(label, { exact: true })).toBeVisible();
      }
      await card.getByRole('button', { name: new RegExp(m.definition.button) }).press('Escape');
      await expect(region).toBeHidden();
      // Tableau de données équivalent.
      await card.getByText(m.chart.dataTable, { exact: true }).first().click();
      await expect(card.getByRole('table').first()).toBeVisible();
      // Navigation au clavier : flèche droite annonce l'intervalle suivant.
      const chart = card.getByRole('group').first();
      await chart.focus();
      await expect(card.getByRole('status')).toContainText('2027-01');
      await chart.press('ArrowRight');
      await expect(card.getByRole('status')).toContainText('2027-02');
      await expectNoAxeViolations(page);
    });

    test(`E1 : un rôle « qa » peut passer au détail (lien vers le module source) (${locale})`, async ({
      page,
    }) => {
      const { calls } = await mockM8Api(page, 'qa');
      await page.goto(`/${locale}/stats/products`);
      const card = page.getByTestId('metric-KPI-M8-001');
      await card.getByRole('button', { name: m.ui.drilldown }).click();
      await expect.poll(() => calls.some((c) => c.includes('/drilldown/KPI-M8-001'))).toBe(true);
    });

    test(`REQ-M8-002 REQ-M8-006 direction : petits nombres masqués, aucun lien de détail (${locale})`, async ({
      page,
    }) => {
      const { calls } = await mockM8Api(page, 'executive');
      await page.goto(`/${locale}/stats/products`);
      const card = page.getByTestId('metric-KPI-M8-002');
      await expect(card).toBeVisible();
      await expect(card.getByText(/< 5/).first()).toBeVisible();
      await expect(card.getByText(m.ui.suppressedNote.replace('{threshold}', '5'))).toBeVisible();
      await expect(page.getByRole('button', { name: m.ui.drilldown })).toHaveCount(0);
      expect(calls.some((c) => c.includes('/drilldown/'))).toBe(false);
      await expectNoAxeViolations(page);
    });

    test(`E2 protocoles : études post-commercialisation « non disponible » (QO-M8-02) (${locale})`, async ({
      page,
    }) => {
      await mockM8Api(page, 'qa');
      await page.goto(`/${locale}/stats/protocols`);
      await expect(
        page.getByRole('heading', { level: 1, name: m.screens.protocols.title }),
      ).toBeVisible();
      await expect(page.getByTestId('unavailable-e2c_studies')).toContainText(
        m.unavailable.post_market_studies,
      );
      await expect(page.getByTestId('metric-KPI-M8-043')).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test(`E3 conformité : délais par règle, tableau équivalent (${locale})`, async ({ page }) => {
      await mockM8Api(page, 'qa');
      await page.goto(`/${locale}/stats/compliance`);
      await expect(
        page.getByRole('heading', { level: 1, name: m.screens.compliance.title }),
      ).toBeVisible();
      const card = page.getByTestId('metric-KPI-M8-050');
      await card.getByText(m.chart.dataTable, { exact: true }).first().click();
      await expect(card.getByRole('table').first()).toContainText('M1_HC_SERIOUS_DOMESTIC_ADR_15D');
      await expectNoAxeViolations(page);
    });

    test(`E4 instantanés : liste, état, empreinte, signature, export (${locale})`, async ({
      page,
    }) => {
      const { summary } = await mockM8Api(page, 'qa');
      await page.goto(`/${locale}/stats/snapshots`);
      await expect(page.getByRole('heading', { level: 1, name: m.snapshots.title })).toBeVisible();
      await expect(page.getByRole('table', { name: m.snapshots.listCaption })).toBeVisible();
      await expect(
        page.getByText(m.snapshots.statuses.signed, { exact: true }).first(),
      ).toBeVisible();
      await expect(page.getByRole('table', { name: m.snapshots.reportCaption })).toContainText(
        '2027-01',
      );
      const number =
        (await page
          .getByRole('button', { name: /^BIO-STAT-/ })
          .first()
          .textContent()) ?? '';
      expect(number).toMatch(/^BIO-STAT-2027-/);
      await page
        .getByRole('button', { name: /^BIO-STAT-/ })
        .first()
        .click();
      const detail = page.getByTestId('snapshot-detail');
      await expect(detail).toBeVisible();
      await expect(detail.getByTestId('snapshot-hash')).toHaveText(/^[0-9a-f]{64}$/);
      await detail.getByRole('button', { name: m.snapshots.export }).click();
      await expect(page.getByTestId('export-result')).toContainText('m8-export-2027-03-01');
      expect(summary.snapshotId).toBeTruthy();
      await expectNoAxeViolations(page);
    });

    test(`E5 définitions : catalogue, versions, valeur attendue du jeu fixe (${locale})`, async ({
      page,
    }) => {
      await mockM8Api(page, 'qa');
      await page.goto(`/${locale}/stats/definitions`);
      await expect(
        page.getByRole('heading', { level: 1, name: m.definitions.title }),
      ).toBeVisible();
      const row = page.getByTestId('definition-KPI-M8-001');
      await expect(row).toContainText('value : 4 ; 2');
      await expect(row).toContainText(m.definition.status.approved);
      await expect(page.getByRole('table', { name: m.definitions.caption })).toBeVisible();
      await expectNoAxeViolations(page);
    });
  });
}
