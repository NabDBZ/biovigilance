/** Décisions d'intégration de 04 §1 intégrées au contrat v0.1 (lot M0-59). */
import { describe, expect, it } from 'vitest';
import {
  AUTHORIZATION_TYPES,
  CORE_PERMISSIONS,
  DEADLINE_COMPUTATION_KINDS,
  EVENT_PREFIXES,
  NON_SIGNING_ROLES,
  PARTNER_TYPES,
  REGULATORY_ROLES,
  ROLE_CODES,
  ROLE_DEFINITIONS,
  SEARCH_RECORD_SOURCES,
  SIGNATURE_MEANINGS,
  SUBMISSION_AUTHORITIES,
  SUBMISSION_CHANNELS,
  SUBMISSION_STATUSES,
  createSearchRecordInputSchema,
  deadlineComputationSchema,
  deadlineReminderDefSchema,
  esignProofSchema,
  eventPrefixesOf,
  eventSubscriptionDefSchema,
  m0Api,
  moduleOfEventName,
  recipientSchema,
  referentialViewSchemas,
  searchRecordsQuerySchema,
  submissionRecordSchema,
} from '../src/index.js';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';

describe('énumérations communes (A19)', () => {
  it('reproduisent exactement les valeurs de 02 / M0 §5.2', () => {
    expect(SUBMISSION_AUTHORITIES).toEqual([
      'HC_CV',
      'HC_MHPD',
      'HC_PDD',
      'HC_OCS',
      'HC_ROEB',
      'HC_SHORTAGES',
      'RAMQ',
      'INESSS',
      'pCPA',
      'CAI',
    ]);
    expect(SUBMISSION_CHANNELS).toEqual([
      'CESG_AS2',
      'CESG_USP',
      'CESG_API',
      'CVP_AS2',
      'email',
      'portal',
      'fax',
      'mail',
      'physical_media',
    ]);
    expect(SUBMISSION_STATUSES).toEqual([
      'draft',
      'packaging',
      'ready',
      'queued',
      'sent',
      'acknowledged',
      'rejected',
      'cancelled',
    ]);
    expect(SEARCH_RECORD_SOURCES).toHaveLength(17);
    expect(SIGNATURE_MEANINGS).toEqual([
      'authored',
      'reviewed',
      'approved',
      'submitted',
      'acknowledged',
      'witnessed',
    ]);
    expect(REGULATORY_ROLES).toContain('qhp');
    expect(AUTHORIZATION_TYPES).toHaveLength(15);
    expect(PARTNER_TYPES).toContain('it_vendor');
    expect(SUBMISSION_CHANNELS).not.toContain('CESG_WEBTRADER');
    expect(SUBMISSION_AUTHORITIES).not.toContain('HC_OSIP');
  });
});

describe('EsignProof (DC-M0-ESIGN)', () => {
  it('= {challengeId, idToken}, sans mot de passe', () => {
    expect(esignProofSchema.safeParse({ challengeId: ID, idToken: 'h.p.s' }).success).toBe(true);
    expect(
      esignProofSchema.safeParse({ challengeId: ID, idToken: 'h.p.s', password: 'x' }).success,
    ).toBe(false);
    expect(esignProofSchema.safeParse({ challengeId: ID, mfa: '123456' }).success).toBe(false);
  });
});

describe('formes de calcul d’échéance (DC-M2-02, M4-00)', () => {
  it('les 7 formes sont acceptées', () => {
    expect(DEADLINE_COMPUTATION_KINDS).toEqual([
      'hours',
      'calendar_days',
      'business_days',
      'months',
      'offset_before',
      'anchor',
      'explicit',
    ]);
    expect(deadlineComputationSchema.safeParse({ kind: 'business_days', days: 2 }).success).toBe(
      true,
    );
    expect(
      deadlineComputationSchema.safeParse({ kind: 'offset_before', amount: 6, unit: 'months' })
        .success,
    ).toBe(true);
    expect(
      deadlineComputationSchema.safeParse({ kind: 'offset_before', amount: 6, unit: 'years' })
        .success,
    ).toBe(false);
  });

  it('rappels en fraction du délai et listes d’astreinte (M4-00 b)', () => {
    expect(
      deadlineReminderDefSchema.safeParse({ atFraction: 0.5, to: [{ oncall: 'm4.oncall.rsd' }] })
        .success,
    ).toBe(true);
    expect(
      deadlineReminderDefSchema.safeParse({ atFraction: 1.5, to: [{ owner: true }] }).success,
    ).toBe(false);
    expect(recipientSchema.safeParse({ oncall: 'pas une clé' }).success).toBe(false);
  });
});

describe('rôles (04 §5.1)', () => {
  it('11 rôles RBAC dont employee, privacy_officer, executive_reader', () => {
    expect(ROLE_CODES).toHaveLength(11);
    expect(ROLE_DEFINITIONS.find((r) => r.code === 'privacy_officer')?.privileged).toBe(true);
    expect(ROLE_DEFINITIONS.find((r) => r.code === 'employee')?.automatic).toBe(true);
    expect(NON_SIGNING_ROLES).toContain('executive_reader');
  });

  it('executive_reader ne reçoit aucune permission d’écriture, de signature, de démasquage ou d’audit', () => {
    const perms = CORE_PERMISSIONS.filter((p) => p.defaultRoles.includes('executive_reader')).map(
      (p) => p.code,
    );
    expect(perms.sort()).toEqual([
      'core.deadline.read',
      'core.referential.read',
      'core.search.use',
    ]);
  });

  it('privacy_officer : transferts, démasquage (enquête), audit (incidents)', () => {
    const perms = CORE_PERMISSIONS.filter((p) => p.defaultRoles.includes('privacy_officer')).map(
      (p) => p.code,
    );
    expect(perms.sort()).toEqual([
      'core.audit.read',
      'core.pii.unmask',
      'core.transfer_authorization.manage',
    ]);
  });

  it('employee n’a aucune permission core.* (lecture de dossiers réglementés interdite)', () => {
    expect(CORE_PERMISSIONS.filter((p) => p.defaultRoles.includes('employee'))).toEqual([]);
  });
});

describe('SearchRecordService (DC-M3-03)', () => {
  it('valide une trace de recherche et la lecture REST', () => {
    expect(
      createSearchRecordInputSchema.safeParse({
        source: 'literature',
        sourceModule: 'm3',
        query: '"methylphenidate" AND adverse',
        runAt: '2026-11-28T14:00:00Z',
        resultsCount: 12,
      }).success,
    ).toBe(true);
    expect(
      createSearchRecordInputSchema.safeParse({
        source: 'google',
        sourceModule: 'm3',
        query: 'x',
        runAt: '2026-11-28T14:00:00Z',
        resultsCount: 0,
      }).success,
    ).toBe(false);
    expect(searchRecordsQuerySchema.parse({ source: 'bdpp,noc' }).source).toEqual(['bdpp', 'noc']);
    expect(m0Api.M0_ROUTES.some((r) => r.path === '/api/v1/m0/search-records')).toBe(true);
  });
});

describe('Submission (INT-02, INT-03) et teneur (M4-00 c)', () => {
  it('valide l’entité commune Submission', () => {
    expect(
      submissionRecordSchema.safeParse({
        id: ID,
        authority: 'HC_SHORTAGES',
        channel: 'portal',
        payloadDocumentVersionIds: [ID],
        status: 'sent',
        sourceModule: 'm4',
        sourceRef: 'shortage:abc',
        deadlineId: ID,
        hcOfficialReceiptAt: '2026-11-28T15:00:00Z',
        deemedReceiptDate: '2026-11-30',
      }).success,
    ).toBe(true);
    expect(
      submissionRecordSchema.safeParse({
        id: ID,
        authority: 'HC_CV',
        channel: 'CESG_WEBTRADER',
        payloadDocumentVersionIds: [],
        status: 'sent',
        sourceModule: 'm1',
        sourceRef: 'x',
      }).success,
    ).toBe(false);
  });

  it('accepte les champs de format du DIN', () => {
    expect(
      referentialViewSchemas.presentation.safeParse({
        id: ID,
        productId: ID,
        strength: '36 mg',
        dinStatus: 'pending',
        unitsPerPack: 100,
        substanceAmountPerUnitMg: 36,
        baseUnit: 'mg',
      }).success,
    ).toBe(true);
  });
});

describe('registre des préfixes (04 §3.1)', () => {
  it('un préfixe = un seul module', () => {
    expect(eventPrefixesOf('m5').sort()).toEqual(['homologation', 'regwatch']);
    expect(eventPrefixesOf('m7')).toHaveLength(6);
    expect(moduleOfEventName('supply.recall.decided')).toBe('m4');
    expect(moduleOfEventName('veille.alert.raised')).toBeUndefined();
    expect(new Set(EVENT_PREFIXES.map((p) => p.prefix)).size).toBe(EVENT_PREFIXES.length);
  });

  it('valide une déclaration d’abonnement', () => {
    expect(
      eventSubscriptionDefSchema.safeParse({
        consumer: 'm4.rsd_from_icsr',
        event: 'icsr.case.special_situation_flagged',
      }).success,
    ).toBe(true);
    expect(
      eventSubscriptionDefSchema.safeParse({ consumer: 'rsd', event: 'icsr.case' }).success,
    ).toBe(false);
  });
});
