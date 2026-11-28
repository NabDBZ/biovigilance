import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  CORE_EVENTS,
  EVENT_REGISTRY,
  EventDefinitionError,
  FORBIDDEN_EVENT_PAYLOAD_FIELDS,
  coreDeadlineMissed,
  coreSignatureApplied,
  coreUserLoggedIn,
  defineEvent,
  eventEnvelopeSchema,
  inspectEventPayloadSchema,
  isForbiddenPayloadField,
  parseEventEnvelope,
  type BiovigilModuleManifest,
} from '../src/index.js';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const HASH = 'cd'.repeat(32);

describe('catalogue des événements core.* (M0 §8.1)', () => {
  it('couvre exactement les 38 événements M0 du registre 04 §3.3', () => {
    const declared = CORE_EVENTS.map((e) => e.name).sort();
    const registered = EVENT_REGISTRY.filter((e) => e.emitter === 'm0')
      .map((e) => e.name)
      .sort();
    expect(declared).toEqual(registered);
    expect(new Set(declared).size).toBe(38);
  });

  it('toutes les charges utiles sont strictes, sans champ PII ni type ouvert', () => {
    for (const def of CORE_EVENTS) {
      expect(def.owner).toBe('m0');
      expect(def.schemaVersion).toBe(1);
      expect(inspectEventPayloadSchema(def.payload), def.name).toEqual([]);
    }
  });

  it('rejette une charge utile avec un champ hors schéma', () => {
    const ok = { userId: ID, sessionId: 's-1', mfa: true };
    expect(coreUserLoggedIn.payload.safeParse(ok).success).toBe(true);
    const r = coreUserLoggedIn.payload.safeParse({ ...ok, email: 'personne@example.test' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.code).toBe('unrecognized_keys');
    // Aussi dans un objet imbriqué.
    expect(
      coreSignatureApplied.payload.safeParse({
        signatureId: ID,
        target: { kind: 'document_version', id: ID, title: 'x' },
        meaning: 'approved',
        signerUserId: ID,
        signedAt: '2026-11-28T14:00:00Z',
        signedHash: HASH,
      }).success,
    ).toBe(false);
  });

  it('valide les formes de charge utile du registre', () => {
    expect(
      coreDeadlineMissed.payload.safeParse({
        deadlineId: ID,
        rule: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
        entity: { module: 'm1', type: 'icsr_case', id: ID },
        dueAt: '2026-03-16T04:59:59Z',
        lateByMinutes: 30,
      }).success,
    ).toBe(true);
    expect(
      coreDeadlineMissed.payload.safeParse({
        deadlineId: ID,
        rule: 'pas_un_code',
        entity: { module: 'm1', type: 'icsr_case', id: ID },
        dueAt: '2026-03-16T04:59:59Z',
      }).success,
    ).toBe(false);
  });
});

describe('contrôle « pas de PII »', () => {
  it('reconnaît les noms interdits quelle que soit la casse', () => {
    expect(isForbiddenPayloadField('date_of_birth')).toBe(true);
    expect(isForbiddenPayloadField('dateOfBirth')).toBe(true);
    expect(isForbiddenPayloadField('PatientName')).toBe(true);
    expect(isForbiddenPayloadField('patientId')).toBe(false);
    expect(FORBIDDEN_EVENT_PAYLOAD_FIELDS).toContain('initials');
  });

  it('signale les champs interdits imbriqués, les objets non stricts et les types ouverts', () => {
    const issues = inspectEventPayloadSchema(
      z
        .object({
          caseId: z.string(),
          reporter: z.object({ phone: z.string() }).strict(),
          extra: z.object({ a: z.string() }),
          blob: z.unknown(),
          map: z.record(z.string(), z.number()),
          list: z.array(z.object({ initials: z.string() }).strict()).optional(),
        })
        .strict(),
    );
    expect(issues).toEqual(
      expect.arrayContaining([
        { path: '$.reporter', problem: 'forbidden_field' },
        { path: '$.reporter.phone', problem: 'forbidden_field' },
        { path: '$.extra', problem: 'non_strict_object' },
        { path: '$.blob', problem: 'unsupported_type' },
        { path: '$.map', problem: 'unsupported_type' },
        { path: '$.list[].initials', problem: 'forbidden_field' },
      ]),
    );
  });

  it('defineEvent refuse une charge utile avec PII, non stricte ou hors préfixe', () => {
    expect(() =>
      defineEvent({
        name: 'icsr.case.created',
        schemaVersion: 1,
        owner: 'm1',
        payload: z.object({ caseId: z.string(), patientInitials: z.string() }).strict(),
      }),
    ).toThrow(EventDefinitionError);
    expect(() =>
      defineEvent({
        name: 'icsr.case.created',
        schemaVersion: 1,
        owner: 'm1',
        payload: z.object({ caseId: z.string() }),
      }),
    ).toThrow(/non_strict_object/);
    expect(() =>
      defineEvent({
        name: 'icsr.case.created',
        schemaVersion: 1,
        owner: 'm4',
        payload: z.object({ caseId: z.string() }).strict(),
      }),
    ).toThrow(/préfixe de m1/);
    expect(() =>
      defineEvent({
        name: 'icsr.CaseCreated',
        schemaVersion: 0,
        owner: 'm1',
        payload: z.object({}).strict(),
      }),
    ).toThrow(EventDefinitionError);
    const ok = defineEvent({
      name: 'icsr.case.created',
      schemaVersion: 1,
      owner: 'm1',
      payload: z.object({ caseId: z.string().uuid() }).strict(),
    });
    expect(Object.isFrozen(ok)).toBe(true);
  });

  it('les événements core se déclarent dans un manifeste', () => {
    const manifest: BiovigilModuleManifest = {
      module: 'm0',
      contractsVersion: '^0.1.0',
      permissions: [],
      entityTypes: [],
      deadlineRules: [],
      events: [...CORE_EVENTS],
    };
    expect(manifest.events).toHaveLength(38);
  });
});

describe('enveloppe', () => {
  const env = {
    id: ID,
    name: 'core.user.logged_in',
    schemaVersion: 1,
    occurredAt: '2026-11-28T14:00:00Z',
    actor: { kind: 'user', id: ID },
    correlationId: 'corr-1',
    payload: { userId: ID, sessionId: 's-1', mfa: true },
  };

  it('valide une enveloppe conforme à sa définition', () => {
    expect(parseEventEnvelope(coreUserLoggedIn, env).payload.mfa).toBe(true);
    expect(eventEnvelopeSchema(z.unknown()).safeParse(env).success).toBe(true);
  });

  it('refuse un nom, une version, un champ d’enveloppe ou une charge utile non conformes', () => {
    expect(() =>
      parseEventEnvelope(coreUserLoggedIn, { ...env, name: 'core.user.deactivated' }),
    ).toThrow();
    expect(() => parseEventEnvelope(coreUserLoggedIn, { ...env, schemaVersion: 2 })).toThrow();
    expect(() => parseEventEnvelope(coreUserLoggedIn, { ...env, extra: 1 })).toThrow();
    expect(() =>
      parseEventEnvelope(coreUserLoggedIn, { ...env, payload: { ...env.payload, name: 'X' } }),
    ).toThrow();
  });
});
