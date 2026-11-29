// Barrière du mode direct (lot M6-04, §11.1) : tests négatifs obligatoires (§12) — inscription
// non en production, certificat expiré, OQ absent — et garde-fou du bac à sable.
import { M6_DIRECT_MODE_FLAG } from '@biovigil/contracts/m6';
import { describe, expect, it } from 'vitest';
import {
  M6_CESG_API_HC_ROUTING_FLAG,
  assertSandboxEndpoint,
  directModeBlockedKey,
  evaluateDirectModeGate,
  isSandboxEndpoint,
  missingEnrollments,
  preApprovalMissing,
  type DirectModeGateInput,
} from '../src/gate.js';

const now = new Date('2026-12-04T15:00:00Z');
const inDays = (d: number) => new Date(now.getTime() + d * 86_400_000);

function open(over: Partial<DirectModeGateInput> = {}): DirectModeGateInput {
  return {
    channel: 'CESG_AS2',
    environment: 'production',
    now,
    enrollments: [
      { kind: 'fda_esg_account_prod', status: 'production' },
      { kind: 'fda_lnr', status: 'production' },
      { kind: 'hc_rep_company_id', status: 'production' },
      { kind: 'tpmo_e2b_prod', status: 'production' },
    ],
    channelConfig: {
      validationRecordId: 'OQ-M6-AS2-001',
      approvedById: 'ra',
      qaApprovedById: 'qa',
    },
    certificate: { status: 'active', notAfter: inDays(365) },
    connectorQualified: true,
    flags: { [M6_DIRECT_MODE_FLAG]: true },
    ...over,
  };
}

describe('evaluateDirectModeGate (§11.1)', () => {
  it('lève la barrière quand toutes les conditions sont réunies', () => {
    expect(evaluateDirectModeGate(open())).toEqual({ allowed: true, missing: [] });
    expect(evaluateDirectModeGate(open({ channel: 'CVP_AS2' })).allowed).toBe(true);
  });

  it('@REQ-M6-002 @REQ-M6-007 inscription non en production (P-01)', () => {
    const gate = evaluateDirectModeGate(
      open({ enrollments: [{ kind: 'fda_esg_account_prod', status: 'test_passed' }] }),
    );
    expect(gate.allowed).toBe(false);
    expect(gate.missing).toEqual(['enrollment_in_production']);
    expect(directModeBlockedKey(gate.missing)).toBe('m6.errors.enrollment_not_production');
    expect(
      missingEnrollments({
        channel: 'CESG_AS2',
        environment: 'production',
        now,
        enrollments: [{ kind: 'fda_esg_account_prod', status: 'test_passed' }],
      }),
    ).toEqual(['fda_esg_account_prod', 'fda_lnr', 'hc_rep_company_id']);
  });

  it('@REQ-M6-022 Canada Vigilance exige la démarche TPMO (P-03)', () => {
    const gate = evaluateDirectModeGate(
      open({ channel: 'CVP_AS2', enrollments: [{ kind: 'tpmo_e2b_prod', status: 'in_progress' }] }),
    );
    expect(gate.missing).toEqual(['enrollment_in_production']);
  });

  it('démarche expirée ou d’un autre environnement', () => {
    const expired = evaluateDirectModeGate(
      open({
        channel: 'CVP_AS2',
        enrollments: [{ kind: 'tpmo_e2b_prod', status: 'production', expiresAt: inDays(-1) }],
      }),
    );
    expect(expired.missing).toContain('enrollment_in_production');
    const testEnv = evaluateDirectModeGate(
      open({
        channel: 'CVP_AS2',
        environment: 'test',
        enrollments: [{ kind: 'tpmo_e2b_test', environment: 'test', status: 'test_passed' }],
      }),
    );
    expect(testEnv.allowed).toBe(true);
  });

  it('@REQ-M6-005 certificat expiré, révoqué ou à moins de 7 jours', () => {
    for (const certificate of [
      { status: 'active', notAfter: inDays(7) },
      { status: 'revoked', notAfter: inDays(300) },
      null,
    ]) {
      expect(evaluateDirectModeGate(open({ certificate })).missing).toEqual(['certificate_active']);
    }
    expect(
      evaluateDirectModeGate(open({ certificate: { status: 'active', notAfter: inDays(8) } }))
        .allowed,
    ).toBe(true);
    // Canal non AS2 : pas de certificat exigé.
    expect(
      evaluateDirectModeGate(
        open({
          channel: 'email',
          certificate: null,
          enrollments: [{ kind: 'shared_mailbox', status: 'production' }],
        }),
      ).allowed,
    ).toBe(true);
  });

  it('OQ/PQ absent, double approbation incomplète, flag global absent', () => {
    expect(evaluateDirectModeGate(open({ connectorQualified: false })).missing).toEqual([
      'connector_qualified',
    ]);
    expect(
      evaluateDirectModeGate(
        open({
          channelConfig: { approvedById: 'ra', qaApprovedById: 'ra', validationRecordId: 'OQ' },
        }),
      ).missing,
    ).toEqual(['dual_approval']);
    const noFlag = evaluateDirectModeGate(open({ flags: {} }));
    expect(noFlag.missing).toEqual(['direct_mode_flag']);
    expect(preApprovalMissing({ allowed: false, missing: ['dual_approval'] })).toEqual([]);
    expect(directModeBlockedKey(['direct_mode_flag'])).toBe('m6.errors.direct_mode_flag_off');
    expect(directModeBlockedKey(['connector_qualified'])).toBe('m6.errors.connector_not_qualified');
    expect(directModeBlockedKey(['dual_approval'])).toBe('m6.errors.dual_approval_missing');
    expect(directModeBlockedKey(['certificate_active'])).toBe('m6.errors.certificate_not_active');
    expect(directModeBlockedKey([])).toBe('m6.errors.direct_mode_blocked');
  });

  it('@REQ-M6-003 API NextGen : confirmation de l’acheminement vers HC exigée (QO-25)', () => {
    expect(evaluateDirectModeGate(open({ channel: 'CESG_API' })).missing).toEqual([
      'enrollment_in_production',
    ]);
    expect(
      evaluateDirectModeGate(
        open({
          channel: 'CESG_API',
          flags: { [M6_DIRECT_MODE_FLAG]: true, [M6_CESG_API_HC_ROUTING_FLAG]: true },
        }),
      ).allowed,
    ).toBe(true);
  });

  it('canal toujours assisté (USP, portail, poste) : jamais direct', () => {
    for (const channel of ['CESG_USP', 'portal', 'mail', 'physical_media'] as const) {
      expect(evaluateDirectModeGate(open({ channel })).allowed).toBe(false);
    }
  });
});

describe('bac à sable : boucle locale seulement (§11.1, aucune transmission réelle)', () => {
  it('accepte le simulateur local', () => {
    expect(assertSandboxEndpoint('http://127.0.0.1:4080/fda/as2').port).toBe('4080');
    expect(isSandboxEndpoint('http://localhost:1234/cvp/as2')).toBe(true);
  });

  it('refuse toute URL réelle ou hors boucle locale', () => {
    expect(() => assertSandboxEndpoint('https://esg.fda.gov:4080/as2')).toThrow(
      'm6.sandbox.real_authority_endpoint_refused',
    );
    expect(() => assertSandboxEndpoint('https://cvp.hc-sc.gc.ca/as2')).toThrow(
      'm6.sandbox.real_authority_endpoint_refused',
    );
    expect(() => assertSandboxEndpoint('https://example.org/as2')).toThrow(
      'm6.sandbox.non_loopback_endpoint_refused',
    );
    expect(() => assertSandboxEndpoint('pas une url')).toThrow('m6.sandbox.invalid_endpoint');
    expect(() => assertSandboxEndpoint('ftp://127.0.0.1/x')).toThrow('m6.sandbox.invalid_endpoint');
    expect(isSandboxEndpoint('https://example.org')).toBe(false);
  });
});
