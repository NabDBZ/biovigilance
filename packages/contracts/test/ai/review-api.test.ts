/**
 * Contrats de la relecture et de la QA (IA-01 §7, lot L7) : statuts et transitions, liste de
 * contrôle au registre, corps stricts, ouverture de citation, routes OpenAPI, entités auditées.
 */
import { describe, expect, it } from 'vitest';
import * as ai from '../../src/ai/index.js';
import { M2_MANIFEST } from '../../src/m2/index.js';
import { generateOpenApiDocument } from '../../src/openapi.js';

const ID = '0193a3c4-0000-7000-8000-000000000001';
const SHA = 'a'.repeat(64);

describe('IA-01 L7 : contrats de la relecture et de la QA', () => {
  it('statuts dans l’ordre du parcours ; QA faite seulement depuis Relue, par m2.ai_draft.qa', () => {
    expect([...ai.AI_REVIEW_SECTION_STATUSES]).toEqual([
      'ai_draft',
      'in_review',
      'reviewed',
      'qa_done',
    ]);
    expect(ai.AI_REVIEW_TRANSITIONS.qa_done).toEqual({
      from: ['reviewed'],
      permission: 'm2.ai_draft.qa',
    });
    expect(ai.AI_REVIEW_TRANSITIONS.reviewed.permission).toBe('m2.ai_draft.review');
    expect(ai.aiReviewStatusBodySchema.safeParse({ status: 'ai_draft' }).success).toBe(false);
  });

  it('liste de contrôle : au registre (m2.ai.*, approbateur qa), cinq items prudents', () => {
    expect(ai.AI_QA_CHECKLIST_SETTING).toBe('m2.ai.review.qa_checklist');
    const def = ai.AI_SETTINGS.find((d) => d.key === ai.AI_QA_CHECKLIST_SETTING);
    expect(def?.approverRole).toBe('qa');
    expect(M2_MANIFEST.featureFlags?.map((f) => f.key)).toContain(ai.AI_QA_CHECKLIST_SETTING);
    expect(ai.AI_QA_DEFAULT_CHECKLIST.map((i) => i.code)).toEqual([
      'figures_match_snapshot',
      'citations_opened',
      'no_to_justify',
      'monograph_consistency',
      'language_terminology',
    ]);
    expect(ai.AI_QA_DEFAULT_CHECKLIST.filter((i) => i.auto).map((i) => i.auto)).toEqual([
      'figures',
      'citations_opened',
      'to_justify',
    ]);
    expect(ai.aiQaChecklistSchema.safeParse([{ code: 'a1' }, { code: 'a1' }]).success).toBe(false);
    expect(ai.aiQaChecklistSchema.safeParse([{ code: 'x1', auto: 'magic' }]).success).toBe(false);
  });

  it('ouverture de citation : passage et source obligatoires, sauf donnée d’instantané', () => {
    const ok = {
      passageId: ID,
      sourceDocumentId: ID,
      sourceType: 'pubmed_abstract',
      sha256: SHA,
      sectionId: 'asr.6.5',
    };
    expect(ai.aiCitationOpenedBodySchema.safeParse(ok).success).toBe(true);
    expect(
      ai.aiCitationOpenedBodySchema.safeParse({ ...ok, passageId: null, sourceDocumentId: null })
        .success,
    ).toBe(false);
    expect(
      ai.aiCitationOpenedBodySchema.safeParse({
        passageId: null,
        sourceDocumentId: null,
        sourceType: 'snapshot_aggregate',
        sha256: SHA,
      }).success,
    ).toBe(true);
    expect(ai.aiCitationOpenedBodySchema.safeParse({ ...ok, quote: 'x' }).success).toBe(false);
  });

  it('entités auditées au manifeste de M2, sans PII', () => {
    const types = M2_MANIFEST.entityTypes.map((e) => e.type);
    expect(types).toContain(ai.AI_REVIEW_EVENT_ENTITY_TYPE);
    expect(types).toContain(ai.AI_CITATION_OPEN_ENTITY_TYPE);
    expect(new Set(types).size).toBe(types.length);
    expect(ai.AI_REVIEW_ENTITY_TYPES.every((e) => e.piiPaths.length === 0)).toBe(true);
  });

  it('REQ-IA-010 : le rôle qa (m2.ai_draft.qa seulement) atteint la route de statut ; la transition porte la permission', () => {
    const route = ai.AI_REVIEW_ROUTES.find((r) => r.operationId === 'aiSetReviewSectionStatus');
    const qaPerms = M2_MANIFEST.permissions
      .filter((p) => (p.defaultRoles as readonly string[]).includes('qa'))
      .map((p) => p.code);
    expect(qaPerms).toContain(route?.access);
    expect(ai.AI_REVIEW_TRANSITIONS.qa_done.permission).toBe('m2.ai_draft.qa');
    expect(ai.AI_REVIEW_TRANSITIONS.reviewed.permission).toBe('m2.ai_draft.review');
  });

  it('routes sous /api/v1/m2, permissions du catalogue, OpenAPI', () => {
    expect(ai.AI_REVIEW_ROUTES.map((r) => `${r.method} ${r.path} ${r.access}`)).toEqual([
      'get /api/v1/m2/reports/{reportId}/ai-draft-sources m2.ai_draft.request',
      'get /api/v1/m2/reports/{reportId}/ai-review m2.ai_draft.read',
      // Lecture à la route ; review ou qa selon la transition, vérifiée par le service (L8).
      'post /api/v1/m2/reports/{reportId}/ai-review/sections/{sectionId}/status m2.ai_draft.read',
      'post /api/v1/m2/reports/{reportId}/ai-review/citations/opened m2.ai_draft.review',
      'post /api/v1/m2/reports/{reportId}/ai-review/bibliography m2.ai_draft.review',
    ]);
    const codes = new Set(M2_MANIFEST.permissions.map((p) => p.code));
    for (const r of ai.AI_REVIEW_ROUTES) expect(codes.has(r.access)).toBe(true);
    const doc = generateOpenApiDocument([...ai.AI_REVIEW_ROUTES], {
      title: 't',
      version: '0',
    }) as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths)).toHaveLength(5);
  });
});
