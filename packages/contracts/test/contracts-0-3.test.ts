/**
 * Ajouts de `@biovigil/contracts` 0.3.0 (lot M0-59c, décisions `DECISIONS_2026-11-29.md`) :
 * `metAt` de la preuve de respect (INT-03), règles `CORE_*` exportées, `UNAUTHENTICATED`,
 * jetons d'injection, lint des manifestes exporté, action `verify_chain` et métadonnées d'audit.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIT_ACTIONS,
  AUDIT_CHAIN_ENTITY_TYPE,
  AUDIT_SCHEMA_VERSION,
  BiovigilError,
  CORE_DEADLINE_RULES,
  CORE_SERVICE_TOKENS,
  ERROR_HTTP_STATUS,
  auditEventViewSchema,
  deadlineMetEvidenceSchema,
  lintManifest,
  lintManifests,
  m1,
  m4,
  type DeadlineMetEvidence,
} from '../src/index.js';

describe('contrats 0.3.0 (M0-59c)', () => {
  it('INT-03 : DeadlineMetEvidence.metAt facultatif (instant de la preuve)', () => {
    const evidence: DeadlineMetEvidence = {
      kind: 'submission_ack',
      ref: 'ACK-SYNTH-1',
      metAt: '2027-06-24T15:00:00Z',
    };
    expect(deadlineMetEvidenceSchema.parse(evidence)).toEqual(evidence);
    expect(deadlineMetEvidenceSchema.safeParse({ kind: 'submission_ack', ref: 'x' }).success).toBe(
      true,
    );
    expect(
      deadlineMetEvidenceSchema.safeParse({ kind: 'submission_ack', ref: 'x', metAt: 'hier' })
        .success,
    ).toBe(false);
    expect(deadlineMetEvidenceSchema.safeParse({ kind: 'submission_ack', ref: ' ' }).success).toBe(
      false,
    );
  });

  it('règles CORE_* exportées par l’index', () => {
    expect(CORE_DEADLINE_RULES.map((r) => r.code)).toHaveLength(6);
    for (const r of CORE_DEADLINE_RULES) expect(r.code).toMatch(/^CORE_/);
  });

  it('UNAUTHENTICATED (401) distinct de REAUTH_REQUIRED', () => {
    expect(ERROR_HTTP_STATUS.UNAUTHENTICATED).toBe(401);
    expect(
      new BiovigilError('UNAUTHENTICATED', 'errors.auth.authentication_required').httpStatus,
    ).toBe(401);
  });

  it('jetons d’injection : chaînes uniques, dont tâches, échéances, signatures et horloge', () => {
    const values = Object.values(CORE_SERVICE_TOKENS);
    expect(new Set(values).size).toBe(values.length);
    for (const v of values) expect(v).toMatch(/^biovigil:[A-Z][A-Za-z]+$/);
    expect(CORE_SERVICE_TOKENS).toMatchObject({
      audit: 'biovigil:AuditService',
      authz: 'biovigil:AuthzService',
      tasks: 'biovigil:TaskService',
      deadlines: 'biovigil:DeadlineService',
      esign: 'biovigil:EsignService',
      clock: 'biovigil:Clock',
      transactions: 'biovigil:TransactionRunner',
    });
  });

  it('lint des manifestes importable à l’exécution (manifestes réels conformes)', () => {
    expect(lintManifest(m1.M1_MANIFEST)).toEqual([]);
    expect(lintManifests([m1.M1_MANIFEST, m4.m4Manifest])).toEqual([]);
    expect(lintManifests([m1.M1_MANIFEST, m1.M1_MANIFEST]).join('\n')).toContain(
      'MANIFEST_DUPLICATE',
    );
  });

  it('audit : action verify_chain, forme 2, métadonnées dans la vue', () => {
    expect(AUDIT_ACTIONS).toContain('verify_chain');
    expect(AUDIT_SCHEMA_VERSION).toBe(2);
    expect(AUDIT_CHAIN_ENTITY_TYPE).toBe('audit_chain');
    const view = {
      id: '0190b000-0000-7000-8000-000000000001',
      seq: '12',
      at: '2026-11-29T07:00:00.000Z',
      actor: { id: '0190b000-0000-7000-8000-000000000002', displayName: 'Système', kind: 'system' },
      action: 'verify_chain',
      entity: { module: 'm0', type: 'audit_chain', id: '0190b000-0000-7000-8000-000000000003' },
      changes: [],
      metadata: { fromSeq: '1', toSeq: '11', ok: true },
      hash: 'a'.repeat(64),
      prevHash: 'b'.repeat(64),
    };
    expect(auditEventViewSchema.safeParse(view).success).toBe(true);
  });
});
