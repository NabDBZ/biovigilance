import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';
import { mockM6Api } from './helpers/m6-fixtures';

// Lot M6-23 : suivi, profil et contacts, dossiers, démarches externes. API de M6 interceptée
// avec des réponses synthétiques validées par les contrats ; axe-core sans violation en FR et EN.
for (const [locale, m] of [
  ['fr', messages.fr.m6],
  ['en', messages.en.m6],
] as const) {
  test.describe(`M6 profil, dossiers et démarches (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await actAs(page.context(), 'author');
    });

    test(`@REQ-M6-010 suivi : état, échéance avec compte à rebours, responsable, prochaine action (${locale})`, async ({
      page,
    }) => {
      await mockM6Api(page);
      await page.goto(`/${locale}/submissions`);
      await expect(page.getByRole('heading', { level: 1, name: m.board.title })).toBeVisible();
      const rows = page.getByTestId('board-row');
      await expect(rows).toHaveCount(3);
      const first = rows.first();
      await expect(first).toContainText(m.statuses.manual_pending);
      await expect(first).toContainText(m.board.owners.qp_rsd);
      await expect(first).toContainText(m.board.actions.record_proof);
      // Compte à rebours : une échéance dépassée est signalée « en retard ».
      await expect(rows.nth(1)).toContainText(m.countdown.overdue.short);
      await expectNoAxeViolations(page);
    });

    test(`@REQ-M6-015 profil : numéro REP, contacts masqués, modification avec raison (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM6Api(page);
      await page.goto(`/${locale}/submissions/profile`);
      await expect(page.getByTestId('company-id')).toHaveText('SYNTH-0001');
      await expect(
        page.getByTestId('contacts').getByRole('cell', { name: m.common.masked }).first(),
      ).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByLabel(m.profile.companyIdInput).fill('SYNTH-0002');
      await page.getByLabel(m.common.reason).fill('Nouveau numéro attribué');
      await page.getByRole('button', { name: m.common.save }).click();
      await expect(page.getByRole('status').filter({ hasText: m.common.saved })).toBeVisible();
      expect(calls.profile).toEqual([
        { hcCompanyId: 'SYNTH-0002', reason: 'Nouveau numéro attribué' },
      ]);
    });

    test(`@REQ-M6-016 dossiers : liste, demande de numéro, création (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM6Api(page);
      await page.goto(`/${locale}/submissions/dossiers`);
      await expect(page.getByTestId('dossiers').getByText('p123456')).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByLabel(m.dossiers.plannedFilingDate).fill('2027-03-15');
      await page.getByRole('button', { name: m.dossiers.request }).click();
      await expect(
        page.getByRole('status').filter({ hasText: m.dossiers.requestSent }),
      ).toBeVisible();
      expect(calls.dossierRequests).toEqual([{ plannedFilingDate: '2027-03-15' }]);
    });

    test(`@REQ-M6-005 démarches externes : liste de contrôle, certificats, mise à jour motivée (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM6Api(page);
      await page.goto(`/${locale}/submissions/enrollments`);
      await expect(
        page
          .getByTestId('enrollments')
          .getByRole('cell', { name: m.enrollments.kinds.shortages_site, exact: true }),
      ).toBeVisible();
      await expect(page.getByTestId('certificates').getByText('as2_own')).toBeVisible();
      await expectNoAxeViolations(page);
      await page
        .getByRole('button', { name: new RegExp(m.enrollments.update) })
        .first()
        .click();
      await page.getByLabel(m.common.reason).fill('Compte créé');
      await page.getByRole('button', { name: m.common.save }).click();
      await expect(page.getByRole('status').filter({ hasText: m.common.saved })).toBeVisible();
      expect(calls.enrollments[0]?.kind).toBe('fda_esg_account_prod');
    });
  });
}
