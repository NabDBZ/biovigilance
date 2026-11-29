import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { M1_IDS } from '../../m1/handlers';
import { expectNoAxeViolations } from '../helpers/documents';
import { mockM1Api } from './fixtures';

// Lots M1-20 et M1-36 : écrans de M1 (réception, liste des cas, poste de travail et ses onglets,
// accusés) sur une API de M1 simulée (MSW, données synthétiques). Axe-core sans violation, FR et EN.
test.describe.configure({ timeout: 90_000 });

const TABS = ['general', 'coding', 'triage', 'narrative', 'causality', 'review', 'e2b', 'acks'];

const SCREENS = [
  { path: '/pv/intake', title: (t: (typeof messages)['fr']['m1']) => t.intake.title },
  { path: '/pv/cases', title: (t: (typeof messages)['fr']['m1']) => t.cases.title },
  {
    path: `/pv/cases/${M1_IDS.case}`,
    title: (t: (typeof messages)['fr']['m1']) =>
      t.workspace.title.replace('{number}', 'BIO-ICSR-2027-000123'),
  },
  { path: '/pv/acks', title: (t: (typeof messages)['fr']['m1']) => t.acks.title },
];

for (const locale of ['fr', 'en'] as const) {
  const t = messages[locale].m1;
  for (const s of SCREENS) {
    test(`@REQ-M1-032 @REQ-M1-034 écran ${s.path} (${locale}) : rendu et accessibilité`, async ({
      page,
      baseURL,
    }) => {
      await mockM1Api(page, baseURL ?? '');
      await page.goto(`/${locale}${s.path}`);
      await expect(page.getByRole('heading', { level: 1, name: s.title(t) })).toBeVisible();
      await expect(page.getByRole('status').filter({ hasText: t.common.loading })).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  }
  test(`@REQ-M1-020 @REQ-M1-008 onglets du poste de travail (${locale}) : accessibilité`, async ({
    page,
    baseURL,
  }) => {
    await mockM1Api(page, baseURL ?? '');
    await page.goto(`/${locale}/pv/cases/${M1_IDS.case}`);
    for (const tab of TABS) {
      const key = tab as keyof typeof t.workspace.tabs;
      await page.getByRole('tab', { name: t.workspace.tabs[key] }).click();
      await expect(page.getByRole('tab', { name: t.workspace.tabs[key] })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(page.getByRole('status').filter({ hasText: t.common.loading })).toHaveCount(0);
      await expectNoAxeViolations(page);
    }
  });
}

test('@REQ-M1-002 fiche du cas : état, échéance à la minute, responsable, prochaine action', async ({
  page,
  baseURL,
}) => {
  await mockM1Api(page, baseURL ?? '');
  const t = messages.fr.m1;
  await page.goto(`/fr/pv/cases/${M1_IDS.case}`);
  const banner = page.getByTestId('case-banner');
  await expect(banner.getByTestId('case-status')).toContainText(t.statuses.medical_review);
  await expect(banner.getByTestId('case-owner')).toHaveText(t.roles.medical_reviewer);
  await expect(banner.getByTestId('case-next')).toHaveText(t.next.sign_review);
  await expect(banner.getByTestId('due')).toContainText(/3 j 4 h 2\d min restants/);
});

test('@REQ-M1-032 PII masquées par défaut ; démasquage par motif codé (audité côté serveur)', async ({
  page,
  baseURL,
}) => {
  const state = await mockM1Api(page, baseURL ?? '');
  const t = messages.fr.m1.workspace.general;
  await page.goto(`/fr/pv/cases/${M1_IDS.case}`);
  await expect(page.getByTestId('pii-masked').first()).toBeVisible();
  await expect(page.getByText('SYNTH Nom')).toHaveCount(0);
  await page.getByLabel(t.unmaskReason).selectOption('medical_assessment');
  await page.getByRole('button', { name: t.unmask }).click();
  await expect(page.getByTestId('unmasked-notice')).toBeVisible();
  await expect(page.getByText('SYNTH Nom')).toBeVisible();
  expect(state.unmaskedWith).toBe('medical_assessment');
});

test('@REQ-M1-034 formulaire interne : accusé avec numéro d’intake', async ({ page, baseURL }) => {
  const state = await mockM1Api(page, baseURL ?? '');
  const t = messages.fr.m1.intake.form;
  await page.goto('/fr/pv/intake');
  await page.getByLabel(t.reporterName).fill('SYNTH Déclarant');
  await page.getByLabel(t.initials).fill('SY');
  await page.getByLabel(t.product).fill('SYNTH Bio-Oxycodone');
  await page.getByLabel(t.event).fill('SYNTH somnolence');
  await page.getByRole('button', { name: t.submit }).click();
  await expect(page.getByTestId('intake-ack')).toContainText('BIO-INT-2027-000042');
  expect(state.submittedForms).toHaveLength(1);
  await expect(page.getByTestId('intake-row').first().getByTestId('due')).toBeVisible();
});

test('@REQ-M1-020 codage MedDRA : avertissement LLT non courant, terme enregistré', async ({
  page,
  baseURL,
}) => {
  const state = await mockM1Api(page, baseURL ?? '');
  const t = messages.fr.m1.workspace;
  await page.goto(`/fr/pv/cases/${M1_IDS.case}?tab=coding`);
  await page.getByLabel(t.coding.search).fill('somno');
  await page.getByRole('button', { name: t.coding.searchButton }).click();
  await expect(page.getByTestId('meddra-hit')).toHaveCount(2);
  await expect(page.getByText(t.coding.nonCurrent)).toBeVisible();
  await page.getByTestId('meddra-hit').first().getByRole('button', { name: t.coding.use }).click();
  await expect(page.getByText(t.coding.coded)).toBeVisible();
  expect(JSON.stringify(state.patches[0])).toContain('19990002');
});

test('@REQ-M1-032 @REQ-M1-039 revue signée (réauthentification) puis soumission E2B et ACK', async ({
  page,
  baseURL,
}) => {
  const state = await mockM1Api(page, baseURL ?? '');
  const t = messages.fr.m1;
  await page.goto(`/fr/pv/cases/${M1_IDS.case}?tab=review`);
  await page.getByRole('button', { name: t.workspace.review.signReviewed }).click();
  await expect(page.getByTestId('sign-done')).toContainText(t.sign.doneCase);
  expect(state.signatures[0]).toMatchObject({ meaning: 'reviewed' });
  state.status = 'submission_pending';
  await page.goto(`/fr/pv/cases/${M1_IDS.case}?tab=e2b`);
  await page.getByRole('button', { name: t.workspace.e2b.submit }).click();
  await expect(page.getByTestId('sign-done')).toContainText(t.sign.doneMessage);
  expect(state.submissions).toHaveLength(1);
  await page.goto('/fr/pv/acks');
  await expect(page.getByTestId('ack-row')).toContainText(t.ackCodes.AA);
});
