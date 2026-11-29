import { describe, expect, it } from 'vitest';
import type { UUID } from '@biovigil/contracts';
import {
  addYears,
  blankDocument,
  canonicalJson,
  countSuggestions,
  decodeAssigneeRole,
  easternYear,
  encodeAssigneeRole,
  expandPlan,
  parsePolicySteps,
  parseTiptapContent,
  plainText,
  planProblems,
  renditionFormatOfMime,
} from '../../src/repository/index.js';

describe('rendition « original » d’un fichier téléversé (décision 2026-11-29b)', () => {
  it('format d’après le type MIME', () => {
    expect(renditionFormatOfMime('application/xml')).toBe('xml');
    expect(renditionFormatOfMime('text/xml; charset=utf-8')).toBe('xml');
    expect(renditionFormatOfMime('application/hl7-v3+xml')).toBe('xml');
    expect(renditionFormatOfMime('application/pdf')).toBe('pdf');
    expect(renditionFormatOfMime('image/png')).toBeUndefined();
  });
});

const AUTHOR = '019acb00-0000-7000-8000-00000000a001' as UUID;

describe('plans de signatures (REQ-M0-033)', () => {
  it('développe une politique : ordre par signification, minSigners, auteur pour « authored »', () => {
    const plan = expandPlan(
      {
        policy: parsePolicySteps([
          { order: 3, meaning: 'approved', role: 'pv_head', designation: 'pv_head' },
          { order: 2, meaning: 'reviewed', role: 'qa', minSigners: 2 },
          { order: 1, meaning: 'authored' },
        ]),
      },
      AUTHOR,
    );
    expect(plan).toEqual([
      { order: 1, meaning: 'authored', assigneeUserId: AUTHOR },
      { order: 2, meaning: 'reviewed', assigneeRole: 'qa' },
      { order: 3, meaning: 'reviewed', assigneeRole: 'qa' },
      { order: 4, meaning: 'approved', assigneeRole: 'pv_head+@pv_head' },
    ]);
    expect(planProblems(plan)).toEqual([]);
    expect(decodeAssigneeRole('pv_head+@pv_head')).toEqual({
      role: 'pv_head',
      designation: 'pv_head',
    });
    expect(decodeAssigneeRole('@qhp')).toEqual({ designation: 'qhp' });
    expect(encodeAssigneeRole(undefined, 'qhp')).toBe('@qhp');
    expect(encodeAssigneeRole()).toBeUndefined();
  });

  it('un remplacement explicite l’emporte ; plan incomplet signalé ; « submitted » refusé', () => {
    const plan = expandPlan(
      {
        policy: parsePolicySteps([{ order: 1, meaning: 'approved', role: 'qa' }]),
        override: [{ order: 1, meaning: 'reviewed' }],
      },
      AUTHOR,
    );
    expect(planProblems(plan)).toEqual(['approved_step_missing', 'step_1_unassigned']);
    expect(() => expandPlan({ override: [{ order: 1, meaning: 'submitted' }] }, AUTHOR)).toThrow();
    expect(() => parsePolicySteps([{ order: 0, meaning: 'approved' }])).toThrow();
  });
});

describe('contenu', () => {
  it('valide le JSON TipTap contre le schéma de l’éditeur', () => {
    expect(parseTiptapContent(blankDocument())).toEqual(blankDocument());
    expect(() => parseTiptapContent({ type: 'doc', content: [{ type: 'script' }] })).toThrow();
    expect(() => parseTiptapContent({ type: 'p' })).toThrow();
  });

  it('texte indexable, suggestions, forme canonique', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'DIN ' },
            { type: 'mergeField', attrs: { key: 'presentation.din' } },
            { type: 'text', text: ' ajouté', marks: [{ type: 'insertion' }] },
          ],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(plainText(doc, { 'presentation.din': { value: '99000001' } })).toBe(
      'DIN 99000001 ajouté\na',
    );
    expect(plainText(doc)).toContain('[presentation.din]');
    expect(countSuggestions(doc)).toBe(1);
    expect(canonicalJson({ b: 1, a: [true, null, 'x'] })).toBe('{"a":[true,null,"x"],"b":1}');
  });

  it('heure de l’Est et années civiles', () => {
    expect(easternYear(new Date('2027-01-01T03:00:00Z'))).toBe(2026);
    expect(addYears(new Date('2028-02-29T12:00:00Z'), 25).toISOString()).toBe(
      '2053-02-28T12:00:00.000Z',
    );
  });
});
