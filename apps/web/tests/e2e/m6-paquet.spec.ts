import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { actAs, expectNoAxeViolations } from './helpers/documents';
import { uuid } from './helpers/m6-fixtures';
import { PACKAGE, mockM6PackageApi } from './helpers/m6-package-fixtures';

// Lot M6-24 : assembleur, rapport de validation, signature (réauthentification) et envoi.
// API de M6 interceptée ; axe-core sans violation en FR et en EN.
for (const [locale, m] of [
  ['fr', messages.fr.m6],
  ['en', messages.en.m6],
] as const) {
  test.describe(`M6 paquet (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await actAs(page.context(), 'author');
    });

    test(`@REQ-M6-013 @REQ-M6-017 assembler, valider, accepter un avertissement (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM6PackageApi(page, 'draft');
      await page.goto(`/${locale}/submissions/packages/${PACKAGE}`);
      await expect(page.getByRole('heading', { level: 1, name: m.packages.title })).toBeVisible();
      await expect(page.getByTestId('strip')).toContainText(m.board.actions.assemble);
      await expect(page.getByTestId('strip')).toContainText(m.board.owners.regulatory_affairs);
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: m.packages.assemble }).click();
      await expect(page.getByTestId('files')).toContainText('p123456/m1/lettre.pdf');
      await expect(page.getByTestId('files')).toContainText('21/200');
      expect(calls.assemble).toEqual([{ format: 'non_ectd' }]);
      await page.getByRole('button', { name: m.packages.validate }).click();
      await expect(page.getByTestId('findings')).toContainText('PDF-BOOKMARKS');
      await expect(page.getByTestId('findings')).toContainText(m.findings.pdf_bookmarks);
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: new RegExp(m.packages.accept) }).click();
      await page.getByLabel(m.packages.acceptReason).fill('Document court');
      await page.getByRole('button', { name: m.packages.acceptConfirm, exact: true }).click();
      await expect(page.getByTestId('findings')).toContainText('Document court');
      expect(calls.accept).toEqual([{ reason: 'Document court' }]);
    });

    test(`@REQ-M6-021 signature : défi puis réauthentification (${locale})`, async ({ page }) => {
      const calls = await mockM6PackageApi(page, 'validated');
      await page.goto(`/${locale}/submissions/packages/${PACKAGE}`);
      await expectNoAxeViolations(page);
      await page.route('http://127.0.0.1:1/idp', (r) => r.fulfill({ status: 200, body: 'idp' }));
      await page.getByRole('button', { name: m.packages.sign }).click();
      await expect.poll(() => calls.challenge).toBe(1);
    });

    test(`@REQ-M6-021 retour de l’IdP : jeton frais puis signature du paquet (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM6PackageApi(page, 'validated');
      const challenge = uuid(0x6080);
      await page.addInitScript(
        ([key, value]) => sessionStorage.setItem(key as string, value as string),
        [`biovigil.m6.sign.${challenge}`, JSON.stringify({ kind: 'package', packageId: PACKAGE })],
      );
      await page.goto(`/${locale}/submissions/sign/callback?state=${challenge}&code=abc`);
      await expect(
        page.getByRole('status').filter({ hasText: m.packages.signCallbackDone }),
      ).toBeVisible();
      await expectNoAxeViolations(page);
      expect(calls.reauth).toEqual([{ state: challenge, code: 'abc' }]);
      expect(calls.sign).toEqual([{ esign: { challengeId: challenge, idToken: 'aaa.bbb.ccc' } }]);
    });

    test(`@REQ-M6-010 paquet signé : verrouillé, mise en file, téléchargement (${locale})`, async ({
      page,
    }) => {
      const calls = await mockM6PackageApi(page, 'signed');
      await page.goto(`/${locale}/submissions/packages/${PACKAGE}`);
      await expect(page.getByRole('status').filter({ hasText: m.packages.signed })).toBeVisible();
      await expect(page.getByRole('button', { name: m.packages.assemble })).toHaveCount(0);
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: m.packages.transmit }).click();
      await expect(page.getByText('enrollment_in_production')).toBeVisible();
      expect(calls.transmit).toEqual([{ channel: 'CESG_USP', environment: 'production' }]);
      await expect(
        page.getByRole('link', { name: new RegExp(m.packages.download) }).first(),
      ).toBeVisible();
    });
  });
}
