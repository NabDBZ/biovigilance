import { describe, expect, it } from 'vitest';
import {
  EVENT_REGISTRY,
  inspectEventPayloadSchema,
  parseEventEnvelope,
  type EventDef,
} from '../../src/index.js';
import {
  M1_EVENTS,
  M1_REPLACED_EVENTS,
  collectPiiPaths,
  type IcsrEventName,
} from '../../src/m1/index.js';
import { AT, CASE_NO, DAY, HASH, ID, ID2 } from './fixtures.js';

/** Charge utile valide et charge utile invalide, pour chaque événement `icsr.*`. */
const SAMPLES: Record<IcsrEventName, { valid: unknown; invalid: unknown }> = {
  'icsr.intake.received': {
    valid: { intakeId: ID, channel: 'web_form', receivedAt: AT, awarenessPartyOrgId: ID2 },
    invalid: { intakeId: ID, channel: 'fax', receivedAt: AT, awarenessPartyOrgId: ID2 },
  },
  'icsr.intake.validated': {
    valid: { intakeId: ID, day0At: AT },
    invalid: { intakeId: ID, day0At: DAY },
  },
  'icsr.intake.excluded': {
    valid: { intakeId: ID, exclusionCriterion: 'not_biomed_product' },
    invalid: { intakeId: ID, exclusionCriterion: 'Texte libre' },
  },
  'icsr.case.created': {
    valid: {
      caseId: ID,
      caseNumber: CASE_NO,
      productIds: [ID2],
      day0At: AT,
      isControlledSubstance: false,
      sourceRef: { module: 'm3', type: 'screening_outcome', id: ID2 },
    },
    invalid: {
      caseId: ID,
      caseNumber: 'ICSR-1',
      productIds: [],
      day0At: AT,
      isControlledSubstance: false,
    },
  },
  'icsr.case.updated': {
    valid: { caseId: ID, versionNo: 1, changedSections: ['D', 'E'] },
    invalid: { caseId: ID, versionNo: 0 },
  },
  'icsr.case.version_created': {
    valid: { caseId: ID, versionNo: 2 },
    invalid: { caseId: ID, versionNo: 2, changedSections: ['Z'] },
  },
  'icsr.case.status_changed': {
    valid: { caseId: ID, versionNo: 1, from: 'triage', to: 'medical_review' },
    invalid: { caseId: ID, versionNo: 1, from: 'triage', to: 'archived' },
  },
  'icsr.case.triaged': {
    valid: {
      caseId: ID,
      versionNo: 1,
      isSerious: true,
      isUnexpected: false,
      isDomestic: true,
      ruleCodes: ['M1_HC_SERIOUS_DOMESTIC_ADR_15D'],
    },
    invalid: {
      caseId: ID,
      versionNo: 1,
      isSerious: true,
      isUnexpected: false,
      isDomestic: true,
      ruleCodes: ['M2_HC_FOREIGN_ACTION_72H'],
    },
  },
  'icsr.case.followup_received': {
    valid: { caseId: ID, versionNo: 2, significantNewInfo: true, day0At: AT },
    invalid: { caseId: ID, versionNo: 2 },
  },
  'icsr.case.version_locked': {
    valid: {
      caseId: ID,
      versionNo: 1,
      snapshotSha256: HASH,
      meddraVersion: '29.1',
      productIds: [ID2],
      ptCodes: [10019211],
    },
    invalid: {
      caseId: ID,
      versionNo: 1,
      snapshotSha256: 'abc',
      meddraVersion: '29.1',
      productIds: [],
      ptCodes: [],
    },
  },
  'icsr.case.special_situation_flagged': {
    valid: {
      intakeId: ID,
      intakeReceivedAt: AT,
      awarenessPartyOrgId: ID2,
      situations: ['diversion'],
      substanceIds: [ID2],
      rsdSchedules: ['annex1_narcotic'],
      batchLots: ['SYNTH-LOT-01'],
    },
    invalid: {
      intakeId: ID,
      intakeReceivedAt: AT,
      awarenessPartyOrgId: ID2,
      situations: [],
      substanceIds: [],
      rsdSchedules: [],
      batchLots: [],
    },
  },
  'icsr.case.quality_issue_flagged': {
    valid: {
      caseId: ID,
      productPresentationId: ID2,
      batchLot: 'SYNTH-LOT-01',
      situation: 'counterfeit',
    },
    invalid: {
      caseId: ID,
      productPresentationId: ID2,
      batchLot: 'SYNTH-LOT-01',
      situation: 'overdose',
    },
  },
  'icsr.case.submitted': {
    valid: {
      caseId: ID,
      versionNo: 1,
      messageId: ID2,
      submissionId: ID2,
      sentAt: AT,
      ruleCode: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
      dueAt: AT,
    },
    invalid: { caseId: ID, versionNo: 1, messageId: ID2, submissionId: ID2, sentAt: AT },
  },
  'icsr.case.nullification_requested': {
    valid: { caseId: ID, masterCaseId: ID2, reasonCode: 'duplicate' },
    invalid: { caseId: ID, reasonCode: '' },
  },
  'icsr.case.nullified': {
    valid: { caseId: ID, reasonCode: 'erroneous' },
    invalid: { caseId: 'x', reasonCode: 'erroneous' },
  },
  'icsr.case.duplicate_confirmed': {
    valid: { masterCaseId: ID, duplicateCaseId: ID2 },
    invalid: { masterCaseId: ID },
  },
  'icsr.followup.requested': {
    valid: { caseId: ID, attemptNo: 1, status: 'sent' },
    invalid: { caseId: ID, attemptNo: 0, status: 'sent' },
  },
  'icsr.followup.closed': {
    valid: { caseId: ID, attemptNo: 3, status: 'closed' },
    invalid: { caseId: ID, attemptNo: 3, status: 'done' },
  },
  'icsr.message.generated': {
    valid: { messageId: ID, caseId: ID2, format: 'R3', profile: 'ich-r3@1.11', errorCount: 0 },
    invalid: { messageId: ID, caseId: ID2, format: 'R4', profile: 'ich-r3@1.11', errorCount: 0 },
  },
  'icsr.message.validated': {
    valid: { messageId: ID, caseId: ID2, format: 'R2', profile: 'hc-cv-r2@draft', errorCount: 0 },
    invalid: {
      messageId: ID,
      caseId: ID2,
      format: 'R2',
      profile: 'hc-cv-r2@draft',
      errorCount: -1,
    },
  },
  'icsr.message.validation_failed': {
    valid: { messageId: ID, caseId: ID2, format: 'R3', profile: 'ich-r3@1.11', errorCount: 4 },
    invalid: { messageId: ID, caseId: ID2, format: 'R3', profile: 'ICH R3', errorCount: 4 },
  },
  'icsr.message.submission_requested': {
    valid: {
      messageId: ID,
      caseId: ID2,
      destination: 'HC_CV',
      attachmentId: ID2,
      sha256: HASH,
      submissionId: ID,
    },
    invalid: {
      messageId: ID,
      caseId: ID2,
      destination: 'FDA',
      attachmentId: ID2,
      sha256: HASH,
      submissionId: ID,
    },
  },
  'icsr.message.acknowledged': {
    valid: { messageId: ID, batchCode: 'AA', messageCode: 'CA', receiverLocalNo: 'SYNTH-AER-1' },
    invalid: { messageId: ID, batchCode: 'AA' },
  },
  'icsr.message.rejected': {
    valid: { messageId: ID, batchCode: 'AR', errorCount: 1 },
    invalid: { messageId: ID, batchCode: 'XX', errorCount: 1 },
  },
  'icsr.partner_exchange.sent': {
    valid: { caseId: ID, partnerId: ID2, direction: 'outbound', dueAt: AT, exchangedAt: AT },
    invalid: { caseId: ID, partnerId: ID2, direction: 'sideways', exchangedAt: AT },
  },
  'icsr.reconciliation.completed': {
    valid: { partnerId: ID, period: { from: '2026-10-01', to: '2026-10-31' }, discrepancyCount: 2 },
    invalid: { partnerId: ID, period: '2026-10', discrepancyCount: 2 },
  },
  'icsr.meddra_version.activated': {
    valid: { version: '29.1', previousVersion: '29.0' },
    invalid: { version: 'v29' },
  },
  'icsr.rsi.activated': {
    valid: { productId: ID, rsiId: ID2, effectiveFrom: AT },
    invalid: { productId: ID, rsiId: ID2 },
  },
};

describe('événements icsr.* (M1 §8, registre 04 §3.3)', () => {
  it('couvrent le registre, hormis les événements remplacés', () => {
    const declared = M1_EVENTS.map((e) => e.name).sort();
    const registered = EVENT_REGISTRY.filter((e) => e.emitter === 'm1')
      .map((e) => e.name)
      .filter((n) => !(M1_REPLACED_EVENTS as readonly string[]).includes(n))
      .sort();
    expect(declared).toEqual(registered);
    expect(declared).toHaveLength(28);
    expect(Object.keys(SAMPLES).sort()).toEqual(declared);
  });

  it('charges utiles strictes, sans champ PII, type ouvert ni champ marqué PII', () => {
    for (const def of M1_EVENTS) {
      expect(def.owner).toBe('m1');
      expect(def.schemaVersion).toBe(1);
      expect(inspectEventPayloadSchema(def.payload), def.name).toEqual([]);
      expect(collectPiiPaths(def.payload), def.name).toEqual([]);
    }
  });

  for (const def of M1_EVENTS) {
    const sample = SAMPLES[def.name];
    it(`${def.name} : accepte une charge valide, refuse une charge invalide ou étendue`, () => {
      expect(def.payload.safeParse(sample.valid).success).toBe(true);
      expect(def.payload.safeParse(sample.invalid).success).toBe(false);
      const extended = { ...(sample.valid as object), patientInitials: 'SY' };
      expect(def.payload.safeParse(extended).success).toBe(false);
    });
  }

  it('valide l’enveloppe complète', () => {
    const def = M1_EVENTS[0] as EventDef;
    const env = parseEventEnvelope(def, {
      id: ID,
      name: def.name,
      schemaVersion: 1,
      occurredAt: AT,
      correlationId: 'synth-1',
      payload: SAMPLES['icsr.intake.received'].valid,
    });
    expect(env.name).toBe('icsr.intake.received');
  });
});
