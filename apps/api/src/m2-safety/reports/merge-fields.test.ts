// Gabarits et champs fusionnés (M2-07) : chargement des 10 gabarits, remplissage FR et EN,
// mentions d'absence à justifier, rendu DOCX et PDF/A (LibreOffice) de 2 rapports fictifs,
// création du document du rapport dans le dépôt documentaire. Données synthétiques.
import { execFileSync } from 'node:child_process';
import type { UUID } from '@biovigil/contracts';
import { LibreOfficePdfRenderer } from '@biovigil/documents/render/pdf';
import { describe, expect, it } from 'vitest';
import { lockedReport, twelveCases } from '../test-support/fixtures.js';
import { createM2TestBed } from '../test-support/setup.js';
import { renderReportDocx } from './document.service.js';
import {
  fillTemplate,
  hasPendingJustification,
  loadTemplate,
  M2_REPORT_TEMPLATES,
  type TiptapNode,
} from './merge-fields.js';

const hasSoffice = (() => {
  try {
    execFileSync('soffice', ['--version'], { stdio: 'ignore', timeout: 30_000 });
    return true;
  } catch {
    return false;
  }
})();

const UNAVAILABLE = {
  exposureDatasetIds: [],
  exposureUnavailableJustification: 'SYNTH : ventes non reçues (QO-65)',
};

const texts = (n: TiptapNode): string => (n.text ?? '') + (n.content ?? []).map(texts).join(' ');

async function compiledReport() {
  const t = createM2TestBed();
  const r = await lockedReport(t);
  twelveCases(t);
  await t.compilation.compile(t.as('pv_specialist'), r.id as UUID, UNAVAILABLE);
  return { t, r: (await t.store.get('report', r.id))! };
}

describe('M2-07 gabarits RSA, RSSP et note au réviseur', () => {
  it('REQ-M2-008 : charge les 5 gabarits en FR et en EN, marqués « à remplacer par le formulaire officiel »', () => {
    for (const code of M2_REPORT_TEMPLATES) {
      for (const lang of ['fr', 'en'] as const) {
        const t = loadTemplate(code, lang);
        expect(t.code).toBe(code);
        expect(t.language).toBe(lang);
        expect(texts(t.content)).toMatch(
          lang === 'fr' ? /À remplacer par le formulaire/ : /To be replaced/,
        );
      }
    }
  });

  it('REQ-M2-007 : sections PBRER 1 à 20, annexe canadienne, absences à justifier', async () => {
    const { t, r } = await compiledReport();
    const { content, unresolved } = await t.documents.build(r, 'TPL-M2-ASR-CA', 'fr');
    const all = texts(content);
    expect(all).toContain('15. Vue d’ensemble des signaux');
    expect(all).toContain('Annexe régionale canadienne');
    expect(all).toContain(r.number);
    expect(all).toContain('non disponible — SYNTH : ventes non reçues (QO-65)');
    expect(unresolved).toContain('section.s02');
    expect(hasPendingJustification(content)).toBe(true);
    // Tabulations : un tableau généré depuis l'instantané.
    expect(JSON.stringify(content)).toContain('"type":"table"');
  });

  it('rend 2 rapports fictifs en DOCX et en PDF/A (FR, EN)', async () => {
    const { t, r } = await compiledReport();
    for (const lang of ['fr', 'en'] as const) {
      const { content } = await t.documents.build(r, 'TPL-M2-ASR-CA', lang);
      const docx = await renderReportDocx(content, {
        number: r.number,
        title: r.number,
        language: lang,
      });
      expect(Buffer.from(docx.bytes.slice(0, 2)).toString()).toBe('PK');
      expect(docx.language).toBe(lang);
      if (hasSoffice) {
        const pdf = await new LibreOfficePdfRenderer({ timeoutMs: 120_000 }).convertDocxToPdfA({
          docx: docx.bytes,
          fileName: `${r.number}_${lang}.docx`,
        });
        expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe('%PDF-');
      }
    }
  }, 300_000);

  it('crée le document du rapport (dépôt documentaire, plan authored/reviewed/approved)', async () => {
    const { t, r } = await compiledReport();
    const { documentId } = await t.documents.create(t.as('pv_specialist'), r.id as UUID, {
      templateCode: 'TPL-M2-ASR-CA',
      language: 'en',
    });
    const after = await t.store.get('report', r.id);
    expect(after?.status).toBe('drafting');
    expect(after?.documentId).toBe(documentId);
    expect(after?.language).toBe('en');
    const doc = await t.biz.documents.get(t.as('pv_head'), documentId);
    expect(doc.currentVersion.steps.map((s) => s.meaning)).toEqual([
      'authored',
      'reviewed',
      'approved',
    ]);
    const again = await t.documents
      .create(t.as('pv_specialist'), r.id as UUID, {
        templateCode: 'TPL-M2-ASR-CA',
        language: 'fr',
      })
      .catch((e: unknown) => e);
    expect(again).toBeInstanceOf(Error);
  });

  it('remplit la note au réviseur et le RSSP sans champ inconnu', () => {
    const ntr = fillTemplate(loadTemplate('TPL-M2-ASR-NTR', 'en'), {
      'report.number': 'BIO-ASR-2027-0001',
    });
    expect(texts(ntr.content)).toContain('BIO-ASR-2027-0001');
    expect(ntr.unresolved).toContain('report.signed_at');
    const irsr = fillTemplate(loadTemplate('TPL-M2-IRSR-CA', 'fr'), {});
    expect(texts(irsr.content)).toContain('Stratégie de recherche');
  });
});
