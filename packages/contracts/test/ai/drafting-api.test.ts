/**
 * Contrats du pipeline de génération (IA-01, lot L4) : permissions, file, états, corps de
 * requête stricts, routes OpenAPI et types d'entité au manifeste de M2.
 */
import { describe, expect, it } from 'vitest';
import * as ai from '../../src/ai/index.js';
import { M2_MANIFEST } from '../../src/m2/index.js';
import { generateOpenApiDocument } from '../../src/openapi.js';

const ID = '0193a3c4-0000-7000-8000-000000000001';

describe('IA-01 L4 : contrats du pipeline de génération', () => {
  it('permissions déclarées au manifeste de M2, format et états admis', () => {
    const codes = M2_MANIFEST.permissions.map((p) => p.code);
    expect(codes).toContain(ai.AI_DRAFT_REQUEST_PERMISSION);
    expect(codes).toContain(ai.AI_DRAFT_READ_PERMISSION);
    expect(ai.AI_DRAFT_REPORT_FORMAT).toBe('hc_asr');
    expect([...ai.AI_DRAFT_REPORT_STATUSES]).toEqual(['compiled', 'drafting']);
    expect(ai.AI_DRAFT_QUEUE).toBe('m2.ai_draft');
    expect([...ai.AI_DRAFT_TERMINAL_RUN_STATES].sort()).toEqual(['completed', 'failed']);
  });

  it('types d’entité de L4 inscrits au manifeste de M2', () => {
    const types = M2_MANIFEST.entityTypes.map((e) => e.type);
    expect(types).toContain(ai.AI_DRAFT_RUN_ENTITY_TYPE);
    expect(types).toContain(ai.AI_DRAFT_SECTION_ENTITY_TYPE);
    expect(new Set(types).size).toBe(types.length);
  });

  it('demande : sections IA seulement, sans doublon ; champs inconnus refusés', () => {
    expect(ai.aiDraftRequestBodySchema.parse({})).toEqual({});
    expect(ai.aiDraftRequestBodySchema.parse({ sections: ['asr.1', 'asr.6.5'] }).sections).toEqual([
      'asr.1',
      'asr.6.5',
    ]);
    expect(ai.aiDraftRequestBodySchema.safeParse({ sections: ['asr.4'] }).success).toBe(false);
    expect(ai.aiDraftRequestBodySchema.safeParse({ sections: ['asr.1', 'asr.1'] }).success).toBe(
      false,
    );
    expect(
      ai.aiDraftRequestBodySchema.safeParse({ excludeSourceDocumentIds: [ID, ID] }).success,
    ).toBe(false);
    expect(ai.aiDraftRequestBodySchema.safeParse({ prompt: 'x' }).success).toBe(false);
  });

  it('régénération : consigne bornée (1 à 500 caractères après trim)', () => {
    expect(
      ai.aiDraftRegenerateBodySchema.parse({ instruction: '  Plus court.  ' }).instruction,
    ).toBe('Plus court.');
    expect(ai.aiDraftRegenerateBodySchema.safeParse({ instruction: '   ' }).success).toBe(false);
    expect(ai.aiDraftRegenerateBodySchema.safeParse({ instruction: 'x'.repeat(501) }).success).toBe(
      false,
    );
  });

  it('bilan du travailleur : compteurs entiers positifs seulement', () => {
    const ranAt = '2026-12-04T10:00:00.000Z';
    expect(ai.aiDraftProcessResultSchema.parse({ ranAt, counts: { claimed: 1 } }).counts).toEqual({
      claimed: 1,
    });
    expect(
      ai.aiDraftProcessResultSchema.safeParse({ ranAt, counts: { claimed: -1 } }).success,
    ).toBe(false);
  });

  it('routes sous /api/v1/m2, permissions et accès service, documentées en OpenAPI', () => {
    expect(ai.AI_DRAFT_ROUTES.map((r) => `${r.method} ${r.path} ${r.access}`)).toEqual([
      'post /api/v1/m2/reports/{reportId}/ai-drafts m2.ai_draft.request',
      'get /api/v1/m2/reports/{reportId}/ai-drafts m2.ai_draft.read',
      'get /api/v1/m2/reports/{reportId}/ai-drafts/{runId} m2.ai_draft.read',
      'post /api/v1/m2/reports/{reportId}/ai-drafts/sections/{sectionId}/regenerate m2.ai_draft.request',
      'post /api/v1/m2/ai-drafts/process service_account',
    ]);
    const doc = generateOpenApiDocument([...ai.AI_DRAFT_ROUTES], {
      title: 't',
      version: '0',
    }) as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths)).toHaveLength(4);
  });
});
