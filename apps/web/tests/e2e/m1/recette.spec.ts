import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { M1_IDS } from '../../m1/handlers';
import { expectNoAxeViolations } from '../helpers/documents';
import { mockFin } from './fin-fixtures';
import { mockM1Api } from './fixtures';

// Recette de M1 (lot M1-35) : parcours de la navigation du poste PV, FR et EN, chaque écran rendu
// avec ses données simulées (aucune erreur d'API) et sans violation axe-core. Références REQ pour M7.
test.describe.configure({ timeout: 120_000 });

const emptyCompliance = {
  from: '2027-01-01',
  to: '2027-12-31',
  groupBy: 'month',
  targetOnTimeRate: 1,
  groups: [],
  lateCauses: [],
  dueSoon: { atJ5: 0, atJ2: 0 },
  partnerTimeliness: [],
  openFollowUps: 0,
  pregnanciesInFollowUp: 0,
  volumeByChannel: [],
  controlledSubstanceCases: 0,
  specialSituations: [],
  byRule: [],
};

for (const locale of ['fr', 'en'] as const) {
  const t = messages[locale].m1;
  test(`@REQ-M1-002 @REQ-M1-032 @REQ-M1-035 recette (${locale}) : navigation de tous les écrans du poste PV`, async ({
    page,
    baseURL,
  }) => {
    await mockM1Api(page, baseURL ?? '');
    await mockFin(page, [
      ['GET', '/duplicates', { items: [], total: 0 }],
      ['GET', '/dashboards/readiness', { ready: true, missing: [], format: 'R2' }],
      ['GET', '/dashboards/compliance', emptyCompliance],
      ['GET', '/config/flags', { flags: [] }],
      ['GET', '/fallback', { open: null, entries: [], report: null, episodeId: null }],
    ]);
    await page.goto(`/${locale}/pv/intake`);
    const screens: [keyof typeof t.nav, string][] = [
      ['cases', t.cases.title],
      ['acks', t.acks.title],
      ['literature', t.literature.title],
      ['duplicates', t.duplicates.title],
      ['imports', t.imports.title],
      ['partners', t.partners.title],
      ['exports', t.exports.listingTitle],
      ['dashboard', t.dashboard.title],
      ['settings', t.settings.title],
      ['fallback', t.fallback.title],
    ];
    for (const [key, title] of screens) {
      await page
        .getByRole('navigation', { name: t.nav.section })
        .getByRole('link', { name: t.nav[key] })
        .click();
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(page.getByRole('status').filter({ hasText: t.common.loading })).toHaveCount(0);
      await expect(page.locator('p[role="alert"]')).toHaveCount(0);
      await expectNoAxeViolations(page);
    }
    // Poste de travail d'un cas accepté : actions du cycle de vie accessibles.
    await page.goto(`/${locale}/pv/cases/${M1_IDS.case}`);
    await expect(page.getByRole('navigation', { name: t.caseActions.label })).toBeVisible();
    await expect(page.getByRole('link', { name: t.caseActions.followUps })).toBeVisible();
    await expectNoAxeViolations(page);
  });
}
