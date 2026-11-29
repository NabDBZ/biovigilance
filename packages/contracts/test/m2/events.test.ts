/** Événements `safety.*` et DTO de M2 : schémas stricts, aucune PII (M2 §5, 04 §3.2 règle 6). */
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { collectPiiPaths, inspectEventPayloadSchema, parseEventEnvelope } from '../../src/index.js';
import * as m2 from '../../src/m2/index.js';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const T = '2027-03-12T06:00:00.000Z';

describe('événements M2', () => {
  it('REQ-M2-021 charges utiles strictes, sans champ PII ni type ouvert', () => {
    for (const def of m2.M2_EVENTS) {
      expect(inspectEventPayloadSchema(def.payload), def.name).toEqual([]);
      expect(def.owner).toBe('m2');
      expect(def.schemaVersion).toBe(1);
    }
  });

  it('valide une enveloppe et refuse un champ hors schéma', () => {
    const env = {
      id: ID,
      name: 'safety.foreign_action.detected',
      schemaVersion: 1,
      occurredAt: T,
      correlationId: 'c-1',
      payload: {
        foreignActionId: ID,
        authorityCode: 'FDA',
        substanceId: ID,
        awarenessAt: T,
        dueAt: '2027-03-15T06:00:00.000Z',
      },
    };
    expect(parseEventEnvelope(m2.safetyForeignActionDetected, env).payload.authorityCode).toBe(
      'FDA',
    );
    expect(() =>
      parseEventEnvelope(m2.safetyForeignActionDetected, {
        ...env,
        payload: { ...env.payload, note: 'texte libre' },
      }),
    ).toThrow();
  });

  it('justification de validation codée (aucun texte libre dans l’événement)', () => {
    const ok = m2.safetySignalValidated.payload.safeParse({
      signalId: ID,
      priority: 'high',
      rationale: { code: 'gvp_ix_criteria_met' },
    });
    expect(ok.success).toBe(true);
    const bad = m2.safetySignalValidated.payload.safeParse({ signalId: ID, rationale: 'texte' });
    expect(bad.success).toBe(false);
  });
});

describe('DTO M2', () => {
  it('aucun schéma d’API n’est marqué PII (M2 ne stocke aucune PII)', () => {
    for (const r of m2.M2_ROUTES) {
      const schemas = [
        r.request?.body,
        r.request?.query,
        r.request?.params,
        ...r.responses.map((x) => x.schema),
      ].filter((x): x is z.ZodTypeAny => x !== undefined);
      for (const s of schemas) expect(collectPiiPaths(s), r.operationId).toEqual([]);
    }
  });

  it('REQ-M2-001 calendrier : justification obligatoire si l’ancre n’est pas l’IBD', () => {
    const base = {
      substanceId: ID,
      presentationIds: [ID],
      anchorDate: '2020-06-15',
      firstPeriodStart: '2026-03-10',
      defaultFormat: 'pbrer',
    };
    expect(m2.m2ScheduleCreateBodySchema.safeParse({ ...base, anchor: 'ibd' }).success).toBe(true);
    expect(m2.m2ScheduleCreateBodySchema.safeParse({ ...base, anchor: 'first_sale' }).success).toBe(
      false,
    );
  });

  it('REQ-M2-021 triage hors portée : motif, justification et contre-signature PSQ', () => {
    const base = { affectedPresentationIds: [] };
    expect(
      m2.m2ForeignActionTriageBodySchema.safeParse({ ...base, applicability: 'out_of_scope' })
        .success,
    ).toBe(false);
    expect(
      m2.m2ForeignActionTriageBodySchema.safeParse({
        ...base,
        applicability: 'out_of_scope',
        outOfScopeReason: 'different_active_ingredient',
        rationale: 'Ingrédient actif différent',
        esign: { challengeId: ID, idToken: 'a.b.c' },
      }).success,
    ).toBe(true);
    expect(
      m2.m2ForeignActionTriageBodySchema.safeParse({ ...base, applicability: 'in_scope' }).success,
    ).toBe(true);
  });

  it('REQ-M2-022 cycle de veille ≤ 72 h ; signal validé avec priorité', () => {
    const authority = {
      method: 'rss',
      sourceUrls: ['https://example.org/rss'],
      active: true,
    };
    expect(
      m2.m2ForeignAuthorityBodySchema.safeParse({ ...authority, checkEveryHours: 73 }).success,
    ).toBe(false);
    expect(
      m2.m2ForeignAuthorityBodySchema.safeParse({ ...authority, checkEveryHours: 24 }).success,
    ).toBe(true);
    const esign = { challengeId: ID, idToken: 'a.b.c' };
    expect(
      m2.m2SignalValidateBodySchema.safeParse({ validated: true, rationale: 'x', esign }).success,
    ).toBe(false);
    expect(
      m2.m2SignalValidateBodySchema.safeParse({
        validated: true,
        rationale: 'x',
        priority: 'high',
        esign,
      }).success,
    ).toBe(true);
  });
});
