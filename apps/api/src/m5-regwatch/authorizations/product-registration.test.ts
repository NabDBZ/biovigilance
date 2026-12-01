// E2 « Fiche produit » : `GET /products/:id/registration` (teneurs et DIN, autorisations, jalons).
// Données synthétiques. REQ-M5-001 (chaque teneur porte son propre DIN).
import { describe, expect, it } from 'vitest';
import { createM5TestBed } from '../test-support/setup.js';
import { productRegistration } from './product-registration.js';

describe('Fiche d’enregistrement d’un produit', () => {
  it('@REQ-M5-001 une ligne par teneur (DIN à attribuer), autorisations et jalons du produit', async () => {
    const t = createM5TestBed('2027-01-15T15:00:00Z');
    const ra = t.as('regulatory_affairs');
    const { productId, presentationIds } = await t.product({
      name: 'Alpha',
      strengths: ['10 mg', '20 mg'],
    });
    const r = await productRegistration(t.platform, t.store, t.authorizations, ra, productId);
    expect(r.presentations.map((p) => p.presentationId).sort()).toEqual(
      [...presentationIds].sort(),
    );
    expect(r.presentations.every((p) => p.din === null)).toBe(true);
    expect(r.authorizations).toEqual([]);
    await expect(
      productRegistration(
        t.platform,
        t.store,
        t.authorizations,
        ra,
        '019acb00-0000-7000-9000-00000000dead',
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
