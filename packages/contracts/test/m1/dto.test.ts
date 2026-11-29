import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import * as m1 from '../../src/m1/index.js';
import { AT, CASE_NO, DAY, ESIGN, HASH, ID, ID2, INTAKE_NO, TERM } from './fixtures.js';

const criterion = { met: true, metAt: AT };
const criteria = {
  reporter: criterion,
  patient: criterion,
  suspectProduct: criterion,
  event: criterion,
};
const reaction = {
  seq: 1,
  verbatim: 'SYNTH nausée',
  verbatimLanguage: 'fre',
  term: TERM,
  seriousHospital: true,
  seriousnessSource: 'reporter',
};
const product = {
  seq: 1,
  role: 'suspect',
  isBiomedProduct: true,
  productPresentationId: ID,
  nameAsReported: 'SYNTH-Méthylphénidate ER',
  substances: [{ name: 'methylphenidate' }],
};
const intakeView = {
  id: ID,
  intakeNumber: INTAKE_NO,
  channel: 'email',
  sourceNature: 'unsolicited',
  status: 'valid',
  receivedAt: AT,
  awarenessPartyOrgId: ID2,
  day0At: AT,
  summaryFree: { masked: true },
  specialSituations: [],
  createdAt: AT,
};
const versionView = {
  id: ID,
  versionNo: 1,
  kind: 'initial',
  status: 'draft',
  latestInfoAt: AT,
  significantNewInfo: false,
  day0At: AT,
  changeSummary: 'Version initiale',
  meddraVersion: '29.1',
  createdById: ID2,
  createdAt: AT,
  reporters: [
    {
      id: ID,
      seq: 1,
      qualification: 'physician',
      isPrimaryForRegulatory: true,
      familyName: { masked: true, kind: 'name' },
    },
  ],
  products: [product],
  reactions: [reaction],
  tests: [],
  causalities: [],
  expectedness: [],
  literatureRefs: [],
  attachments: [],
  flags: [{ situation: 'overdose' }],
  decisions: [],
};
const summary = {
  id: ID,
  caseNumber: CASE_NO,
  safetyReportId: 'CA-BIOMED-2026000123',
  status: 'data_entry',
  currentVersionNo: 1,
  day0At: AT,
  isSerious: true,
  isUnexpectedAnySuspect: false,
  isDomestic: true,
  isControlledSubstance: false,
  productIds: [ID2],
};
const sdea = {
  agreementDocumentId: ID,
  effectiveFrom: AT,
  productIds: [ID2],
  inboundSeriousDays: 2,
  inboundNonSeriousDays: 30,
  outboundSeriousDays: 2,
  outboundNonSeriousDays: 30,
  exchangeFormat: 'e2b_r3',
  literatureOwner: 'biomed',
  foreignCasesScope: 'Avis 4.3',
  reconciliationFrequency: 'monthly',
};
const aggregateCase = {
  caseId: ID,
  versionNo: 1,
  receivedAt: AT,
  day0: DAY,
  country: 'CA',
  sourceType: 'spontaneous',
  sourceNature: 'unsolicited',
  serious: true,
  seriousnessCriteria: ['hospitalization'],
  expectedness: 'expected',
  outcome: 'recovered',
  ageGroup: 'adult',
  sex: 'female',
  pts: [{ ptCode: 10028813, socCode: 10017947, meddraVersion: '29.1' }],
  specialSituations: [],
  suspectPresentationIds: [ID2],
  suspectProductIds: [ID],
  nullified: false,
};

type Case = [name: string, schema: z.ZodTypeAny, valid: unknown, invalid: unknown];

/** Un cas valide et un cas invalide par DTO (entrées et sorties). */
const CASES: Case[] = [
  // Réception
  [
    'intakeCreateDto',
    m1.intakeCreateDtoSchema,
    { channel: 'web_form', receivedAt: AT, summaryFree: 'SYNTH texte' },
    { channel: 'web_form', receivedAt: AT, summaryFree: '' },
  ],
  [
    'intakeCreated',
    m1.intakeCreatedSchema,
    { id: ID, intakeNumber: INTAKE_NO },
    { id: ID, intakeNumber: 'INT-1' },
  ],
  [
    'intakeImportE2bBody',
    m1.intakeImportE2bBodySchema,
    { fileId: ID, partnerId: ID2 },
    { fileId: ID },
  ],
  [
    'intakeImportReport',
    m1.intakeImportReportSchema,
    { intakes: [{ id: ID, intakeNumber: INTAKE_NO }], format: 'R2', messageCount: 1, issues: [] },
    { intakes: [], format: 'R5', messageCount: 1, issues: [] },
  ],
  [
    'intakeImportCiomsBody',
    m1.intakeImportCiomsBodySchema,
    { fileId: ID, receivedAt: AT },
    { fileId: ID, receivedAt: DAY },
  ],
  [
    'intakeListQuery',
    m1.intakeListQuerySchema,
    { status: 'valid,received', limit: '50' },
    { status: 'open' },
  ],
  [
    'intakeView',
    m1.intakeViewSchema,
    intakeView,
    { ...intakeView, summaryFree: { masked: false } },
  ],
  [
    'intakeValidityBody',
    m1.intakeValidityBodySchema,
    { criteria },
    { criteria: { ...criteria, event: { met: true } } },
  ],
  [
    'duplicateCheckResult',
    m1.duplicateCheckResultSchema,
    {
      intakeId: ID,
      candidates: [
        { candidateId: ID, caseId: ID2, caseNumber: CASE_NO, score: 87.5, ruleHits: ['dob_hmac'] },
      ],
    },
    {
      intakeId: ID,
      candidates: [{ candidateId: ID, caseId: ID2, caseNumber: CASE_NO, score: 120, ruleHits: [] }],
    },
  ],
  ['intakeLinkBody', m1.intakeLinkBodySchema, { mode: 'new_case' }, { mode: 'followup' }],
  [
    'intakeLinkResult',
    m1.intakeLinkResultSchema,
    {
      intakeId: ID,
      status: 'linked_new_case',
      caseId: ID2,
      caseNumber: CASE_NO,
      versionNo: 1,
      versionKind: 'initial',
    },
    { intakeId: ID, status: 'linked_new_case', caseId: ID2 },
  ],
  [
    'intakeOutOfScopeBody',
    m1.intakeOutOfScopeBodySchema,
    { exclusionCriterion: 'foreign_db_case', justification: 'Avis 4.3' },
    { exclusionCriterion: 'foreign_db_case', justification: '   ' },
  ],
  // Littérature
  [
    'literatureCaseCreateBody',
    m1.literatureCaseCreateBodySchema,
    {
      m3OutcomeId: ID,
      substanceId: ID2,
      presentationIds: [],
      presumedOwnProduct: false,
      day0: DAY,
      day0Basis: 'search_run_date',
      literatureReference: {
        citation: 'SYNTH A. Titre. J Synth. 2026;1:1-2.',
        doi: '10.1234/synth.1',
        isConferenceAbstract: false,
      },
      primarySourceAuthor: { lastName: 'SYNTH' },
      patientIndex: '1',
      patientDescriptor: 'femme de 40 ans',
      reactionsVerbatim: ['hépatite'],
    },
    {
      m3OutcomeId: ID,
      substanceId: ID2,
      presentationIds: [],
      presumedOwnProduct: false,
      day0: '2026-02-30',
      day0Basis: 'search_run_date',
      literatureReference: { citation: 'x', isConferenceAbstract: false },
      primarySourceAuthor: { lastName: 'SYNTH' },
      patientIndex: '1',
      patientDescriptor: 'x',
      reactionsVerbatim: [],
    },
  ],
  [
    'literatureCaseCreateResult',
    m1.literatureCaseCreateResultSchema,
    { intakeId: ID, intakeNumber: INTAKE_NO, status: 'duplicate_review' },
    { intakeId: ID, intakeNumber: INTAKE_NO, status: 'created' },
  ],
  [
    'literatureCaseCreateBody (descripteurs structurés, décision 2026-11-29b)',
    m1.literatureCaseCreateBodySchema,
    {
      m3OutcomeId: ID,
      substanceId: ID2,
      presentationIds: [],
      presumedOwnProduct: true,
      day0: DAY,
      day0Basis: 'article_receipt',
      literatureReference: { citation: 'SYNTH B. Titre.', isConferenceAbstract: false },
      primarySourceAuthor: { lastName: 'SYNTH' },
      patientIndex: '1',
      patientDescriptor: 'x',
      reactionsVerbatim: ['hépatite'],
      descriptors: { patient: { sex: 'female', ageAtOnset: { value: 40, unit: 'year' } } },
    },
    {
      m3OutcomeId: ID,
      substanceId: ID2,
      presentationIds: [],
      presumedOwnProduct: true,
      day0: DAY,
      day0Basis: 'article_receipt',
      literatureReference: { citation: 'SYNTH B. Titre.', isConferenceAbstract: false },
      primarySourceAuthor: { lastName: 'SYNTH' },
      patientIndex: '1',
      patientDescriptor: 'x',
      reactionsVerbatim: ['hépatite'],
      descriptors: { patient: { initials: 'SY' } },
    },
  ],
  [
    'literatureCaseCreateResult (validity_pending)',
    m1.literatureCaseCreateResultSchema,
    { intakeId: ID, intakeNumber: INTAKE_NO, status: 'validity_pending' },
    { intakeId: ID, intakeNumber: INTAKE_NO, status: 'unknown' },
  ],
  [
    'literatureCaseSearchQuery',
    m1.literatureCaseSearchQuerySchema,
    { pmid: '12345678' },
    { pmid: 'PMID1' },
  ],
  [
    'literatureCaseSearchResult',
    m1.literatureCaseSearchResultSchema,
    [{ caseId: ID, caseNumber: CASE_NO, literaturePatientIndex: '1' }],
    [{ caseId: ID, caseNumber: CASE_NO }],
  ],
  // Cas et versions
  ['caseListQuery', m1.caseListQuerySchema, { status: 'triage', din: '02345678' }, { din: '123' }],
  [
    'caseGetQuery',
    m1.caseGetQuerySchema,
    { version: '2', unmask: 'medical_review' },
    { unmask: 'motif libre' },
  ],
  ['caseSummary', m1.caseSummarySchema, summary, { ...summary, status: 'open' }],
  [
    'caseListResult',
    m1.caseListResultSchema,
    {
      items: [
        {
          id: ID,
          caseNumber: CASE_NO,
          safetyReportId: 'CA-BIOMED-2026000123',
          status: 'triage',
          isSerious: true,
          isDomestic: true,
          reportType: 'spontaneous',
          day0At: AT,
          initialReceiptAt: AT,
          occurrenceCountry: 'CA',
          nextAction: 'confirm_triage',
          ownerRole: 'pv_specialist',
          updatedAt: AT,
          deadline: null,
        },
      ],
    },
    { items: [{ id: ID }] },
  ],
  [
    'causalityAssessBody',
    m1.causalityAssessBodySchema,
    {
      causalities: [
        { productSeq: 1, reactionSeq: 1, source: 'company', method: 'who_umc', whoUmc: 'possible' },
      ],
    },
    { causalities: [{ productSeq: 1, reactionSeq: 1, source: 'company', whoUmc: 'maybe' }] },
  ],
  [
    'caseDeadlineSummary',
    m1.caseDeadlineSummarySchema,
    { id: ID, rule: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D', dueAt: AT, status: 'open' },
    { id: ID, rule: 'X', dueAt: AT, status: 'late' },
  ],
  ['messageListQuery', m1.messageListQuerySchema, { status: 'sent', limit: '20' }, { x: 1 }],
  ['messageListResult', m1.messageListResultSchema, { items: [] }, { items: [{ id: ID }] }],
  [
    'caseView',
    m1.caseViewSchema,
    {
      ...summary,
      worldwideUid: 'CA-BIOMED-2026000123',
      firstSender: 2,
      reportType: 'spontaneous',
      sourceNature: 'unsolicited',
      initialReceiptAt: AT,
      createdAt: AT,
      version: versionView,
      versions: [{ versionNo: 1, kind: 'initial', status: 'draft' }],
      unmasked: false,
    },
    { ...summary, firstSender: 3 },
  ],
  [
    'caseVersionView',
    m1.caseVersionViewSchema,
    versionView,
    { ...versionView, reporters: [{ seq: 1 }] },
  ],
  [
    'caseVersionPatchBody',
    m1.caseVersionPatchBodySchema,
    {
      sections: {
        reporters: [
          { seq: 1, qualification: 'consumer', isPrimaryForRegulatory: true, givenName: 'SYNTH' },
        ],
        patient: { sex: 'female', initials: 'SY', ageAtOnset: { value: 40, unit: 'year' } },
        products: [{ ...product, dosages: [{ batchLot: 'SYNTH-LOT-01', startDate: '2026-11' }] }],
        reactions: [reaction],
        narrative: { narrativeEn: 'SYNTH narrative' },
      },
    },
    { sections: { patient: { sex: 'female', ssn: '000' } } },
  ],
  [
    'caseVersionPatchResult',
    m1.caseVersionPatchResultSchema,
    { caseId: ID, versionNo: 1, changedSections: ['D'] },
    { caseId: ID, versionNo: 1, changedSections: ['X'] },
  ],
  [
    'caseVersionCreateBody',
    m1.caseVersionCreateBodySchema,
    {
      kind: 'followup',
      significantNewInfo: true,
      latestInfoAt: AT,
      changeSummary: 'Décès rapporté',
    },
    { kind: 'amendment', significantNewInfo: true, latestInfoAt: AT, changeSummary: 'Correction' },
  ],
  ['caseTransitionBody', m1.caseTransitionBodySchema, { to: 'coding' }, { to: 'coding', by: ID }],
  [
    'caseTransitionResult',
    m1.caseTransitionResultSchema,
    { caseId: ID, versionNo: 1, from: 'data_entry', to: 'coding', versionStatus: 'draft' },
    { caseId: ID, versionNo: 1, from: 'data_entry', to: 'coding' },
  ],
  [
    'caseTriageBody',
    m1.caseTriageBodySchema,
    {
      reactionSeriousness: [
        {
          reactionSeq: 1,
          seriousDeath: false,
          seriousLifeThreat: false,
          seriousHospital: true,
          seriousDisability: false,
          seriousCongenital: false,
          seriousOtherMedical: false,
          seriousnessSource: 'reporter',
        },
      ],
      expectedness: [
        { productSeq: 1, reactionSeq: 1, rsiId: ID, systemProposal: true, expected: true },
      ],
      isDomestic: true,
      sourceNature: 'unsolicited',
      specialSituations: [],
    },
    {
      reactionSeriousness: [],
      expectedness: [
        { productSeq: 1, reactionSeq: 1, rsiId: ID, systemProposal: true, expected: false },
      ],
      isDomestic: true,
      sourceNature: 'unsolicited',
      specialSituations: [],
    },
  ],
  [
    'caseTriageResult',
    m1.caseTriageResultSchema,
    {
      caseId: ID,
      versionNo: 1,
      isSerious: true,
      isUnexpected: false,
      isDomestic: true,
      decisions: [],
      ruleCodes: ['M1_HC_SERIOUS_DOMESTIC_ADR_15D'],
    },
    {
      caseId: ID,
      versionNo: 1,
      isSerious: true,
      isUnexpected: false,
      isDomestic: true,
      decisions: [],
      ruleCodes: ['CORE_SIGNATURE_STEP'],
    },
  ],
  [
    'causalityPutBody',
    m1.causalityPutBodySchema,
    {
      causalities: [
        {
          productSeq: 1,
          reactionSeq: 1,
          source: 'company',
          method: 'who_umc',
          result: 'possible',
          reasonablePossibility: true,
        },
      ],
    },
    {
      causalities: [
        {
          productSeq: 1,
          reactionSeq: 1,
          source: 'company',
          method: 'bayes',
          result: 'possible',
          reasonablePossibility: true,
        },
      ],
    },
  ],
  ['narrativeDraft', m1.narrativeDraftSchema, { narrativeEn: 'SYNTH' }, { narrativeEn: 1 }],
  [
    'caseSignChallengeBody',
    m1.caseSignChallengeBodySchema,
    { meaning: 'reviewed' },
    { meaning: 'submitted' },
  ],
  [
    'caseSignBody',
    m1.caseSignBodySchema,
    { meaning: 'approved', esign: ESIGN },
    { meaning: 'approved', esign: { challengeId: ID, password: 'x' } },
  ],
  [
    'caseSignResult',
    m1.caseSignResultSchema,
    { signatureId: ID, caseId: ID2, versionNo: 1, locked: true, snapshotSha256: HASH },
    { signatureId: ID, caseId: ID2, versionNo: 1 },
  ],
  [
    'caseNullifyBody',
    m1.caseNullifyBodySchema,
    { reasonCode: 'duplicate', reason: 'Doublon confirmé', masterCaseId: ID2, esign: ESIGN },
    { reasonCode: 'duplicate', reason: 'Doublon confirmé', esign: ESIGN },
  ],
  [
    'caseNullifyResult',
    m1.caseNullifyResultSchema,
    { caseId: ID, versionNo: 3, signatureId: ID2 },
    { caseId: ID, versionNo: 3 },
  ],
  // Messages et signatures
  [
    'messageGenerateBody',
    m1.messageGenerateBodySchema,
    { destination: 'HC_CV' },
    { destination: 'LICENSOR' },
  ],
  [
    'messageView',
    m1.messageViewSchema,
    {
      id: ID,
      caseId: ID2,
      caseNumber: CASE_NO,
      versionNo: 1,
      destination: 'HC_CV',
      format: 'R2',
      profile: 'hc-cv-r2@draft',
      batchNumber: 'SYNTH-B-1',
      messageNumber: 'SYNTH-M-1',
      senderId: 'BIOMED',
      receiverId: 'HC',
      reportKind: 'initial',
      ruleResults: [{ ruleId: 'xsd', severity: 'info', path: '/', message: 'OK' }],
      errorCount: 0,
      status: 'valid',
      generatedById: ID,
      generatedAt: AT,
      acks: [],
    },
    { id: ID, status: 'valid' },
  ],
  ['messageSubmitBody', m1.messageSubmitBodySchema, { esign: ESIGN }, {}],
  [
    'messageSubmitResult',
    m1.messageSubmitResultSchema,
    { submissionId: ID, signatureId: ID2 },
    { submissionId: ID },
  ],
  [
    'nullifySignChallengeBody',
    m1.nullifySignChallengeBodySchema,
    { reasonCode: 'erroneous' },
    { reasonCode: 'other_reason' },
  ],
  [
    'signChallengeResult',
    m1.m1SignChallengeResultSchema,
    {
      challengeId: ID,
      targetHash: HASH,
      meaning: 'submitted',
      statement: { fr: 'Je soumets', en: 'I submit' },
      expiresAt: AT,
      reauthUrl: 'https://login.example.invalid/authorize',
    },
    { challengeId: ID },
  ],
  // Suivis et doublons
  [
    'followUpCreateBody',
    m1.followUpCreateBodySchema,
    { channel: 'email', templateKey: 'hcp_followup', questionCodes: ['outcome'], language: 'fr' },
    { channel: 'pigeon', templateKey: 'hcp_followup', questionCodes: [], language: 'fr' },
  ],
  [
    'followUpView',
    m1.followUpViewSchema,
    {
      id: ID,
      caseId: ID2,
      attemptNo: 1,
      channel: 'email',
      questionCodes: ['outcome'],
      plannedAt: AT,
      status: 'planned',
    },
    {
      id: ID,
      caseId: ID2,
      attemptNo: 1,
      channel: 'email',
      questionCodes: [],
      plannedAt: AT,
      status: 'pending',
    },
  ],
  [
    'followUpUpdateBody',
    m1.followUpUpdateBodySchema,
    { status: 'answered', at: AT },
    { status: 'closed', at: AT },
  ],
  [
    'duplicateListQuery',
    m1.duplicateListQuerySchema,
    { decision: 'pending' },
    { decision: 'maybe' },
  ],
  [
    'duplicateCandidateView',
    m1.duplicateCandidateViewSchema,
    { id: ID, caseBId: ID2, score: 90, ruleHits: ['pt_match'], decision: 'pending' },
    {
      id: ID,
      caseBId: ID2,
      score: 90,
      ruleHits: ['pt_match'],
      decision: 'pending',
      patientName: 'x',
    },
  ],
  [
    'duplicateDecisionBody',
    m1.duplicateDecisionBodySchema,
    { decision: 'not_duplicate', rationale: 'Patients différents' },
    { decision: 'duplicate', rationale: 'Même patient' },
  ],
  // RSI et MedDRA
  ['rsiListQuery', m1.rsiListQuerySchema, { productId: ID }, { productId: 'p1' }],
  [
    'rsiCreateBody',
    m1.rsiCreateBodySchema,
    {
      productId: ID,
      documentVersionId: ID2,
      effectiveFrom: AT,
      meddraVersion: '29.1',
      terms: [{ ptCode: 10028813 }],
    },
    {
      productId: ID,
      documentVersionId: ID2,
      effectiveFrom: AT,
      meddraVersion: '29.1',
      terms: [{ ptCode: 123 }],
    },
  ],
  [
    'rsiTermsPutBody',
    m1.rsiTermsPutBodySchema,
    { terms: [] },
    { terms: [{ ptCode: 10028813, extra: 1 }] },
  ],
  ['rsiActivateBody', m1.rsiActivateBodySchema, { esign: ESIGN }, { esign: {} }],
  [
    'rsiView',
    m1.rsiViewSchema,
    {
      id: ID,
      productId: ID2,
      documentVersionId: ID,
      effectiveFrom: AT,
      meddraVersion: '29.1',
      terms: [],
    },
    { id: ID, productId: ID2, effectiveFrom: AT, meddraVersion: '29.1', terms: [] },
  ],
  ['meddraSearchQuery', m1.meddraSearchQuerySchema, { q: 'nausée', lang: 'fr' }, { q: 'n' }],
  [
    'meddraSearchHit',
    m1.meddraSearchHitSchema,
    {
      version: '29.1',
      lltCode: 10028813,
      lltName: 'Nausea',
      current: true,
      ptCode: 10028813,
      ptName: 'Nausea',
      primarySocCode: 10017947,
      primarySocName: 'GI',
    },
    { version: '29.1', lltCode: 10028813, lltName: 'Nausea' },
  ],
  [
    'meddraVersionLoadBody',
    m1.meddraVersionLoadBodySchema,
    { version: '29.1', fileIds: [ID], languages: ['en', 'fr'], releasedAt: '2026-09-01' },
    { version: '29.1', fileIds: [], languages: ['en'], releasedAt: '2026-09-01' },
  ],
  [
    'meddraVersionView',
    m1.meddraVersionViewSchema,
    {
      version: '29.1',
      languages: ['en'],
      releasedAt: '2026-09-01',
      loadedAt: AT,
      filesSha256: [HASH],
      active: false,
    },
    {
      version: '29.1',
      languages: ['de'],
      releasedAt: '2026-09-01',
      loadedAt: AT,
      filesSha256: [],
      active: false,
    },
  ],
  [
    'meddraActivateBody',
    m1.meddraActivateBodySchema,
    { esign: ESIGN },
    { esign: ESIGN, force: true },
  ],
  [
    'meddraActivationResult',
    m1.meddraActivationResultSchema,
    {
      version: '29.1',
      previousVersion: '29.0',
      impact: { nonCurrentLltCount: 3, affectedOpenCaseCount: 2, affectedRsiCount: 1 },
    },
    {
      version: '29.1',
      impact: { nonCurrentLltCount: -1, affectedOpenCaseCount: 0, affectedRsiCount: 0 },
    },
  ],
  // Partenaires
  [
    'sdeaTermsPutBody',
    m1.sdeaTermsPutBodySchema,
    { terms: sdea, esign: ESIGN },
    { terms: { ...sdea, hcSubmitter: 'partner' }, esign: ESIGN },
  ],
  [
    'sdeaTermsSignChallengeBody',
    m1.sdeaTermsSignChallengeBodySchema,
    { terms: sdea },
    { terms: { ...sdea, outboundSeriousDays: 0 } },
  ],
  [
    'sdeaTermsView',
    m1.sdeaTermsViewSchema,
    { ...sdea, id: ID, partnerId: ID2 },
    { ...sdea, id: ID },
  ],
  [
    'partnerExchangeCreateBody',
    m1.partnerExchangeCreateBodySchema,
    { partnerId: ID, direction: 'outbound', method: 'e2b' },
    { partnerId: ID, direction: 'outbound', method: 'fax' },
  ],
  [
    'partnerExchangeView',
    m1.partnerExchangeViewSchema,
    {
      id: ID,
      partnerId: ID2,
      caseId: ID,
      direction: 'inbound',
      method: 'secure_email',
      lateDays: 1,
    },
    { id: ID, partnerId: ID2, caseId: ID, direction: 'inbound' },
  ],
  [
    'reconciliationCreateBody',
    m1.reconciliationCreateBodySchema,
    { periodStart: '2026-10-01', periodEnd: '2026-10-31', partnerListFileId: ID },
    { periodStart: '2026-10-31', periodEnd: '2026-10-01', partnerListFileId: ID },
  ],
  [
    'reconciliationResult',
    m1.reconciliationResultSchema,
    {
      id: ID,
      partnerId: ID2,
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      biomedCount: 4,
      partnerCount: 5,
      discrepancies: [{ partnerCaseNo: 'SYNTH-P-9', issue: 'missing_at_biomed' }],
      status: 'open',
    },
    {
      id: ID,
      partnerId: ID2,
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      biomedCount: 4,
      partnerCount: 5,
      discrepancies: [{ issue: 'unknown' }],
      status: 'open',
    },
  ],
  [
    'ackReconciliation',
    m1.ackReconciliationSchema,
    {
      submissionId: ID,
      icsrMessageId: ID2,
      ackFileId: ID,
      batchCode: 'AA',
      messageCode: 'CA',
      hcOfficialReceiptAt: AT,
    },
    { submissionId: ID, icsrMessageId: ID2, ackFileId: ID, batchCode: 'OK' },
  ],
  // Éléments des vues
  [
    'reporterView',
    m1.reporterViewSchema,
    {
      id: ID,
      seq: 1,
      qualification: 'pharmacist',
      isPrimaryForRegulatory: false,
      email: { masked: true, kind: 'contact' },
    },
    {
      id: ID,
      seq: 1,
      qualification: 'pharmacist',
      isPrimaryForRegulatory: false,
      email: { masked: false },
    },
  ],
  [
    'patientView',
    m1.patientViewSchema,
    { id: ID, sex: 'unknown', initials: { masked: true, kind: 'initials' } },
    { id: ID, sex: 'other' },
  ],
  [
    'testResult',
    m1.testResultSchema,
    { testDate: '2026-11-02', resultValue: '7.2' },
    { testDate: '02/11/2026' },
  ],
  [
    'validationRuleResult',
    m1.validationRuleResultSchema,
    {
      ruleId: 'HC-CV-012',
      severity: 'error',
      path: '/ichicsr/safetyreport',
      message: 'élément requis',
    },
    { ruleId: 'HC-CV-012', severity: 'fatal', path: '/', message: 'x' },
  ],
  [
    'ackView',
    m1.ackViewSchema,
    {
      id: ID,
      receivedAt: AT,
      batchCode: 'AE',
      messageCode: 'CR',
      errorCount: 2,
      reconciled: true,
      ackAttachmentId: ID2,
    },
    { id: ID, receivedAt: AT, batchCode: 'AE', errorCount: 2, reconciled: true },
  ],
  [
    'm1FlagView',
    m1.m1FlagViewSchema,
    { key: 'm1.unknown_country_is_domestic', value: true, prudentDefault: true, isDefault: true },
    {
      key: 'm1.unknown_country_is_domestic',
      value: { on: true },
      prudentDefault: true,
      isDefault: true,
    },
  ],
  // Agrégats et restitution
  [
    'aggregateCasesQuery',
    m1.aggregateCasesQuerySchema,
    { substanceId: ID, receivedFrom: '2026-01-01', receivedTo: '2026-12-31', asOf: AT },
    { receivedFrom: '2026-01-01', receivedTo: '2026-12-31' },
  ],
  [
    'aggregateCase',
    m1.aggregateCaseSchema,
    aggregateCase,
    { ...aggregateCase, patientInitials: 'SY' },
  ],
  [
    'aggregateCasesResponse',
    m1.aggregateCasesResponseSchema,
    {
      asOf: AT,
      receivedFrom: '2026-01-01',
      receivedTo: '2026-12-31',
      items: [aggregateCase],
      total: 1,
    },
    {
      asOf: AT,
      receivedFrom: '2026-01-01',
      receivedTo: '2026-12-31',
      items: [{ caseId: ID }],
      total: 1,
    },
  ],
  [
    'annualSummaryQuery',
    m1.annualSummaryQuerySchema,
    { from: '2026-01-01', to: '2026-12-31' },
    { from: '2026-01-01' },
  ],
  [
    'annualSummary',
    m1.annualSummarySchema,
    {
      from: '2026-01-01',
      to: '2026-12-31',
      asOf: AT,
      total: 1,
      byProduct: [{ key: ID, count: 1 }],
      byPresentation: [],
      bySeriousness: [{ key: 'serious', count: 1 }],
      byExpectedness: [],
      bySource: [],
      byCountry: [{ key: 'CA', count: 1 }],
      bySoc: [],
      byPt: [],
      bySpecialSituation: [],
    },
    { from: '2026-01-01', to: '2026-12-31', asOf: AT, total: -1 },
  ],
  [
    'complianceDashboardQuery',
    m1.complianceDashboardQuerySchema,
    { from: '2026-01-01', to: '2026-12-31', groupBy: 'rule' },
    { from: '2026-01-01', to: '2026-12-31', groupBy: 'patient' },
  ],
  [
    'complianceDashboard',
    m1.complianceDashboardSchema,
    {
      from: '2026-01-01',
      to: '2026-12-31',
      groupBy: 'month',
      targetOnTimeRate: 0.95,
      groups: [{ key: '2026-01', reportable: 2, submittedOnTime: 2, onTimeRate: 1, late: 0 }],
      lateCauses: [],
      dueSoon: { atJ5: 0, atJ2: 1 },
      partnerTimeliness: [],
      openFollowUps: 3,
      pregnanciesInFollowUp: 0,
      volumeByChannel: [{ channel: 'email', count: 4 }],
      controlledSubstanceCases: 0,
      specialSituations: [],
      byRule: [{ ruleCode: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D', count: 2 }],
    },
    { from: '2026-01-01', to: '2026-12-31', groupBy: 'month', targetOnTimeRate: 1.5 },
  ],
  ['ciomsExportQuery', m1.ciomsExportQuerySchema, { lang: 'en' }, { lang: 'de' }],
  [
    'lineListingQuery',
    m1.lineListingQuerySchema,
    { from: '2026-01-01', to: '2026-12-31', format: 'pdfa' },
    { from: '2026-01-01', to: '2026-12-31', format: 'xlsx' },
  ],
  [
    'exportResult',
    m1.exportResultSchema,
    { exportId: ID, fileId: ID2, format: 'csv', fileSha256: HASH },
    { exportId: ID, fileId: ID2, format: 'csv', fileSha256: 'x' },
  ],
  [
    'm1FlagsResponse',
    m1.m1FlagsResponseSchema,
    { flags: [{ key: 'm1.hc_cv_format', value: 'R2', prudentDefault: 'R2', isDefault: true }] },
    { flags: [{ key: 'HC_CV_FORMAT', value: 'R2', prudentDefault: 'R2', isDefault: true }] },
  ],
];

describe('DTO de l’API M1 : parse valide et invalide', () => {
  for (const [name, schema, valid, invalid] of CASES) {
    it(name, () => {
      const ok = schema.safeParse(valid);
      expect(ok.success, ok.success ? '' : JSON.stringify(ok.error.issues)).toBe(true);
      expect(schema.safeParse(invalid).success).toBe(false);
    });
  }

  it('chaque schéma exporté `…Schema` de M1 (hors énumérations et primitives) est testé', () => {
    const tested = new Set(CASES.map((c) => c[1]));
    const untested = Object.entries(m1)
      .filter(
        ([k, v]) =>
          k.endsWith('Schema') &&
          typeof v === 'object' &&
          v !== null &&
          'safeParse' in v &&
          /(Body|Query|View|Result|Response|Dto|Created|Report|Hit|Summary|Dashboard|Draft|Case|Reconciliation)Schema$/.test(
            k,
          ),
      )
      .filter(([, v]) => !tested.has(v as z.ZodTypeAny))
      .map(([k]) => k);
    expect(untested).toEqual([]);
  });
});

describe('marquage PII', () => {
  it('les entrées et sorties portant des PII sont marquées', () => {
    expect(m1.collectPiiPaths(m1.intakeCreateDtoSchema)).toEqual(['$.summaryFree']);
    expect(m1.collectPiiPaths(m1.literatureCaseCreateBodySchema)).toEqual([
      '$.primarySourceAuthor.lastName',
      '$.primarySourceAuthor.firstName',
      '$.primarySourceAuthor.contact',
      '$.patientDescriptor',
    ]);
    const versionPii = m1.collectPiiPaths(m1.caseVersionViewSchema);
    expect(versionPii).toContain('$.reporters[].familyName');
    expect(versionPii).toContain('$.patient.birthDate');
  });

  it('l’API agrégée, la recherche par publication et les vues sans PII n’en contiennent aucune', () => {
    for (const schema of [
      m1.aggregateCasesResponseSchema,
      m1.literatureCaseSearchResultSchema,
      m1.caseSummarySchema,
      m1.messageViewSchema,
      m1.duplicateCandidateViewSchema,
      m1.complianceDashboardSchema,
      m1.annualSummarySchema,
    ]) {
      expect(m1.collectPiiPaths(schema)).toEqual([]);
    }
  });

  it('les entrées de l’API agrégée et ses lignes respectent la règle « pas de PII » des événements', async () => {
    const { inspectEventPayloadSchema } = await import('../../src/index.js');
    expect(inspectEventPayloadSchema(m1.aggregateCaseSchema)).toEqual([]);
  });

  it('une valeur PII masquée est renvoyée par défaut', () => {
    const view = m1.intakeViewSchema.parse(intakeView);
    expect(view.summaryFree).toEqual({ masked: true });
  });
});
