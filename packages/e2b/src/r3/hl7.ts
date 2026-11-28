/**
 * Correspondance HL7 v3 (ISO/HL7 27953-2:2011) des éléments E2B(R3) : racines d'identifiants (OID),
 * systèmes de codes et codes d'observation.
 *
 * ⚠ STATUT : NON VÉRIFIÉ. Ces valeurs reprennent la structure des instances de référence ICH telle
 * que connue de l'agent de construction ; elles n'ont PAS pu être confrontées à l'IG v5.03 ni au
 * package v1.11 (Appendix I(C)/(F)), le site de l'ICH étant inaccessible lors de la construction
 * (2026-11-28). Toutes les valeurs sont regroupées ici pour être vérifiées en un seul endroit dès
 * que le package est récupéré (`scripts/fetch-ich-package.ts`), puis la validation XSD officielle
 * (`validation/xsd`) tranchera. `HL7_MAPPING_STATUS` doit passer à `verified` à ce moment.
 */
import { createHash } from 'node:crypto';
import { el, type XmlElement } from '../xml/builder.js';
import {
  isNullFlavored,
  type MeddraTerm,
  type NullFlavored,
  type Quantity,
} from '../model/index.js';

export const HL7_MAPPING_STATUS = 'unverified-pending-ich-package' as
  | 'unverified-pending-ich-package'
  | 'verified';

const E2B = '2.16.840.1.113883.3.989.2.1';

export const OID = {
  batchNumber: `${E2B}.3.22`, // N.1.2
  batchSender: `${E2B}.3.13`, // N.1.3
  batchReceiver: `${E2B}.3.14`, // N.1.4
  messageNumber: `${E2B}.3.1`, // N.2.r.1
  messageSender: `${E2B}.3.11`, // N.2.r.2
  messageReceiver: `${E2B}.3.12`, // N.2.r.3
  safetyReportId: `${E2B}.3.1`, // C.1.1
  worldwideUid: `${E2B}.3.2`, // C.1.8.1
  otherCaseId: `${E2B}.3.3`, // C.1.9.1.r.2
  linkedReport: `${E2B}.3.2`, // C.1.10.r
  studyRegistration: `${E2B}.3.6`, // C.5.1.r.1
  sponsorStudyNumber: `${E2B}.3.5`, // C.5.3
  authorisationNumber: `${E2B}.3.4`, // G.k.3.1
  ackBatch: `${E2B}.3.20`, // identifiant du lot d'ACK
  ackMessage: `${E2B}.3.21`,
  interaction: '2.16.840.1.113883.1.6',
  triggerEvent: '2.16.840.1.113883.1.18',
  actCode: '2.16.840.1.113883.5.4',
  roleCode: '2.16.840.1.113883.5.111',
} as const;

export const CS = {
  batchType: `${E2B}.1.1`, // N.1.1
  reportType: `${E2B}.1.2`, // C.1.3
  firstSender: `${E2B}.1.3`, // C.1.8.2
  nullificationAmendment: `${E2B}.1.5`, // C.1.11.1
  qualification: `${E2B}.1.6`, // C.2.r.4
  senderType: `${E2B}.1.7`, // C.3.1
  studyType: `${E2B}.1.8`, // C.5.4
  ageGroup: `${E2B}.1.9`, // D.2.3
  termHighlighted: `${E2B}.1.10`, // E.i.3.1
  outcome: `${E2B}.1.11`, // E.i.7
  testResult: `${E2B}.1.12`, // F.r.3.1
  drugRole: `${E2B}.1.13`, // G.k.1
  actionTaken: `${E2B}.1.15`, // G.k.8
  recurrence: `${E2B}.1.16`, // G.k.9.i.4
  additionalInfo: `${E2B}.1.17`, // G.k.10.r
  observation: `${E2B}.1.19`,
  organizer: `${E2B}.1.20`,
  author: `${E2B}.1.21`,
  relatedInvestigation: `${E2B}.1.22`,
  characteristic: `${E2B}.1.23`,
  documentType: `${E2B}.1.27`,
  productEvent: `${E2B}.1.18`, // G.k.2.4 (pays d'obtention)
  sex: '1.0.5218',
  country: '1.0.3166.1.2.2',
  meddra: '2.16.840.1.113883.6.163',
} as const;

/** Codes d'observation (système `CS.observation`). */
export const OBS = {
  age: '3',
  ageGroup: '4',
  autopsy: '5',
  autopsyCause: '8',
  additionalInfo: '9',
  comment: '10',
  concomitant: '11',
  congenitalAnomaly: '12',
  cumulativeDose: '14',
  diagnosis: '15',
  gestation: '16',
  height: '17',
  historyText: '18',
  indication: '19',
  characterization: '20',
  lifeThreatening: '21',
  lmp: '22',
  expedited: '23',
  medicallyConfirmed: '24',
  moreInfo: '25',
  otherMedicallyImportant: '26',
  outcome: '27',
  reaction: '29',
  translation: '30',
  recurrence: '31',
  deathCause: '32',
  hospitalisation: '33',
  death: '34',
  disabling: '35',
  summary: '36',
  termHighlighted: '37',
  familyHistory: '38',
  causality: '39',
  continuing: '13',
  weight: '7',
  additionalDocs: '1',
  additionalInfoText: '2',
} as const;

export const ORG = { medicalHistory: '1', pastDrugs: '2', tests: '3', drugs: '4' } as const;
export const CHAR = { reportType: '1', otherIds: '2', nullification: '3', reason: '4' } as const;
export const REL = { initialSender: '1', primarySource: '2', linkedReport: '3' } as const;
export const AUTHOR = { sender: '1', reporter: '3' } as const;
export const DOC = { attachment: '1', literature: '2' } as const;

// --- Valeurs typées ---------------------------------------------------------------------------

export const XSI = 'xsi:type';

export function nullAttr(v: NullFlavored): { nullFlavor: string } {
  return { nullFlavor: v.nullFlavor };
}

/** Élément horodaté (`value` ou nullFlavor). */
export function tsEl(name: string, v: string | NullFlavored | undefined): XmlElement | undefined {
  if (v === undefined) return undefined;
  return isNullFlavored(v) ? el(name, nullAttr(v)) : el(name, { value: v });
}

export function textEl(name: string, v: string | NullFlavored | undefined): XmlElement | undefined {
  if (v === undefined) return undefined;
  return isNullFlavored(v) ? el(name, nullAttr(v)) : el(name, {}, v);
}

export function codeEl(
  name: string,
  code: string,
  codeSystem: string,
  extra: Record<string, string> = {},
): XmlElement {
  return el(name, { code, codeSystem, ...extra });
}

export const valueBL = (v: boolean | NullFlavored) =>
  isNullFlavored(v)
    ? el('value', { [XSI]: 'BL', ...nullAttr(v) })
    : el('value', { [XSI]: 'BL', value: v });
export const valuePQ = (q: Quantity) => el('value', { [XSI]: 'PQ', value: q.value, unit: q.unit });
export const valueCE = (code: string, codeSystem: string) =>
  el('value', { [XSI]: 'CE', code, codeSystem });
export const valueTS = (v: string) => el('value', { [XSI]: 'TS', value: v });
export const valueED = (text: string, language?: string) =>
  el('value', { [XSI]: 'ED', language }, text);
export const valueST = (text: string) => el('value', { [XSI]: 'ST' }, text);

export function valueMeddra(t: MeddraTerm, originalText?: string, language?: string): XmlElement {
  return el(
    'value',
    { [XSI]: 'CE', code: t.code, codeSystem: CS.meddra, codeSystemVersion: t.version },
    originalText !== undefined ? el('originalText', { language }, originalText) : undefined,
  );
}

/** `<observation>` E2B : code d'observation + valeur + enfants supplémentaires. */
export function observation(
  code: string | XmlElement,
  value: XmlElement | undefined,
  ...more: (XmlElement | undefined)[]
): XmlElement {
  return el(
    'observation',
    { classCode: 'OBS', moodCode: 'EVN' },
    typeof code === 'string' ? codeEl('code', code, CS.observation) : code,
    ...more.filter((m) => m?.name === 'effectiveTime'),
    value,
    ...more.filter((m) => m !== undefined && m.name !== 'effectiveTime'),
  );
}

/**
 * Référence interne (réaction, produit) : racine UUID déterministe dérivée de la référence locale,
 * qui est conservée en `extension` pour l'aller-retour.
 */
export function localId(ref: string): XmlElement {
  const h = createHash('sha1').update(`biovigil-e2b:${ref}`).digest('hex');
  const uuid = `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
  return el('id', { root: uuid, extension: ref });
}
