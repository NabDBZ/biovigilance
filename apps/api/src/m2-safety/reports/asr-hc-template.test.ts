// IA-01 lot L1 : gabarit `TPL-M2-ASR-HC` (RSA au format Santé Canada de Biomed) pour le format
// `hc_asr` : gabarits permis, remplissage FR et EN, identifiants de section conservés, replis des
// signatures (jamais rédigées), création du document du rapport. Données synthétiques.
import type { UUID } from '@biovigil/contracts';
import { ASR_HC_SECTION_IDS } from '@biovigil/contracts/ai';
import { describe, expect, it } from 'vitest';
import { lockedReport, twelveCases } from '../test-support/fixtures.js';
import { createM2TestBed } from '../test-support/setup.js';
import { allowedTemplates } from './document.service.js';
import { JUSTIFY_MARKER, type TiptapNode } from './merge-fields.js';

const texts = (n: TiptapNode): string => (n.text ?? '') + (n.content ?? []).map(texts).join(' ');
const sectionIds = (n: TiptapNode, out: string[] = []): string[] => {
  if (typeof n.attrs?.['sectionId'] === 'string') out.push(n.attrs['sectionId']);
  for (const c of n.content ?? []) sectionIds(c, out);
  return out;
};

async function compiledHcReport() {
  const t = createM2TestBed();
  const locked = await lockedReport(t);
  twelveCases(t);
  await t.compilation.compile(t.as('pv_specialist'), locked.id as UUID, {
    exposureDatasetIds: [],
    exposureUnavailableJustification: 'SYNTH : ventes non reçues (QO-65)',
  });
  const r = (await t.store.get('report', locked.id))!;
  await t.core.transactions.run(t.system(), (tctx) =>
    t.store.update(tctx, 'report', { ...r, format: 'hc_asr' }),
  );
  return { t, r: (await t.store.get('report', locked.id))! };
}

describe('IA-01 L1 : gabarit TPL-M2-ASR-HC (format hc_asr)', () => {
  it('gabarits permis : `hc_asr` → TPL-M2-ASR-HC seulement ; PBRER inchangé', () => {
    expect(allowedTemplates({ type: 'asr', format: 'hc_asr' })).toEqual(['TPL-M2-ASR-HC']);
    expect(allowedTemplates({ type: 'asr', format: 'pbrer' })).toEqual(['TPL-M2-ASR-CA']);
    expect(allowedTemplates({ type: 'irsr', format: 'hc_asr' })).toEqual(['TPL-M2-IRSR-CA']);
  });

  it('REQ-M2-007 : sections 1 à 9 et annexes, identifiants stables, narratifs à justifier, signatures en attente', async () => {
    const { t, r } = await compiledHcReport();
    for (const lang of ['fr', 'en'] as const) {
      const { content, unresolved } = await t.documents.build(r, 'TPL-M2-ASR-HC', lang);
      expect(sectionIds(content)).toEqual([...ASR_HC_SECTION_IDS]);
      const all = texts(content);
      expect(all).toContain(r.number);
      expect(all).toContain(
        lang === 'fr' ? '6.5 Populations particulières' : '6.5 Special Populations',
      );
      // Narratif de l'IA ou de l'auteur : mention d'absence à justifier tant qu'il est vide.
      expect(unresolved).toContain('narrative.asr.6.5');
      expect(all).toContain(JUSTIFY_MARKER[lang]);
      // Revue du rapport : repli « signature en attente », jamais une justification.
      const review = content.content?.findIndex((n) => n.attrs?.['sectionId'] === 'asr.review');
      const prepared = texts(content.content![review! + 1]!);
      expect(prepared).toContain(
        lang === 'fr' ? 'signature électronique en attente' : 'pending electronic signature',
      );
      expect(prepared).not.toContain(JUSTIFY_MARKER[lang]);
      // Annexe 4 : line listing de l'instantané (sans PII), en tableau.
      expect(JSON.stringify(content)).toContain('"type":"table"');
    }
  });

  it('crée le document d’un RSA `hc_asr` ; le gabarit PBRER y est refusé', async () => {
    const { t, r } = await compiledHcReport();
    const refused = await t.documents
      .create(t.as('pv_specialist'), r.id as UUID, {
        templateCode: 'TPL-M2-ASR-CA',
        language: 'en',
      })
      .catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(Error);
    const { documentId } = await t.documents.create(t.as('pv_specialist'), r.id as UUID, {
      templateCode: 'TPL-M2-ASR-HC',
      language: 'en',
    });
    const after = await t.store.get('report', r.id);
    expect(after?.status).toBe('drafting');
    expect(after?.documentId).toBe(documentId);
  });
});
