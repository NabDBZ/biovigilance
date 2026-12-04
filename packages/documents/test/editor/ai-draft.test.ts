// IA-01 lot L5 : injection du brouillon de l'assistant IA en suggestions (position, auteur,
// idempotence, contenu humain et champs fusionnés préservés, « aucun cas », blocage de la revue).
import type { JSONContent } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import {
  AI_ASSISTANT_AUTHOR_ID,
  AiDraftInjectionError,
  aiAssistantAuthor,
  applyAiDraft,
  listCitations,
} from '../../src/editor/ai-draft/index.js';
import {
  listSuggestions,
  resolveAll,
  resolveSuggestion,
  validateEditorContent,
} from '../../src/editor/core/index.js';
import { countSuggestions, parseTiptapContent } from '../../src/repository/content.js';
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

const author = aiAssistantAuthor('en');
const apply = (doc: JSONContent, prefix = 's', out = output65()) =>
  applyAiDraft(doc, 'asr.6.5', out, PASSAGES, author, { language: 'en', ...deterministic(prefix) });

/** Blocs qui ne portent aucun texte de l'assistant IA. */
const nonAiBlocks = (doc: JSONContent) =>
  (doc.content ?? []).filter(
    (b) =>
      !JSON.stringify(b).includes(AI_ASSISTANT_AUTHOR_ID) &&
      !JSON.stringify(b).includes('"citation"'),
  );

describe('applyAiDraft (IA-01 §5.3 point 5)', () => {
  it('REQ-IA-008 : insère chaque phrase en suggestion « AI Assistant » sous la section ciblée', () => {
    const doc = template('en');
    const { doc: out, insertedSuggestionIds, removedSuggestionIds, citationCount } = apply(doc);
    expect(validateEditorContent(out)).toEqual({ ok: true });
    expect(insertedSuggestionIds).toEqual(['s-1', 's-2', 's-3']);
    expect(removedSuggestionIds).toEqual([]);
    expect(citationCount).toBe(4);

    // Position : juste après l'emplacement narratif `narrative.asr.6.5`, avant la section 6.6.
    const i = sectionIndex(out, 'asr.6.5');
    expect(JSON.stringify(out.content![i + 1])).toContain('narrative.asr.6.5');
    const [p1, p2] = [out.content![i + 2]!, out.content![i + 3]!];
    expect(out.content![i + 4]!.attrs?.['sectionId']).toBe('asr.6.6');
    expect(textOf(p1)).toBe(
      'Two cases of hepatotoxicity were reported in elderly patients [1]. ' +
        'Hepatic transaminase elevations are a labelled risk [PM §Hepatotoxicity][Data].',
    );
    expect(textOf(p2)).toBe('Exposure increased with a strong CYP3A4 inhibitor [2].');

    // Auteur système, horodatage UTC, une suggestion par phrase.
    const suggestions = listSuggestions(out);
    expect(suggestions.map((s) => [s.id, s.kind, s.author, s.authorName, s.at])).toEqual([
      ['s-1', 'insertion', AI_ASSISTANT_AUTHOR_ID, 'AI Assistant', '2027-02-01T14:00:00.000Z'],
      ['s-2', 'insertion', AI_ASSISTANT_AUTHOR_ID, 'AI Assistant', '2027-02-01T14:00:00.000Z'],
      ['s-3', 'insertion', AI_ASSISTANT_AUTHOR_ID, 'AI Assistant', '2027-02-01T14:00:00.000Z'],
    ]);
    expect(aiAssistantAuthor('fr').name).toBe('Assistant IA');

    // Marques `citation` : passage, source, type, extrait, empreinte, libellé.
    const cites = listCitations(out);
    expect(cites.map((c) => [c.text, c.attrs.sourceType, c.attrs.sourceDocumentId])).toEqual([
      ['[1]', 'pubmed_abstract', ARTICLE_A_DOC],
      [
        '[PM §Hepatotoxicity]',
        'monograph',
        (PASSAGES[2] as { sourceDocumentId: string }).sourceDocumentId,
      ],
      ['[Data]', 'snapshot_aggregate', null],
      ['[2]', 'pmc_oa_article', ARTICLE_B_DOC],
    ]);
    expect(cites[0]!.attrs).toMatchObject({
      passageId: (PASSAGES[0] as { passageId: string }).passageId,
      quote: 'Two cases of hepatotoxicity were reported',
      sha256: (PASSAGES[0] as { sha256: string }).sha256,
      label: '[1]',
    });
    // Chaque appel fait partie de la suggestion de sa phrase.
    const call = JSON.stringify(out.content![i + 2]);
    expect(call).toMatch(/"insertion".*"citation"/);
  });

  it('ne modifie ni le contenu humain ni les champs fusionnés (structure ailleurs identique)', () => {
    const doc = template('en');
    const before = JSON.stringify(doc);
    const { doc: out } = apply(doc);
    expect(JSON.stringify(doc)).toBe(before); // fonction pure
    expect(nonAiBlocks(out)).toEqual(doc.content);
  });

  it('REQ-IA-018 idempotence : régénérer retire les suggestions IA non résolues puis réinsère ; le texte accepté reste', () => {
    const once = apply(template('en')).doc;
    const twice = apply(once).doc;
    expect(twice).toEqual(once);

    // Le relecteur accepte la première phrase, refuse la troisième, ajoute son propre texte.
    let reviewed = resolveSuggestion(once, 's-1', 'accept');
    reviewed = resolveSuggestion(reviewed, 's-3', 'reject');
    const i = sectionIndex(reviewed, 'asr.6.5');
    const human: JSONContent = {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Reviewer note on special populations.' }],
    };
    reviewed = {
      ...reviewed,
      content: [...reviewed.content!.slice(0, i + 4), human, ...reviewed.content!.slice(i + 4)],
    };

    const regen = apply(reviewed, 'r');
    expect(regen.removedSuggestionIds).toEqual(['s-2']);
    expect(regen.insertedSuggestionIds).toEqual(['r-1', 'r-2', 'r-3']);
    const texts = regen.doc.content!.slice(i + 1, i + 7).map(textOf);
    // Accepté (texte ordinaire, citation conservée), nouvelles suggestions, paragraphe vidé par le
    // refus (laissé tel quel), texte humain.
    expect(texts[1]).toBe('Two cases of hepatotoxicity were reported in elderly patients [1].');
    expect(texts[2]).toContain(
      'Two cases of hepatotoxicity were reported in elderly patients [1].',
    );
    expect(texts[3]).toBe('Exposure increased with a strong CYP3A4 inhibitor [2].');
    expect(texts[4]).toBe('');
    expect(texts[5]).toBe('Reviewer note on special populations.');
    expect(listSuggestions(regen.doc).map((s) => s.id)).toEqual(['r-1', 'r-2', 'r-3']);
    expect(regen.doc.content).toContainEqual(human);
  });

  it('`nothingToReport` : phrase gabarit « aucun cas » en suggestion (FR et EN)', () => {
    const none = { section: 'asr.6.5' as const, nothingToReport: true, paragraphs: [], gaps: [] };
    for (const lang of ['fr', 'en'] as const) {
      const { doc } = applyAiDraft(template(lang), 'asr.6.5', none, [], aiAssistantAuthor(lang), {
        language: lang,
        ...deterministic(),
      });
      const i = sectionIndex(doc, 'asr.6.5');
      expect(textOf(doc.content![i + 2]!)).toBe(
        lang === 'fr'
          ? 'Aucun cas n’a été relevé pendant la période visée par le rapport.'
          : 'No cases were identified during the reporting period.',
      );
      expect(listSuggestions(doc)).toHaveLength(1);
      expect(listCitations(doc)).toHaveLength(0);
    }
  });

  it('phrase sans citation : marquée « à justifier » ; refus si passage inconnu, section absente ou différente', () => {
    const out = output65();
    out.paragraphs = [{ sentences: [{ text: 'Unsupported claim.', citations: [] }] }];
    const { doc } = apply(template('en'), 's', out);
    expect(textOf(doc.content![sectionIndex(doc, 'asr.6.5') + 2]!)).toBe(
      'Unsupported claim [TO BE JUSTIFIED].',
    );

    const bad = output65();
    bad.paragraphs[0]!.sentences[0]!.citations = [{ passage: 'P9', quote: 'x' }];
    expect(() => apply(template('en'), 's', bad)).toThrow(AiDraftInjectionError);
    expect(() =>
      applyAiDraft(template('en'), 'asr.6.6', output65(), PASSAGES, author),
    ).toThrowError(expect.objectContaining({ code: 'section_mismatch' }) as Error);
    expect(() =>
      applyAiDraft({ type: 'doc', content: [] }, 'asr.6.5', output65(), PASSAGES, author),
    ).toThrowError(expect.objectContaining({ code: 'section_not_found' }) as Error);
  });

  it('section sans emplacement narratif (document rempli) : insertion en fin de section', () => {
    // Document rempli par M2 : l'emplacement est devenu du texte, la section 6.5 se termine avant 6.6.
    const doc = template('en');
    const i = sectionIndex(doc, 'asr.6.5');
    doc.content![i + 1] = {
      type: 'paragraph',
      content: [{ type: 'text', text: 'No data for the period; rationale: [TO BE JUSTIFIED]' }],
    };
    const { doc: out } = apply(doc);
    expect(textOf(out.content![i + 1]!)).toContain('No data for the period');
    expect(textOf(out.content![i + 2]!)).toContain('Two cases of hepatotoxicity');
    expect(out.content![i + 4]!.attrs?.['sectionId']).toBe('asr.6.6');
  });

  it('REQ-IA-008 REQ-M0-025 : une suggestion IA non résolue bloque la mise en revue (règle existante)', () => {
    const { doc } = apply(template('en'));
    // `submitForReview` refuse le gel tant que `countSuggestions` du contenu validé est > 0.
    const parsed = parseTiptapContent(doc);
    // (une marque par nœud texte : la phrase et chacun de ses appels)
    expect(countSuggestions(parsed)).toBeGreaterThanOrEqual(listSuggestions(doc).length);
    // Une fois tout traité, la revue est possible ; les citations du texte accepté restent.
    const accepted = parseTiptapContent(resolveAll(doc, 'accept'));
    expect(countSuggestions(accepted)).toBe(0);
    expect(listCitations(accepted)).toHaveLength(4);
    const rejected = parseTiptapContent(resolveAll(doc, 'reject'));
    expect(countSuggestions(rejected)).toBe(0);
    expect(listCitations(rejected)).toHaveLength(0);
  });
});
