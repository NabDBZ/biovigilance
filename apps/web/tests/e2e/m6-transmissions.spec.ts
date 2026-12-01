import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';
import {
  T_CESG,
  T_FAILED,
  T_MANUAL,
  mockM6TransmissionApi,
} from './helpers/m6-transmission-fixtures';

// Lot M6-25 : journal, détail (chronologie des accusés), file, pannes et repli, rapprochement.
// API de M6 interceptée ; axe-core sans violation en FR et en EN.
for (const [locale, m] of [
  ['fr', messages.fr.m6],
  ['en', messages.en.m6],
] as const) {
  test.describe(`M6 transmissions (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await actAs(page.context(), 'author');
    });

    test(`@REQ-M6-036 journal : état, échéance, responsable, prochaine action, filtres, export (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM6TransmissionApi(page);
      await page.goto(`/${locale}/submissions/transmissions`);
      const rows = page.getByTestId('transmission-row');
      await expect(rows).toHaveCount(3);
      await expect(rows.nth(1)).toContainText(m.statuses.manual_pending);
      await expect(rows.nth(1)).toContainText(m.board.owners.qp_rsd);
      await expect(rows.nth(1)).toContainText(m.board.actions.record_proof);
      await expectNoAxeViolations(page);
      await page.getByLabel(m.transmissions.authority).selectOption('HC_OCS');
      await expect.poll(() => calls.list.some((q) => q.get('authority') === 'HC_OCS')).toBe(true);
      await expect(page.getByRole('link', { name: m.transmissions.exportCsv })).toHaveAttribute(
        'href',
        /format=csv/,
      );
      await expect(page.getByRole('link', { name: m.transmissions.exportPdf })).toHaveAttribute(
        'href',
        /format=pdf/,
      );
    });

    test(`@REQ-M6-008 détail : chronologie des accusés lisible, pas de renvoi (${locale})`, async ({
      page,
    }) => {
      await mockM6TransmissionApi(page);
      await page.goto(`/${locale}/submissions/transmissions/${T_CESG}`);
      const steps = page.getByTestId('timeline').getByRole('listitem');
      await expect(steps).toHaveCount(5);
      await expect(steps.nth(0)).toContainText(m.transmissions.steps.queued);
      await expect(steps.nth(2)).toContainText(m.transmissions.stepDone);
      await expect(steps.nth(3)).toContainText('CORE-SYNTH-1');
      await expect(steps.nth(4)).toContainText(m.transmissions.stepPending);
      await expect(page.getByText(m.transmissions.noResend)).toBeVisible();
      await expect(page.getByTestId('strip')).toContainText(m.board.actions.wait_hc_ack);
      // Aucun repli après le MDN.
      await expect(page.getByRole('button', { name: m.transmissions.fallback })).toHaveCount(0);
      await expectNoAxeViolations(page);
    });

    test(`@REQ-M6-029 détail manuel : assistance, preuve et numéro de confirmation (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM6TransmissionApi(page);
      await page.goto(`/${locale}/submissions/transmissions/${T_MANUAL}`);
      await expect(page.getByTestId('assistance')).toContainText(
        m.assist.login_official_representative,
      );
      await expect(page.getByTestId('assistance')).toContainText(m.transmissions.recipientsNone);
      await expectNoAxeViolations(page);
      await page.getByLabel(m.transmissions.proofFile).setInputFiles({
        name: 'confirmation.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.7 SYNTH'),
      });
      await page.getByLabel(m.transmissions.confirmationInput).fill('CSPS-2027-000123');
      await page.getByRole('button', { name: m.transmissions.record }).click();
      await expect(
        page.getByRole('status').filter({ hasText: m.transmissions.recorded }),
      ).toBeVisible();
      expect(calls.uploads).toBe(1);
      expect(calls.manual).toMatchObject([
        {
          proofs: [
            {
              kind: 'portal_confirmation_pdf',
              confirmationNumber: 'CSPS-2027-000123',
              file: { sha256: 'c'.repeat(64) },
            },
          ],
        },
      ]);
    });

    test(`@REQ-M6-011 repli et annulation motivés (${locale})`, async ({ page }) => {
      const calls = await mockM6TransmissionApi(page);
      await page.goto(`/${locale}/submissions/transmissions/${T_FAILED}`);
      await expect(page.getByTestId('strip')).toContainText(m.board.actions.start_fallback);
      await expect(page.getByRole('button', { name: m.transmissions.fallback })).toBeDisabled();
      await page.getByLabel(m.common.reason).fill('Panne du courriel');
      await page.getByLabel(m.transmissions.fallbackChannel).selectOption('fax');
      await page.getByRole('button', { name: m.transmissions.fallback }).click();
      await expect(
        page.getByRole('status').filter({ hasText: m.transmissions.fallbackStarted }),
      ).toBeVisible();
      expect(calls.fallback).toEqual([{ channel: 'fax', reason: 'Panne du courriel' }]);
      await page.getByLabel(m.common.reason).fill('Annulation motivée');
      await page.getByRole('button', { name: m.transmissions.cancel }).click();
      await expect.poll(() => calls.cancel).toEqual([{ reason: 'Annulation motivée' }]);
    });

    test(`@REQ-M6-010 file d’attente (${locale})`, async ({ page }) => {
      await mockM6TransmissionApi(page);
      await page.goto(`/${locale}/submissions/queue`);
      await expect(page.getByTestId('transmission-row')).toHaveCount(1);
      await expect(page.getByText(m.queue.lockNote)).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test(`@REQ-M6-011 pannes : déclarer, échéances menacées, clore (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM6TransmissionApi(page);
      await page.goto(`/${locale}/submissions/outages`);
      const table = page.getByTestId('outages');
      await expect(table).toContainText(
        locale === 'fr' ? '1 échéance menacée' : '1 threatened deadline',
      );
      await expectNoAxeViolations(page);
      await page.getByLabel(m.outages.description).fill('Courriel indisponible');
      await page.getByRole('button', { name: m.outages.declare }).click();
      await expect(page.getByRole('status').filter({ hasText: m.outages.declared })).toBeVisible();
      expect(calls.declare).toEqual([{ channel: 'email', description: 'Courriel indisponible' }]);
      await table.getByRole('button', { name: new RegExp(m.outages.close) }).click();
      await page.getByLabel(m.outages.closeReason).fill('Rétablie');
      await page.getByRole('button', { name: m.outages.close, exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: m.outages.closed })).toBeVisible();
      expect(calls.close).toEqual([{ reason: 'Rétablie' }]);
    });

    test(`@REQ-M6-008 rapprochement : anomalies et revue signée (${locale})`, async ({ page }) => {
      const calls = await mockM6TransmissionApi(page);
      await page.goto(`/${locale}/submissions/reconciliation`);
      const table = page.getByTestId('reconciliations');
      await expect(table).toContainText(m.reconciliation.codes.missing_delivery_proof);
      await expect(table).toContainText(m.reconciliation.codes.unmatched_acknowledgement);
      await expectNoAxeViolations(page);
      await page.route('http://127.0.0.1:1/idp', (r) => r.fulfill({ status: 200, body: 'idp' }));
      await table.getByRole('button', { name: new RegExp(m.reconciliation.review) }).click();
      await expect.poll(() => calls.reviewChallenge).toBe(1);
    });
  });
}
