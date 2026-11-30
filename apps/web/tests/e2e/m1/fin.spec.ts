import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from '../helpers/documents';
import { M1_IDS } from '../../m1/handlers';
import { FIN_IDS, LITERATURE_INTAKES, mockFin, signChallenge } from './fin-fixtures';
import { mockM1Api } from './fixtures';

// Écrans du lot « M1 fin 2 » : rendu, comportement et axe-core sans violation, FR et EN.
test.describe.configure({ timeout: 90_000 });

for (const locale of ['fr', 'en'] as const) {
  const t = messages[locale].m1;

  test(`@REQ-M1-010 littérature (${locale}) : validité en attente et cas créé`, async ({
    page,
  }) => {
    await mockFin(page, [['GET', '/api/v1/m1/intakes', LITERATURE_INTAKES]]);
    await page.goto(`/${locale}/pv/literature`);
    await expect(page.getByRole('heading', { level: 1, name: t.literature.title })).toBeVisible();
    await expect(page.getByTestId('literature-row')).toHaveCount(2);
    await expect(page.getByText(t.literature.validityPending)).toBeVisible();
    await expect(page.getByRole('link', { name: t.literature.openCase })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test(`@REQ-M1-016 @REQ-M1-040 annulation (${locale}) : signature puis annulation`, async ({
    page,
    baseURL,
  }) => {
    const state = await mockM1Api(page, baseURL ?? '');
    state.status = 'acknowledged';
    const calls = await mockFin(page, [
      ['POST', '/nullify/sign-challenge', signChallenge(baseURL ?? '', locale), 201],
      [
        'POST',
        `/cases/${M1_IDS.case}/nullify`,
        { caseId: M1_IDS.case, versionNo: 2, signatureId: FIN_IDS.signature },
        201,
      ],
    ]);
    await page.goto(`/${locale}/pv/cases/${M1_IDS.case}`);
    await page.getByRole('link', { name: t.caseActions.nullify }).click();
    await expect(page.getByRole('heading', { level: 1, name: t.nullify.title })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByLabel(t.nullify.master).fill(FIN_IDS.case2);
    await page.getByLabel(t.nullify.reason).fill('SYNTH doublon confirmé');
    await page.getByRole('button', { name: t.nullify.sign }).click();
    await expect(page.getByTestId('sign-done')).toContainText(t.sign.doneNullify);
    expect(calls.some((c) => c.includes('/nullify ') && c.includes('SYNTH doublon'))).toBe(true);
  });

  test(`@REQ-M1-041 @REQ-M1-024 situations spéciales (${locale}) : alerte à M4`, async ({
    page,
    baseURL,
  }) => {
    await mockM1Api(page, baseURL ?? '');
    const calls = await mockFin(page, [
      [
        'POST',
        `/cases/${M1_IDS.case}/flags`,
        { caseId: M1_IDS.case, versionNo: 1, notified: ['diversion'], alreadyNotified: [] },
        201,
      ],
    ]);
    await page.goto(`/${locale}/pv/cases/${M1_IDS.case}`);
    await page.getByRole('link', { name: t.caseActions.flags }).click();
    await expect(page.getByRole('heading', { level: 1, name: t.flags.title })).toBeVisible();
    await expect(page.getByText(t.flags.none)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByLabel(t.flags.situation).selectOption('diversion');
    await page.getByRole('button', { name: t.flags.add }).click();
    await expect(page.getByTestId('flag-notice')).toHaveText(t.flags.notified);
    expect(calls.some((c) => c.includes('/flags') && c.includes('diversion'))).toBe(true);
  });

  test(`@REQ-M1-016 doublons (${locale}) : score, règles, décision`, async ({ page }) => {
    const candidate = {
      id: FIN_IDS.duplicate,
      caseAId: FIN_IDS.case2,
      caseBId: FIN_IDS.case,
      score: 80,
      ruleHits: ['patient_initials', 'product', 'pt'],
      decision: 'pending',
    };
    const calls = await mockFin(page, [
      ['GET', '/api/v1/m1/duplicates', { items: [candidate], total: 1 }],
      ['POST', `/duplicates/${FIN_IDS.duplicate}/decision`, { ...candidate, decision: 'pending' }],
    ]);
    await page.goto(`/${locale}/pv/duplicates`);
    await expect(page.getByRole('heading', { level: 1, name: t.duplicates.title })).toBeVisible();
    await expect(page.getByTestId('duplicate-row')).toHaveCount(1);
    await expect(
      page.getByText(t.duplicates.ruleNames.patient_initials, { exact: false }),
    ).toBeVisible();
    await page.getByRole('button', { name: t.duplicates.decide }).click();
    await page.getByLabel(t.duplicates.rationale).fill('SYNTH même patient');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: t.duplicates.submit }).click();
    await expect
      .poll(() => calls.some((c) => c.includes('/decision') && c.includes('duplicate')))
      .toBe(true);
  });
}
