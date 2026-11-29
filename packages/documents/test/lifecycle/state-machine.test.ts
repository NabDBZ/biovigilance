import { describe, expect, it } from 'vitest';
import { DOCUMENT_VERSION_STATUSES, type DocumentVersionStatus } from '@biovigil/contracts';
import {
  CORE_SIGNATURE_STEP_RULE,
  VERSION_EVENTS,
  assertTransition,
  easternDate,
  nextStatus,
  versionHash,
  type VersionEvent,
} from '../../src/lifecycle/index.js';

/** Transitions du §3.2 de M0 (toute autre paire est interdite). */
const ALLOWED: [DocumentVersionStatus, VersionEvent, DocumentVersionStatus][] = [
  ['draft', 'submitForReview', 'in_review'],
  ['in_review', 'reject', 'draft'],
  ['in_review', 'signReviewed', 'in_review'],
  ['in_review', 'signApproved', 'approved'],
  ['approved', 'renderCompleted', 'signed'],
  ['approved', 'renderFailed', 'draft'],
  ['signed', 'markSubmitted', 'submitted'],
  ['signed', 'supersede', 'superseded'],
  ['submitted', 'supersede', 'superseded'],
  ['signed', 'retire', 'obsolete'],
  ['submitted', 'retire', 'obsolete'],
];

describe('REQ-M0-030 REQ-M0-033 : machine à états des versions (M0 §3.2)', () => {
  it.each(ALLOWED)('%s --%s--> %s', (from, event, to) => {
    expect(assertTransition(from, event)).toBe(to);
  });

  it('refuse toutes les autres transitions (INVALID_STATE)', () => {
    let forbidden = 0;
    for (const from of DOCUMENT_VERSION_STATUSES) {
      for (const event of VERSION_EVENTS) {
        if (ALLOWED.some(([f, e]) => f === from && e === event)) continue;
        expect(nextStatus(from, event)).toBeUndefined();
        expect(() => assertTransition(from, event)).toThrow(
          expect.objectContaining({ code: 'INVALID_STATE' }),
        );
        forbidden++;
      }
    }
    expect(forbidden).toBe(
      DOCUMENT_VERSION_STATUSES.length * VERSION_EVENTS.length - ALLOWED.length,
    );
  });

  it('les états terminaux n’ont aucune sortie', () => {
    for (const s of ['superseded', 'obsolete'] as const) {
      expect(VERSION_EVENTS.map((e) => nextStatus(s, e)).filter(Boolean)).toEqual([]);
    }
  });
});

describe('REQ-M0-027 : hachage canonique et échéance des étapes', () => {
  const material = {
    documentId: '019acb00-0000-7000-8000-000000000001',
    number: 'BIO-SOP-PV-001',
    title: 'SOP fictive',
    type: 'sop',
    language: 'fr',
    version: '1.0',
    contentFormat: 'tiptap_json',
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
    mergeSnapshot: {},
    sourceFileSha256: null,
  };

  it('stable, indépendant de l’ordre des clés, sensible au contenu', () => {
    const h = versionHash(material);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(
      versionHash({ ...material, content: { content: [{ type: 'paragraph' }], type: 'doc' } }),
    ).toBe(h);
    expect(versionHash({ ...material, title: 'SOP fictive modifiée' })).not.toBe(h);
  });

  it('CORE_SIGNATURE_STEP : 3 jours civils, rappels J-1 et J0, jour 0 en heure de l’Est', () => {
    expect(CORE_SIGNATURE_STEP_RULE.computation).toEqual({ kind: 'calendar_days', days: 3 });
    expect(CORE_SIGNATURE_STEP_RULE.reminders?.map((r) => ('offset' in r ? r.offset : ''))).toEqual(
      ['P-1D', 'P0D'],
    );
    expect(easternDate(new Date('2026-12-01T03:30:00Z'))).toBe('2026-11-30');
  });
});
