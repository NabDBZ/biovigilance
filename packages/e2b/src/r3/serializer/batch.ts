/**
 * Enveloppe R3 : lot `MCCI_IN200100UV01` (N.1), messages `PORR_IN049016UV` (N.2.r) et squelette
 * `investigationEvent`. Les sections cliniques (E à H) sont fournies par `ClinicalSerializer`.
 */
import { el, toXml, type XmlElement } from '../../xml/builder.js';
import { BatchSchema, type Batch, type BatchInput, type Icsr } from '../../model/index.js';
import { CS, OID, codeEl } from '../hl7.js';
import { serializeCaseC, studyEl } from './c.js';
import { serializePatientD } from './d.js';

export interface ClinicalParts {
  /** H.1 (texte de `investigationEvent`). */
  narrative: string;
  /** Réactions, examens, produits : sous `primaryRole`. */
  primaryRoleSubjectOf2: XmlElement[];
  /** Matrice de causalité et caractérisation des produits : `adverseEventAssessment/component`. */
  assessmentComponents: XmlElement[];
  /** H.2 à H.5 : `adverseEventAssessment/component1`. */
  assessmentComponent1: XmlElement[];
}

export type ClinicalSerializer = (icsr: Icsr) => ClinicalParts;

export const noClinical: ClinicalSerializer = (icsr) => ({
  narrative: icsr.h.narrative,
  primaryRoleSubjectOf2: [],
  assessmentComponents: [],
  assessmentComponent1: [],
});

const device = (root: string, extension: string) =>
  el('device', { classCode: 'DEV', determinerCode: 'INSTANCE' }, el('id', { root, extension }));

export function investigationEventEl(icsr: Icsr, clinical: ClinicalSerializer): XmlElement {
  const c = serializeCaseC(icsr.c);
  const d = serializePatientD(icsr.d);
  const k = clinical(icsr);
  return el(
    'investigationEvent',
    { classCode: 'INVSTG', moodCode: 'EVN' },
    c.ids,
    el('code', { code: 'PAT_ADV_EVNT', codeSystem: OID.actCode }),
    el('text', {}, k.narrative),
    el('statusCode', { code: 'active' }),
    c.effectiveTime,
    c.availabilityTime,
    c.references,
    el(
      'component',
      { typeCode: 'COMP' },
      el(
        'adverseEventAssessment',
        { classCode: 'INVSTG', moodCode: 'EVN' },
        el(
          'subject1',
          { typeCode: 'SBJ' },
          el(
            'primaryRole',
            { classCode: 'INVSBJ' },
            d.player1,
            icsr.c.study ? studyEl(icsr.c.study) : undefined,
            d.subjectOf2,
            k.primaryRoleSubjectOf2,
          ),
        ),
        k.assessmentComponents,
        k.assessmentComponent1,
      ),
    ),
    c.components,
    c.outboundRelationships,
    c.subjectOf1,
    c.subjectOf2,
  );
}

function messageEl(m: Batch['messages'][number], clinical: ClinicalSerializer): XmlElement {
  return el(
    'PORR_IN049016UV',
    {},
    el('id', { root: OID.messageNumber, extension: m.messageNumber }),
    el('creationTime', { value: m.creationTime }),
    el('interactionId', { root: OID.interaction, extension: 'PORR_IN049016UV' }),
    el('processingCode', { code: 'P' }),
    el('processingModeCode', { code: 'T' }),
    el('acceptAckCode', { code: 'AL' }),
    el('receiver', { typeCode: 'RCV' }, device(OID.messageReceiver, m.receiverId)),
    el('sender', { typeCode: 'SND' }, device(OID.messageSender, m.senderId)),
    el(
      'controlActProcess',
      { classCode: 'CACT', moodCode: 'EVN' },
      el('code', { code: 'PORR_TE049016UV', codeSystem: OID.triggerEvent }),
      el('effectiveTime', { value: m.icsr.c.transmissionDate }),
      el('subject', { typeCode: 'SUBJ' }, investigationEventEl(m.icsr, clinical)),
    ),
  );
}

export function batchEl(input: BatchInput, clinical: ClinicalSerializer): XmlElement {
  const b = BatchSchema.parse(input);
  return el(
    'MCCI_IN200100UV01',
    {
      ITSVersion: 'XML_1.0',
      xmlns: 'urn:hl7-org:v3',
      'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
    },
    el('id', { root: OID.batchNumber, extension: b.batchNumber }),
    el('creationTime', { value: b.transmissionTime }),
    el('responseModeCode', { code: 'D' }),
    el('interactionId', { root: OID.interaction, extension: 'MCCI_IN200100UV01' }),
    codeEl('name', '1', CS.batchType),
    b.messages.map((m) => messageEl(m, clinical)),
    el('receiver', { typeCode: 'RCV' }, device(OID.batchReceiver, b.receiverId)),
    el('sender', { typeCode: 'SND' }, device(OID.batchSender, b.senderId)),
  );
}

export function serializeBatchR3(input: BatchInput, clinical: ClinicalSerializer): string {
  return toXml(batchEl(input, clinical));
}
