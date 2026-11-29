// M3-11 : textes intégraux et droits d'auteur (REQ-M3-013, REQ-M3-016, REQ-M3-023). PDF synthétique.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { approvedStrategy, at, pubmedOnly, synthRecord } from '../test-support/helpers.js';
import { SYNTH_SOURCES, SYNTH_SUBSTANCES, createM3TestBed } from '../test-support/setup.js';
import { RefusingWatermarker } from './watermark.js';
import { CopyService } from './copy.service.js';

const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R >> endobj\n4 0 obj << /Type /Page /Parent 2 0 R >> endobj\n%%EOF\n',
  'latin1',
);

async function bed() {
  const t = await createM3TestBed('2027-01-01T15:00:00Z');
  await pubmedOnly(t);
  const s = await approvedStrategy(t, SYNTH_SUBSTANCES.tapentadol, { effectiveFrom: '2027-01-01' });
  t.pubmed.records = [synthRecord('99000201', '2027-01-03')];
  at(t, '2027-01-08');
  await t.runs.create(t.as('pv_specialist'), {
    strategyId: s.strategy.id,
    sourceId: SYNTH_SOURCES.pubmed,
  });
  const [article] = await t.store.list('articles');
  const file = await t.core.storage.put(t.core.ctx, {
    bytes: PDF,
    mime: 'application/pdf',
    filename: 'synth.pdf',
  });
  return { t, article: article!, fileId: file.fileId as UUID };
}

describe('M3-11 textes intégraux et droits d’auteur', () => {
  it('REQ-M3-023 : texte intégral sans voie d’obtention refusé ; accès libre sans licence refusé', async () => {
    const { t, article, fileId } = await bed();
    const spec = t.as('pv_specialist');
    t.clock.set(new Date('2027-01-09T20:00:00Z'));
    await expect(t.copies.create(spec, article.id, { fileId })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(
      t.copies.create(spec, article.id, { fileId, acquisitionChannel: 'open_access' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    const ok = await t.copies.create(spec, article.id, {
      fileId,
      acquisitionChannel: 'open_access',
      openAccessLicence: 'CC BY 4.0',
      receivedAt: '2027-01-09T14:00:00Z',
    });
    expect(ok.openAccessLicence).toBe('CC BY 4.0');
    const dls = await t.biz.deadlines.listForEntity({
      module: 'm3',
      type: 'm3_article',
      id: article.id,
    });
    expect(dls.find((d) => d.rule === 'M3_LIT_L2_REVIEW')?.day0).toBe('2027-01-09');
  });

  it('REQ-M3-013 : affichage filigrané sur chaque page et audité ; refus sans moteur de filigrane', async () => {
    const { t, article, fileId } = await bed();
    const spec = t.as('pv_specialist', 'lecteur');
    const copy = await t.copies.create(spec, article.id, {
      fileId,
      acquisitionChannel: 'subscription',
      cost: '0',
      currency: 'CAD',
    });
    const v = await t.copies.view(spec, copy.id);
    expect(v.pages).toBe(2);
    const text = Buffer.from(v.bytes).toString('utf8');
    expect(
      text.match(
        /%WATERMARK p\d: Copie à usage interne de pharmacovigilance — Biomed — Utilisateur .{4} — 2027-01-08/g,
      ),
    ).toHaveLength(2);
    const events = await t.core.audit.query(
      t.as('qa'),
      { entity: { module: 'm3', type: 'm3_article_copy', id: copy.id } },
      { limit: 50 },
    );
    expect(
      events.items.some(
        (e) => e.action === 'export' && (e.metadata as { kind?: string })?.kind === 'view',
      ),
    ).toBe(true);
    await expect(t.copies.view(t.as('regulatory_affairs'), copy.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const refusing = new CopyService(t.platform, t.store, new RefusingWatermarker());
    await expect(refusing.view(spec, copy.id)).rejects.toMatchObject({
      i18nKey: 'm3.errors.watermark_unavailable',
    });
  });

  it('REQ-M3-013 : fourniture à Santé Canada journalisée ; REQ-M3-016 : conflit de conservation signalé', async () => {
    const { t, article, fileId } = await bed();
    const head = t.as('pv_head');
    const licence = await t.copies.createLicence(head, {
      provider: 'SYNTH Éditeur',
      scope: 'usage interne',
      allowsRegulatorySharing: true,
      maxRetentionYears: 10,
      validFrom: '2027-01-01',
      contractDocumentId: '019ad3c0-0000-7000-8000-000000000001',
    });
    const { licenceView } = await import('./copies.controller.js');
    expect(licenceView(licence).retentionConflict).toBe(true);
    const copy = await t.copies.create(t.as('pv_specialist'), article.id, {
      fileId,
      acquisitionChannel: 'collective_licence',
      licenceId: licence.id,
    });
    const shared = await t.copies.shareWithHc(t.as('regulatory_affairs'), copy.id, {
      hcRequestRef: 'SYNTH-HC-REQ-1',
    });
    expect(shared).toMatchObject({ sharedWithHcRequestRef: 'SYNTH-HC-REQ-1' });
    expect(shared.sharedWithHcAt).not.toBeNull();
    await expect(
      t.copies.shareWithHc(t.as('pv_specialist'), copy.id, { hcRequestRef: 'x' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
