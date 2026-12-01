import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Audit WCAG 2.1 AA (lot M0-56) des écrans du socle, en français et en anglais : 0 violation
// sérieuse ou critique. Exécuté avec l'API simulée (`playwright.config.ts`).
const PAGES = [
  '',
  '/tasks',
  '/deadlines',
  '/documents',
  '/search',
  '/audit',
  '/inspection',
  '/imports',
  '/privacy',
  '/session-expired',
  '/admin/users',
  '/admin/retention',
] as const;

async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}) : ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

for (const locale of ['fr', 'en'] as const) {
  for (const path of PAGES) {
    test(`a11y ${locale}${path || '/'} : aucune violation sérieuse`, async ({ page }) => {
      await page.goto(`/${locale}${path}`);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      expect(await seriousViolations(page)).toEqual([]);
    });
  }
}
