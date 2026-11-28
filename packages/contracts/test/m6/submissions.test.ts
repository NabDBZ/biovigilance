/**
 * `POST /api/v1/m6/submissions` (INT-02) et barrière du mode direct (M6 §11.1) : parse valide et
 * invalide des entrées, des réponses et des erreurs. Données synthétiques seulement.
 */
import { describe, expect, it } from 'vitest';
import {
  M6_CHANNELS_BY_AUTHORITY,
  M6_CREATE_SUBMISSION_ROUTE,
  M6_DEFAULT_DELIVERY_MODE,
  M6_DIRECT_MODE_FLAG,
  M6_DIRECT_MODE_GATE_CONDITIONS,
  M6_ERROR_REASONS,
  isChannelAllowedForAuthority,
  m6CreateSubmissionBodySchema,
  m6CreateSubmissionResponseSchema,
  m6ErrorI18nKey,
  m6ErrorResponseSchema,
  m6TransmitPackageResponseSchema,
  m6ChannelConfigViewSchema,
} from '../../src/m6/index.js';
import { ERROR_HTTP_STATUS, SUBMISSION_AUTHORITIES } from '../../src/index.js';

const ID = (n: number) => `01890a5d-ac96-774b-bcce-b3020990${String(n).padStart(4, '0')}`;
const NOW = '2027-03-01T15:00:00.000Z';

const validBody = {
  sourceModule: 'm2',
  sourceRef: 'asr:BIO-ASR-2027-000004:v1',
  sourceEntity: { module: 'm2', type: 'm2_asr', id: ID(9) },
  authority: 'HC_MHPD',
  channelHint: 'CESG_USP',
  documentVersionIds: [ID(1), ID(2)],
  deadlineId: ID(3),
};

const submission = {
  id: ID(10),
  authority: 'HC_MHPD',
  channel: 'CESG_USP',
  payloadDocumentVersionIds: [ID(1), ID(2)],
  status: 'draft',
  sourceModule: 'm2',
  sourceRef: validBody.sourceRef,
  deadlineId: ID(3),
  deliveryMode: 'package',
  currentPackageId: ID(11),
  createdAt: NOW,
  updatedAt: NOW,
};

const pkg = {
  id: ID(11),
  submissionId: ID(10),
  packageVersion: 1,
  status: 'draft',
  totalBytes: 0,
  fileCount: 0,
  createdAt: NOW,
};

const blockedGate = {
  allowed: false,
  missing: ['enrollment_in_production', 'connector_qualified', 'direct_mode_flag'],
};

describe('POST /api/v1/m6/submissions : corps (INT-02)', () => {
  it('accepte une demande valide (M2 → CESG)', () => {
    expect(m6CreateSubmissionBodySchema.parse(validBody)).toMatchObject({ sourceModule: 'm2' });
  });

  it('accepte une demande E2B de M1 avec la signature submitted de M1 (INT-04)', () => {
    const e2b = {
      sourceModule: 'm1',
      sourceRef: `icsr-message:${ID(20)}`,
      authority: 'HC_CV',
      channelHint: 'CVP_AS2',
      documentVersionIds: [ID(21)],
      deadlineId: ID(22),
      icsrMessageId: ID(20),
      submittedSignatureId: ID(23),
    };
    expect(m6CreateSubmissionBodySchema.safeParse(e2b).success).toBe(true);
  });

  it('accepte une demande sans canal ni échéance (modèle CO saisi par RA)', () => {
    const r = m6CreateSubmissionBodySchema.safeParse({
      sourceModule: 'm6',
      sourceRef: 'rep-co:2027-01',
      authority: 'HC_PDD',
      documentVersionIds: [ID(30)],
    });
    expect(r.success).toBe(true);
  });

  it.each([
    ['champ inconnu', { ...validBody, patientName: 'X' }],
    ['module source non autorisé (m3)', { ...validBody, sourceModule: 'm3' }],
    ['autorité refusée (HC_OSIP, DC-M2-01)', { ...validBody, authority: 'HC_OSIP' }],
    ['canal retiré (CESG_WEBTRADER, DC-M6-01)', { ...validBody, channelHint: 'CESG_WEBTRADER' }],
    ['aucune version de document', { ...validBody, documentVersionIds: [] }],
    ['versions en double', { ...validBody, documentVersionIds: [ID(1), ID(1)] }],
    ['identifiant non UUID', { ...validBody, deadlineId: '123' }],
    ['sourceRef en texte libre', { ...validBody, sourceRef: 'Rapport de Mme Tremblay' }],
    ['sourceRef manquant', { ...validBody, sourceRef: undefined }],
    [
      'courriel vers Canada Vigilance (REQ-M6-024)',
      { ...validBody, sourceModule: 'm1', authority: 'HC_CV', channelHint: 'email' },
    ],
    ['signature submitted hors E2B', { ...validBody, submittedSignatureId: ID(5) }],
    [
      'E2B sans icsrMessageId',
      {
        ...validBody,
        sourceModule: 'm1',
        authority: 'HC_CV',
        channelHint: 'CVP_AS2',
        submittedSignatureId: ID(5),
      },
    ],
  ])('refuse : %s', (_label, body) => {
    expect(m6CreateSubmissionBodySchema.safeParse(body).success).toBe(false);
  });
});

describe('POST /api/v1/m6/submissions : réponses et erreurs typées', () => {
  it('201 en mode paquet, barrière non levée exposée', () => {
    const r = m6CreateSubmissionResponseSchema.parse({
      submission,
      package: pkg,
      deliveryMode: 'package',
      directModeGate: blockedGate,
      cutoffDeadlineId: ID(12),
      dossierTaskId: ID(13),
      replayed: false,
    });
    expect(r.deliveryMode).toBe(M6_DEFAULT_DELIVERY_MODE);
  });

  it('refuse un mode direct sans barrière levée, et une barrière incohérente', () => {
    const base = { submission, package: pkg, replayed: false };
    expect(
      m6CreateSubmissionResponseSchema.safeParse({
        ...base,
        deliveryMode: 'direct',
        directModeGate: blockedGate,
      }).success,
    ).toBe(false);
    expect(
      m6CreateSubmissionResponseSchema.safeParse({
        ...base,
        deliveryMode: 'package',
        directModeGate: { allowed: true, missing: ['dual_approval'] },
      }).success,
    ).toBe(false);
    expect(
      m6CreateSubmissionResponseSchema.safeParse({
        ...base,
        deliveryMode: 'direct',
        directModeGate: { allowed: true, missing: [] },
      }).success,
    ).toBe(true);
  });

  it('la route déclare 201, 200 (relecture idempotente) et les erreurs typées', () => {
    const statuses = M6_CREATE_SUBMISSION_ROUTE.responses.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 201, 400, 403, 404, 409]);
    expect(M6_CREATE_SUBMISSION_ROUTE.access).toBe('m6.submission.request');
    expect(M6_CREATE_SUBMISSION_ROUTE.events).toEqual(['submission.request.received']);
  });

  it('erreur IDEMPOTENCY_CONFLICT : code CONFLICT (409), reason typé', () => {
    const body = {
      error: {
        code: 'CONFLICT',
        i18nKey: m6ErrorI18nKey('IDEMPOTENCY_CONFLICT'),
        details: { reason: 'IDEMPOTENCY_CONFLICT', submissionId: ID(10) },
        correlationId: 'req-1',
      },
    };
    expect(m6ErrorResponseSchema.parse(body).error.details.reason).toBe('IDEMPOTENCY_CONFLICT');
    expect(ERROR_HTTP_STATUS[M6_ERROR_REASONS.IDEMPOTENCY_CONFLICT]).toBe(409);
    expect(m6ErrorI18nKey('IDEMPOTENCY_CONFLICT')).toBe('m6.errors.idempotency_conflict');
  });

  it('refuse une erreur dont le code ne correspond pas au motif, ou au motif inconnu', () => {
    const mk = (code: string, reason: string) => ({
      error: { code, i18nKey: 'm6.errors.x', details: { reason }, correlationId: 'c' },
    });
    expect(m6ErrorResponseSchema.safeParse(mk('VALIDATION', 'IDEMPOTENCY_CONFLICT')).success).toBe(
      false,
    );
    expect(m6ErrorResponseSchema.safeParse(mk('CONFLICT', 'UNKNOWN_REASON')).success).toBe(false);
    expect(m6ErrorResponseSchema.safeParse(mk('LOCKED', 'PACKAGE_LOCKED')).success).toBe(true);
  });
});

describe('barrière du mode direct (§11.1) : aucune transmission réelle par défaut', () => {
  it('mode par défaut « package », flag global prudent, conditions listées', () => {
    expect(M6_DEFAULT_DELIVERY_MODE).toBe('package');
    expect(M6_DIRECT_MODE_FLAG).toBe('m6.direct_mode.enabled');
    expect(M6_DIRECT_MODE_GATE_CONDITIONS).toContain('direct_mode_flag');
    expect(M6_DIRECT_MODE_GATE_CONDITIONS).toContain('connector_qualified');
  });

  it('transmission en mode direct refusée par le contrat si la barrière tient', () => {
    const transmission = {
      id: ID(40),
      submissionId: ID(10),
      packageId: ID(11),
      channel: 'CESG_AS2',
      environment: 'production',
      mode: 'direct',
      attempt: 1,
      status: 'queued',
      queuedAt: NOW,
      initiatedById: ID(41),
    };
    expect(
      m6TransmitPackageResponseSchema.safeParse({ transmission, directModeGate: blockedGate })
        .success,
    ).toBe(false);
    expect(
      m6TransmitPackageResponseSchema.safeParse({
        transmission: { ...transmission, mode: 'package', status: 'manual_pending' },
        directModeGate: blockedGate,
      }).success,
    ).toBe(true);
  });

  it('configuration de canal : mode direct impossible sans barrière levée', () => {
    const cfg = {
      id: ID(50),
      channel: 'CESG_AS2',
      authority: 'HC_PDD',
      environment: 'production',
      mode: 'direct',
      enabled: true,
      healthStatus: 'unknown',
      directModeGate: blockedGate,
    };
    expect(m6ChannelConfigViewSchema.safeParse(cfg).success).toBe(false);
    expect(m6ChannelConfigViewSchema.safeParse({ ...cfg, mode: 'package' }).success).toBe(true);
  });

  it('chaque autorité a au moins un canal ; jamais de courriel vers Canada Vigilance', () => {
    for (const a of SUBMISSION_AUTHORITIES)
      expect(M6_CHANNELS_BY_AUTHORITY[a].length).toBeGreaterThan(0);
    expect(isChannelAllowedForAuthority('HC_CV', 'email')).toBe(false);
    expect(isChannelAllowedForAuthority('HC_CV', 'fax')).toBe(true);
  });
});
