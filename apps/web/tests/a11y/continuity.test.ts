/**
 * M0-56 — mode dégradé documenté (REQ-M0-049) : quand l'IdP est indisponible, la page de
 * reconnexion affiche la procédure de continuité et le lien vers le formulaire papier.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { messages } from '@biovigil/i18n';

const page = readFileSync(
  fileURLToPath(new URL('../../app/[locale]/(core)/session-expired/page.tsx', import.meta.url)),
  'utf8',
);

describe('M0-56 — continuité', () => {
  it('@REQ-M0-049 la page affiche la procédure de continuité et le lien vers le formulaire papier (FR et EN)', () => {
    expect(page).toContain("t('continuityTitle')");
    expect(page).toContain("t('continuityBody')");
    expect(page).toContain('/api/v1/m7/continuity/offline-kit');
    for (const locale of ['fr', 'en'] as const) {
      const e = messages[locale].core.session.expired;
      expect(e.continuityTitle.length).toBeGreaterThan(10);
      expect(e.continuityBody).toMatch(locale === 'fr' ? /formulaire papier/ : /paper form/);
      expect(e.continuityKit.length).toBeGreaterThan(10);
    }
  });
});
