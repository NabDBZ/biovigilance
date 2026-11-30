// REQ-M8-003 : définitions écrites versionnées, approuvées par signature `approved` de la QA.
import { describe, expect, it } from 'vitest';
import { createM8TestBed, proofFor, type M8TestBed } from '../test-support/setup.js';

const TEXT = {
  code: 'KPI-M8-001',
  title: { fr: 'Cas d’EI reçus (v2)', en: 'ICSRs received (v2)' },
  formula: { fr: 'Nombre de cas initiaux par jour 0.', en: 'Initial cases by day 0.' },
  exclusions: {
    fr: 'Cas annulés et doublons confirmés.',
    en: 'Nullified cases and confirmed duplicates.',
  },
};
const F = { from: '2027-01-01', to: '2027-02-28', asOf: '2027-03-01T05:00:00.000Z' };

async function approveVersion(t: M8TestBed, title: string) {
  const author = t.as('pv_head');
  const qa = t.as('qa');
  await t.definitions.draft(author, { ...TEXT, title: { fr: title, en: title } });
  const rows = await t.store.definitions.list();
  const id = rows.find((r) => r.status === 'draft')!.id;
  await t.definitions.submit(author, id);
  const ch = await t.definitions.challenge(qa, id);
  await t.definitions.approve(qa, id, { esign: proofFor(t, qa, ch.challengeId) });
  return id;
}

describe('REQ-M8-003 cycle de vie d’une définition', () => {
  it('rédaction, soumission, approbation par la QA (≠ auteur), publication de la version approuvée', async () => {
    const t = createM8TestBed();
    const author = t.as('pv_head');
    const qa = t.as('qa');
    const d = await t.definitions.draft(author, TEXT);
    expect(d).toMatchObject({ code: 'KPI-M8-001', version: 2, status: 'draft' });
    await expect(t.definitions.draft(author, TEXT)).rejects.toMatchObject({ code: 'CONFLICT' });
    const id = (await t.store.definitions.list())[0]!.id;
    expect((await t.definitions.submit(author, id)).status).toBe('in_review');
    // L'auteur (pv_head) n'a pas la permission d'approbation.
    await expect(t.definitions.challenge(author, id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const ch = await t.definitions.challenge(qa, id);
    const approved = await t.definitions.approve(qa, id, {
      esign: proofFor(t, qa, ch.challengeId),
    });
    expect(approved).toMatchObject({ status: 'approved', version: 2 });
    expect(approved.approvedAt).toBeDefined();
    // Les séries publient désormais la version approuvée.
    const s = await t.query.series(qa, 'KPI-M8-001', F);
    expect(s.definition).toMatchObject({ version: 2, status: 'approved' });
    const list = await t.query.metrics(qa);
    expect(list.items.find((m) => m.code === 'KPI-M8-001')).toMatchObject({
      version: 2,
      status: 'approved',
      title: TEXT.title,
    });
  });

  it('la même personne ne peut pas rédiger et approuver (double contrôle)', async () => {
    const t = createM8TestBed();
    const qa = t.as('qa');
    await t.definitions.draft(qa, TEXT);
    const id = (await t.store.definitions.list())[0]!.id;
    await t.definitions.submit(qa, id);
    // Le dépôt documentaire refuse déjà à l'auteur de signer sa propre version.
    await expect(t.definitions.challenge(qa, id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('une seule version approuvée par code : la précédente est retirée', async () => {
    const t = createM8TestBed();
    await approveVersion(t, 'T2');
    await approveVersion(t, 'T3');
    const rows = await t.store.definitions.list();
    expect(rows.filter((r) => r.status === 'approved').map((r) => r.version)).toEqual([3]);
    expect(rows.filter((r) => r.status === 'retired').map((r) => r.version)).toEqual([2]);
  });

  it('code inconnu ; rôle sans permission de rédaction', async () => {
    const t = createM8TestBed();
    await expect(
      t.definitions.draft(t.as('pv_head'), { ...TEXT, code: 'KPI-M8-999' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(t.definitions.draft(t.as('executive_reader'), TEXT)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
