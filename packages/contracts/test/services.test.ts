import { describe, expect, it } from 'vitest';
import {
  AUDIT_GENESIS_HASH,
  SafeParam,
  auditEventViewSchema,
  auditQuerySchema,
  buildPackageInputSchema,
  businessDaysFlagKey,
  chainVerificationResultSchema,
  configChangeInputSchema,
  createChallengeInputSchema,
  createDocumentInputSchema,
  createTaskInputSchema,
  dataTransferAuthorizationInputSchema,
  deadlineComputationSchema,
  deadlineRuleDefSchema,
  defineDeadlineRule,
  documentViewSchema,
  holidayExtensionFlagKey,
  referentialUpsertSchemas,
  referentialViewSchemas,
  ruleCodePrefixFor,
  scheduleInputSchema,
  searchIndexInputSchema,
  searchQuerySchema,
  signInputSchema,
  signatureChallengeSchema,
  signatureTargetSchema,
  taskViewSchema,
  type DeadlineRuleDef,
} from '../src/index.js';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const ID2 = '01890a5d-ac96-774b-bcce-b302099a8058';
const HASH = 'ab'.repeat(32);
const ENTITY = { module: 'm1', type: 'icsr_case', id: ID } as const;
const NOW = '2026-11-28T14:05:00Z';

describe('audit', () => {
  it('valide une requête et une vue d’audit', () => {
    expect(auditQuerySchema.safeParse({ module: 'm1', actions: ['update'] }).success).toBe(true);
    expect(auditQuerySchema.safeParse({ actions: ['delete'] }).success).toBe(false);
    const view = {
      id: ID,
      seq: '42',
      at: NOW,
      actor: { id: ID2, displayName: 'Utilisateur synthétique', kind: 'user' },
      action: 'update',
      entity: ENTITY,
      changes: [{ path: 'patient.initials', before: '«masqué»', after: '«masqué»' }],
      reason: 'Correction',
      hash: HASH,
      prevHash: AUDIT_GENESIS_HASH,
    };
    expect(auditEventViewSchema.safeParse(view).success).toBe(true);
    expect(auditEventViewSchema.safeParse({ ...view, seq: 42 }).success).toBe(false);
    expect(
      chainVerificationResultSchema.safeParse({
        ok: false,
        checkedFrom: '1',
        checkedTo: '10',
        firstBrokenSeq: '7',
        anchorsMatched: 0,
      }).success,
    ).toBe(true);
  });
});

describe('esign', () => {
  it('valide la cible, le défi et la preuve', () => {
    expect(
      signatureTargetSchema.safeParse({ kind: 'document_version', documentVersionId: ID }).success,
    ).toBe(true);
    expect(
      signatureTargetSchema.safeParse({
        kind: 'entity_snapshot',
        entity: ENTITY,
        snapshot: { a: 1 },
      }).success,
    ).toBe(true);
    expect(signatureTargetSchema.safeParse({ kind: 'other', id: ID }).success).toBe(false);
    expect(
      createChallengeInputSchema.safeParse({
        target: { kind: 'document_version', documentVersionId: ID },
        meaning: 'approved',
      }).success,
    ).toBe(true);
    expect(
      signatureChallengeSchema.safeParse({
        challengeId: ID,
        targetHash: HASH,
        meaning: 'reviewed',
        statement: { fr: 'J’ai révisé', en: 'I reviewed' },
        expiresAt: NOW,
        reauthUrl: 'https://login.example.test/authorize?prompt=login',
      }).success,
    ).toBe(true);
    expect(signInputSchema.safeParse({ challengeId: ID, idToken: 'aaa.bbb.ccc' }).success).toBe(
      true,
    );
    // Aucun mot de passe : un champ « password » est refusé.
    expect(
      signInputSchema.safeParse({ challengeId: ID, idToken: 'aaa.bbb.ccc', password: 'x' }).success,
    ).toBe(false);
    expect(signInputSchema.safeParse({ challengeId: ID, idToken: 'pas un jwt' }).success).toBe(
      false,
    );
  });
});

describe('deadlines', () => {
  const rule: DeadlineRuleDef = {
    code: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
    version: 1,
    module: 'm1',
    titleKey: 'm1.deadlines.serious_domestic',
    legalBasis: 'RAD C.01.017',
    day0DefinitionKey: 'm1.deadlines.day0',
    computation: { kind: 'calendar_days', days: 15 },
    holidayPolicy: 'none',
    reminders: [{ offset: 'P-5D', to: [{ owner: true }] }],
    escalation: [{ at: 'P0D', to: [{ role: 'pv_head' }] }],
    evidenceKinds: ['submission_ack'],
  };

  it('valide une règle et son préfixe de module', () => {
    expect(defineDeadlineRule(rule)).toBe(rule);
    expect(deadlineRuleDefSchema.safeParse({ ...rule, module: 'm2' }).success).toBe(false);
    expect(deadlineRuleDefSchema.safeParse({ ...rule, code: 'm1_lower' }).success).toBe(false);
    expect(deadlineRuleDefSchema.safeParse({ ...rule, evidenceKinds: [] }).success).toBe(false);
    expect(ruleCodePrefixFor('m0')).toBe('CORE_');
    expect(ruleCodePrefixFor('m7')).toBe('M7_');
  });

  it('valide les formes de calcul', () => {
    expect(deadlineComputationSchema.safeParse({ kind: 'hours', hours: 24 }).success).toBe(true);
    expect(deadlineComputationSchema.safeParse({ kind: 'months', months: 3 }).success).toBe(true);
    expect(
      deadlineComputationSchema.safeParse({
        kind: 'anchor',
        anchor: 'fixed_annual',
        day: 15,
        month: 8,
      }).success,
    ).toBe(true);
    expect(deadlineComputationSchema.safeParse({ kind: 'explicit' }).success).toBe(true);
    expect(deadlineComputationSchema.safeParse({ kind: 'calendar_days', days: 0 }).success).toBe(
      false,
    );
    expect(deadlineComputationSchema.safeParse({ kind: 'weeks', weeks: 2 }).success).toBe(false);
  });

  it('valide une entrée de planification', () => {
    expect(
      scheduleInputSchema.safeParse({ rule: rule.code, entity: ENTITY, day0: '2026-03-01' })
        .success,
    ).toBe(true);
    expect(
      scheduleInputSchema.safeParse({
        rule: rule.code,
        entity: ENTITY,
        day0: '2026-03-01T00:00:00Z',
      }).success,
    ).toBe(false);
  });

  it('nomme les flags prudents du moteur', () => {
    expect(businessDaysFlagKey('M4_X')).toBe('deadlines.business_days.M4_X');
    expect(holidayExtensionFlagKey('M4_X')).toBe('deadlines.holiday_extension.M4_X');
  });
});

describe('documents', () => {
  it('valide la création et la vue', () => {
    expect(
      createDocumentInputSchema.safeParse({
        type: 'sop',
        title: 'PON de test',
        module: 'm0',
        language: 'fr',
        classificationCode: 'QA.SOP',
        source: { kind: 'blank' },
      }).success,
    ).toBe(true);
    expect(
      createDocumentInputSchema.safeParse({
        type: 'memo',
        title: 'x',
        module: 'm0',
        language: 'fr',
        classificationCode: 'x',
        source: { kind: 'blank' },
      }).success,
    ).toBe(false);
    const version = {
      id: ID,
      version: '1.0',
      status: 'signed',
      renditions: [],
      signatures: [],
      steps: [{ order: 1, meaning: 'approved', status: 'signed' }],
    };
    expect(
      documentViewSchema.safeParse({
        id: ID,
        number: 'BIO-SOP-QA-001',
        type: 'sop',
        title: 'PON',
        module: 'm0',
        language: 'fr',
        confidentiality: 'internal',
        classificationCode: 'QA.SOP',
        retentionClass: 'DEFAULT_UNCLASSIFIED',
        legalHold: false,
        lifecycle: 'active',
        currentVersion: version,
        links: [],
      }).success,
    ).toBe(true);
    expect(buildPackageInputSchema.safeParse({ name: 'p', items: [] }).success).toBe(false);
  });
});

describe('tâches, recherche, notifications', () => {
  it('valide une tâche', () => {
    expect(
      createTaskInputSchema.safeParse({ type: 'm1.case.triage', entity: ENTITY }).success,
    ).toBe(true);
    expect(
      taskViewSchema.safeParse({
        id: ID,
        number: 'BIO-TSK-2026-000001',
        type: 'm1.case.triage',
        module: 'm1',
        title: 'Trier',
        entity: ENTITY,
        status: 'open',
        priority: 'high',
      }).success,
    ).toBe(true);
  });

  it('valide une entrée d’index et une requête', () => {
    expect(
      searchIndexInputSchema.safeParse({
        source: ENTITY,
        title: 'Cas',
        body: 'texte sans PII',
        language: 'fr',
        dins: ['99000001'],
        confidentiality: 'confidential',
        requiredPermission: 'm1.case.read',
        urlPath: '/fr/icsr/cases/x',
      }).success,
    ).toBe(true);
    expect(searchQuerySchema.safeParse({ dins: ['123'] }).success).toBe(false);
  });

  it('SafeParam refuse les chaînes libres', () => {
    expect(SafeParam.safeParse({ kind: 'ref', value: 'BIO-ICSR-2028-000123' }).success).toBe(true);
    expect(SafeParam.safeParse({ kind: 'enum', value: 'm1.status.open' }).success).toBe(true);
    expect(SafeParam.safeParse({ kind: 'ref', value: 'Jean Tremblay' }).success).toBe(false);
    expect(SafeParam.safeParse({ kind: 'text', value: 'libre' }).success).toBe(false);
    expect(SafeParam.safeParse({ kind: 'count', value: 3, extra: 'x' }).success).toBe(false);
  });
});

describe('référentiels, paramètres, sécurité', () => {
  it('valide une teneur et refuse un DIN invalide', () => {
    const p = { id: ID, productId: ID2, strength: '36 mg', din: '99000001', dinStatus: 'assigned' };
    expect(referentialViewSchemas.presentation.safeParse(p).success).toBe(true);
    expect(referentialViewSchemas.presentation.safeParse({ ...p, din: '1234' }).success).toBe(
      false,
    );
    const { id: _id, ...create } = p;
    expect(referentialUpsertSchemas.presentation.safeParse(create).success).toBe(true);
  });

  it('valide une demande de changement de configuration', () => {
    expect(
      configChangeInputSchema.safeParse({
        target: { kind: 'flag', key: 'deadlines.business_days.M4_COMPLAINT_TRIAGE_1BD' },
        proposed: true,
        reason: 'Approbation AQ',
      }).success,
    ).toBe(true);
    expect(
      configChangeInputSchema.safeParse({
        target: { kind: 'flag', key: 'x' },
        proposed: 1,
        reason: '',
      }).success,
    ).toBe(false);
  });

  it('valide une autorisation de communication hors Québec', () => {
    expect(
      dataTransferAuthorizationInputSchema.safeParse({
        organizationId: ID,
        destinationCountry: 'IN',
        purpose: 'SDEA',
        efvpDocumentId: ID2,
        agreementDocumentId: ID2,
        validTo: '2028-12-31',
      }).success,
    ).toBe(true);
    expect(
      dataTransferAuthorizationInputSchema.safeParse({
        organizationId: ID,
        destinationCountry: 'India',
        purpose: 'SDEA',
        efvpDocumentId: ID2,
        agreementDocumentId: ID2,
      }).success,
    ).toBe(false);
  });
});
