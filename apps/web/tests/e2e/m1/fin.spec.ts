import { messages } from '@biovigil/i18n';
import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from '../helpers/documents';
import { LITERATURE_INTAKES, mockFin } from './fin-fixtures';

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
}
