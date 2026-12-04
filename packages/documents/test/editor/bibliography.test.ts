// IA-01 lot L5 : annexe 7 (bibliographie Vancouver, ordre de première citation), numérotation des
// appels, rendu DOCX/PDF des appels en texte sans attributs internes.
import type { JSONContent } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import type { UUID } from '@biovigil/contracts';
import {
  aiAssistantAuthor,
  applyAiDraft,
  citationAttrsFor,
  applyBibliography,
  bibliographicSourceFromAiSource,
  BIBLIOGRAPHY_SECTION_ID,
  buildBibliography,
  citationNumbering,
  formatVancouver,
  listCitations,
  type BibliographicSource,
} from '../../src/editor/ai-draft/index.js';
import { resolveAll, validateEditorContent } from '../../src/editor/core/index.js';
import { renderDocx } from '../../src/render/docx/index.js';
import { openDocx } from '../render/docx/helpers.js';
import {
  ARTICLE_A_DOC,
  ARTICLE_B_DOC,
  deterministic,
  output65,
  PASSAGES,
  sectionIndex,
  template,
  textOf,
} from './ai-draft-fixtures.js';

const SOURCES: BibliographicSource[] = [
  {
    id: ARTICLE_A_DOC,
    type: 'pubmed_abstract',
    title: 'Hepatotoxicity of velquorastat in elderly patients: two case reports',
    authors: ['Tremblay AB', 'Gagnon C', 'Roy D', 'Côté E', 'Lavoie F', 'Bouchard G', 'Morin H'],
    journal: 'J Synth Pharmacovigil',
    publishedOn: '2026-03-04',
    volume: '12',
    issue: '2',
    pages: '101-5',
    pmid: '99000001',
    doi: '10.9999/jsp.2026.0101',
  },
  // Métadonnées réduites à ce que stocke le lot L3 (titre, PMID, DOI).
  bibliographicSourceFromAiSource({
    id: ARTICLE_B_DOC,
    type: 'pmc_oa_article',
    title: 'Velquorastat exposure with strong CYP3A4 inhibitors',
    origin: { pmid: '99000002' },
  }),
];

/** Document : section 6.5 (articles A puis B), puis section 6.2 rédigée ensuite (B puis A). */
function drafted(lang: 'fr' | 'en' = 'en'): JSONContent {
  const opts = { language: lang, ...deterministic() };
  const a = applyAiDraft(
    template(lang),
    'asr.6.5',
    output65(),
    PASSAGES,
    aiAssistantAuthor(lang),
    opts,
  );
  const out62 = output65();
  out62.section = 'asr.6.2';
  out62.paragraphs.reverse();
  return applyAiDraft(a.doc, 'asr.6.2', out62, PASSAGES, aiAssistantAuthor(lang), {
    ...opts,
    newId: deterministic('t').newId,
  }).doc;
}

describe('bibliographie de l’annexe 7 (Vancouver)', () => {
  it('REQ-IA-016 numérotation dans l’ordre de première citation ; les appels `[n]` du texte correspondent', () => {
    const doc = drafted();
    // 6.2 précède 6.5 dans le document : B (cité d'abord en 6.2) reçoit 1, A reçoit 2.
    expect([...citationNumbering(doc)]).toEqual([
      [ARTICLE_B_DOC, 1],
      [ARTICLE_A_DOC, 2],
    ]);
    const calls = listCitations(doc).filter((c) => c.attrs.sourceType !== 'monograph');
    expect(calls.map((c) => [c.attrs.sourceDocumentId, c.text, c.attrs.label])).toEqual([
      [ARTICLE_B_DOC, '[1]', '[1]'],
      [ARTICLE_A_DOC, '[2]', '[2]'],
      [null, '[Data]', '[Data]'],
      [ARTICLE_A_DOC, '[2]', '[2]'],
      [null, '[Data]', '[Data]'],
      [ARTICLE_B_DOC, '[1]', '[1]'],
    ]);
  });

  it('format Vancouver ; champs absents signalés et omis proprement ; source inconnue à justifier', () => {
    expect(formatVancouver(SOURCES[0]!)).toEqual({
      text:
        'Tremblay AB, Gagnon C, Roy D, Côté E, Lavoie F, Bouchard G, et al. Hepatotoxicity of ' +
        'velquorastat in elderly patients: two case reports. J Synth Pharmacovigil. ' +
        '2026 Mar 4;12(2):101-5. doi:10.9999/jsp.2026.0101 PMID: 99000001.',
      missing: [],
    });
    expect(formatVancouver(SOURCES[1]!)).toEqual({
      text: 'Velquorastat exposure with strong CYP3A4 inhibitors. PMID: 99000002.',
      missing: ['authors', 'journal', 'published_on'],
    });
    const entries = buildBibliography(drafted(), SOURCES.slice(0, 1), 'fr');
    expect(entries[0]).toMatchObject({
      number: 1,
      sourceDocumentId: ARTICLE_B_DOC,
      text: '[À JUSTIFIER]',
    });
  });

  it('applyBibliography : réécrit le corps de l’annexe 7 seulement, liste numérotée', () => {
    const doc = drafted();
    const { doc: out, entries, applied } = applyBibliography(doc, SOURCES, 'en');
    expect(applied).toBe(true);
    expect(entries.map((e) => [e.number, e.sourceDocumentId])).toEqual([
      [1, ARTICLE_B_DOC],
      [2, ARTICLE_A_DOC],
    ]);
    expect(validateEditorContent(out)).toEqual({ ok: true });
    const i = sectionIndex(out, BIBLIOGRAPHY_SECTION_ID);
    expect(out.content!.slice(0, i + 1)).toEqual(doc.content!.slice(0, i + 1));
    const list = out.content![i + 1]!;
    expect(list.type).toBe('orderedList');
    expect(list.content!.map(textOf)).toEqual([entries[0]!.text, entries[1]!.text]);
    expect(out.content).toHaveLength(i + 2);

    // Aucune citation d'article : « NOT APPLICABLE » / « SANS OBJET ».
    for (const [lang, none] of [
      ['en', 'NOT APPLICABLE'],
      ['fr', 'SANS OBJET'],
    ] as const) {
      const empty = applyBibliography(template(lang), SOURCES, lang).doc;
      expect(textOf(empty.content![sectionIndex(empty, BIBLIOGRAPHY_SECTION_ID) + 1]!)).toBe(none);
    }
    // Sans annexe 7 : rien n'est écrit.
    expect(
      applyBibliography({ type: 'doc', content: [{ type: 'paragraph' }] }, [], 'en').applied,
    ).toBe(false);
  });

  it('REQ-IA-016 rendu DOCX (et donc PDF/A) : appels `(n)` en texte, annexe 7 rendue, aucun attribut interne', async () => {
    const final = applyBibliography(resolveAll(drafted(), 'accept'), SOURCES, 'en').doc;
    const meta = {
      number: 'BIO-ASR-2027-0001',
      version: '1.0',
      // Brouillon : les champs fusionnés non figés sont rendus comme emplacements.
      status: 'draft' as const,
      title: 'Velquorastat ASR',
      language: 'en' as const,
    };
    const opened = await openDocx((await renderDocx({ content: final, meta })).bytes);
    expect(opened.rawText).toContain(
      'Two cases of hepatotoxicity were reported in elderly patients (2).',
    );
    expect(opened.rawText).toContain('Exposure increased with a strong CYP3A4 inhibitor (1).');
    // Monographie et données internes : omises du rapport final, sans espace orphelin.
    expect(opened.rawText).toContain('are a labelled risk.');
    expect(opened.rawText).toContain(
      'Velquorastat exposure with strong CYP3A4 inhibitors. PMID: 99000002.',
    );
    expect(opened.rawText).toContain('Tremblay AB, Gagnon C');
    expect(opened.rawText).not.toMatch(/\[\d\]/);
    const all = Object.values(opened).join('\n');
    for (const p of PASSAGES) {
      if (p.inputType === 'snapshot_aggregate') {
        expect(all).not.toContain(p.snapshotSha256);
        continue;
      }
      expect(all).not.toContain(p.passageId);
      expect(all).not.toContain(p.sourceDocumentId);
      expect(all).not.toContain(p.sha256);
    }
    for (const leak of ['passageId', 'sourceDocumentId', 'sha256', 'data-quote', 'citation']) {
      expect(all).not.toContain(leak);
    }
    // Extraits cités : jamais repris tels quels hors du texte rédigé.
    expect(all).not.toContain('special_population_case_count');

    // Forme `[1]` sur demande.
    const brackets = await openDocx(
      (await renderDocx({ content: final, meta, citationStyle: 'brackets' })).bytes,
    );
    expect(brackets.rawText).toContain('strong CYP3A4 inhibitor [1].');
  });

  it('REQ-IA-016 décision 2026-12-04 : seules les citations d’articles sortent, en `(n)` ; les autres sont omises sans espace ni ponctuation orpheline', async () => {
    const mark = (p: (typeof PASSAGES)[number]) => {
      const a = citationAttrsFor(p, 'quote', 'en');
      return { type: 'text', text: a.label, marks: [{ type: 'citation', attrs: a }] };
    };
    const [article, pmc, monograph, data] = PASSAGES.map(mark);
    const hc = mark({
      label: 'P5',
      inputType: 'hc_public_notice',
      passageId: (PASSAGES[0] as { passageId: UUID }).passageId,
      sourceDocumentId: (PASSAGES[0] as { sourceDocumentId: UUID }).sourceDocumentId,
      sectionPath: ['Advisory'],
      text: 'Notice.',
      sha256: 'a'.repeat(64),
    });
    const t = (text: string) => ({ type: 'text', text });
    const content: JSONContent = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [t('Article A '), article!, t('.')] },
        { type: 'paragraph', content: [t('Labelled risk '), monograph!, hc, data!, t('.')] },
        {
          type: 'paragraph',
          content: [t('Mixed '), monograph!, t(' text '), pmc!, t('; end '), hc],
        },
        { type: 'paragraph', content: [t('Both '), article!, monograph!, t(', then more.')] },
      ],
    };
    const meta = {
      number: 'BIO-ASR-2027-0002',
      version: '1.0',
      status: 'approved' as const,
      title: 'Velquorastat ASR',
      language: 'en' as const,
    };
    const opened = await openDocx((await renderDocx({ content, meta })).bytes);
    const paragraphs = opened.rawText.split('\n').filter(Boolean);
    expect(paragraphs).toEqual([
      'Article A (1).',
      'Labelled risk.',
      'Mixed text (2); end',
      'Both (1), then more.',
    ]);
    expect(opened.rawText).not.toMatch(/PM|HC|Data|\[| {2}| [.,;]/);
  });
});

describe('bibliographie : métadonnées enregistrées de la source (demande L5)', () => {
  it('auteurs NLM, revue, date, volume, numéro et pages repris de `bibliographic`', () => {
    expect(
      bibliographicSourceFromAiSource({
        id: ARTICLE_B_DOC,
        type: 'pubmed_abstract',
        title: 'Synthetic title',
        origin: { pmid: '99000002' },
        bibliographic: {
          authors: ['Fictif AB', 'Exemple C'],
          journal: 'Synth J',
          publishedOn: '2025-03',
          volume: '7',
          issue: '1',
          pages: '1-9',
        },
      }),
    ).toEqual({
      id: ARTICLE_B_DOC,
      type: 'pubmed_abstract',
      title: 'Synthetic title',
      authors: ['Fictif AB', 'Exemple C'],
      journal: 'Synth J',
      publishedOn: '2025-03',
      volume: '7',
      issue: '1',
      pages: '1-9',
      pmid: '99000002',
    });
    expect(
      bibliographicSourceFromAiSource({
        id: ARTICLE_B_DOC,
        type: 'pubmed_abstract',
        title: 'T',
        origin: {},
        bibliographic: null,
      }),
    ).toEqual({ id: ARTICLE_B_DOC, type: 'pubmed_abstract', title: 'T' });
  });
});
