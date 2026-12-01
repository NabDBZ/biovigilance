/** Section C (R3) : identification du cas, sources primaires, expéditeur, littérature, étude. */
import { el, type XmlElement } from '../../xml/builder.js';
import {
  isNullFlavored,
  type CaseSection,
  type NullFlavored,
  type PrimarySource,
  type Sender,
  type Study,
} from '../../model/index.js';
import {
  CHAR,
  CS,
  DOC,
  OBS,
  OID,
  REL,
  XSI,
  codeEl,
  nullAttr,
  textEl,
  valueBL,
  valueCE,
} from '../hl7.js';

export interface CaseParts {
  ids: XmlElement[];
  effectiveTime: XmlElement;
  availabilityTime: XmlElement;
  references: XmlElement[];
  components: XmlElement[];
  outboundRelationships: XmlElement[];
  subjectOf1: XmlElement[];
  subjectOf2: XmlElement[];
}

type Txt = string | NullFlavored | undefined;
const ORG_ATTRS = { classCode: 'ORG', determinerCode: 'INSTANCE' };
const PSN_ATTRS = { classCode: 'PSN', determinerCode: 'INSTANCE' };

function b64Text(mediaType: string, base64: string): XmlElement {
  return el('text', { mediaType, representation: 'B64' }, base64.replace(/\s+/g, ''));
}

function addr(p: {
  street?: Txt;
  city?: Txt;
  state?: Txt;
  postcode?: Txt;
}): XmlElement | undefined {
  const parts = [
    textEl('streetAddressLine', p.street),
    textEl('city', p.city),
    textEl('state', p.state),
    textEl('postalCode', p.postcode),
  ].filter((x) => x !== undefined);
  return parts.length ? el('addr', {}, parts) : undefined;
}

/** Nom de personne : `given` (C.x.1.2), second `given` = deuxième prénom (C.2.r.1.3). */
function personName(p: {
  title?: Txt;
  givenName?: Txt;
  middleName?: Txt;
  familyName?: Txt;
}): XmlElement | undefined {
  const parts = [
    textEl('prefix', p.title),
    textEl('given', p.givenName ?? (p.middleName !== undefined ? { nullFlavor: 'NI' } : undefined)),
    textEl('given', p.middleName),
    textEl('family', p.familyName),
  ].filter((x) => x !== undefined);
  return parts.length ? el('name', {}, parts) : undefined;
}

function countryEl(code: string | undefined): XmlElement | undefined {
  if (!code) return undefined;
  return el(
    'asLocatedEntity',
    { classCode: 'LOCE' },
    el(
      'location',
      { classCode: 'COUNTRY', determinerCode: 'INSTANCE' },
      codeEl('code', code, CS.country),
    ),
  );
}

function organisationEl(department: Txt, organisation: Txt, extra?: XmlElement): XmlElement {
  return el(
    'representedOrganization',
    ORG_ATTRS,
    textEl('name', department),
    el(
      'assignedEntity',
      { classCode: 'ASSIGNED' },
      el('representedOrganization', ORG_ATTRS, textEl('name', organisation), extra),
    ),
  );
}

export function primarySourceEl(p: PrimarySource): XmlElement {
  const telecom =
    p.telephone === undefined
      ? undefined
      : isNullFlavored(p.telephone)
        ? el('telecom', nullAttr(p.telephone))
        : el('telecom', { value: `tel:${p.telephone}` });
  const qualification =
    p.qualification === undefined
      ? undefined
      : el(
          'asQualifiedEntity',
          { classCode: 'QUAL' },
          isNullFlavored(p.qualification)
            ? el('code', nullAttr(p.qualification))
            : codeEl('code', p.qualification, CS.qualification),
        );
  const name = personName(p);
  const personEl =
    name || qualification || p.country
      ? el('assignedPerson', PSN_ATTRS, name, qualification, countryEl(p.country))
      : undefined;
  const org =
    p.organisation !== undefined || p.department !== undefined
      ? organisationEl(p.department, p.organisation)
      : undefined;
  return el(
    'outboundRelationship',
    { typeCode: 'SPRT' },
    p.primaryForRegulatory ? el('priorityNumber', { value: 1 }) : undefined,
    el(
      'relatedInvestigation',
      { classCode: 'INVSTG', moodCode: 'EVN' },
      codeEl('code', REL.primarySource, CS.relatedInvestigation),
      el(
        'subjectOf2',
        { typeCode: 'SUBJ' },
        el(
          'controlActEvent',
          { classCode: 'CACT', moodCode: 'EVN' },
          el(
            'author',
            { typeCode: 'AUT' },
            el('assignedEntity', { classCode: 'ASSIGNED' }, addr(p), telecom, personEl, org),
          ),
        ),
      ),
    ),
  );
}

export function senderEl(s: Sender): XmlElement {
  const name = personName(s);
  return el(
    'author',
    { typeCode: 'AUT' },
    el(
      'assignedEntity',
      { classCode: 'ASSIGNED' },
      codeEl('code', s.type, CS.senderType),
      addr(s),
      s.telephone ? el('telecom', { value: `tel:${s.telephone}` }) : undefined,
      s.fax ? el('telecom', { value: `fax:${s.fax}` }) : undefined,
      s.email ? el('telecom', { value: `mailto:${s.email}` }) : undefined,
      name ? el('assignedPerson', PSN_ATTRS, name) : undefined,
      organisationEl(
        s.department,
        s.organisation,
        s.country ? el('addr', {}, el('country', {}, s.country)) : undefined,
      ),
    ),
  );
}

/** C.5 — placé sous `primaryRole/subjectOf1` (voir `d.ts`). */
export function studyEl(s: Study): XmlElement {
  return el(
    'subjectOf1',
    { typeCode: 'SBJ' },
    el(
      'researchStudy',
      { classCode: 'CLNTRL', moodCode: 'EVN' },
      s.sponsorStudyNumber === undefined
        ? undefined
        : isNullFlavored(s.sponsorStudyNumber)
          ? el('id', nullAttr(s.sponsorStudyNumber))
          : el('id', { root: OID.sponsorStudyNumber, extension: s.sponsorStudyNumber }),
      codeEl('code', s.studyType, CS.studyType),
      textEl('title', s.name),
      s.registrations.map((r) =>
        el(
          'authorization',
          { typeCode: 'AUTH' },
          el(
            'studyRegistration',
            { classCode: 'ACT', moodCode: 'EVN' },
            el('id', { root: OID.studyRegistration, extension: r.number }),
            r.country
              ? el(
                  'author',
                  { typeCode: 'AUT' },
                  el(
                    'territorialAuthority',
                    { classCode: 'TERR' },
                    el(
                      'governingPlace',
                      { classCode: 'COUNTRY', determinerCode: 'INSTANCE' },
                      codeEl('code', r.country, CS.country),
                    ),
                  ),
                )
              : undefined,
          ),
        ),
      ),
    ),
  );
}

const characteristic = (code: string, value: XmlElement) =>
  el(
    'subjectOf2',
    { typeCode: 'SUBJ' },
    el(
      'investigationCharacteristic',
      { classCode: 'OBS', moodCode: 'EVN' },
      codeEl('code', code, CS.characteristic),
      value,
    ),
  );

const observationEvent = (code: string, value: XmlElement) =>
  el(
    'component',
    { typeCode: 'COMP' },
    el(
      'observationEvent',
      { classCode: 'OBS', moodCode: 'EVN' },
      codeEl('code', code, CS.observation),
      value,
    ),
  );

const relatedInvestigation = (code: string, ...children: XmlElement[]) =>
  el(
    'outboundRelationship',
    { typeCode: 'SPRT' },
    el(
      'relatedInvestigation',
      { classCode: 'INVSTG', moodCode: 'EVN' },
      codeEl('code', code, CS.relatedInvestigation),
      el(
        'subjectOf2',
        { typeCode: 'SUBJ' },
        el('controlActEvent', { classCode: 'CACT', moodCode: 'EVN' }, ...children),
      ),
    ),
  );

export function serializeCaseC(c: CaseSection): CaseParts {
  const references = [
    ...c.documents.map((d) =>
      el(
        'reference',
        { typeCode: 'REFR' },
        el(
          'document',
          { classCode: 'DOC', moodCode: 'EVN' },
          codeEl('code', DOC.attachment, CS.documentType),
          el('title', {}, d.description),
          d.attachment ? b64Text(d.attachment.mediaType, d.attachment.base64) : undefined,
        ),
      ),
    ),
    ...c.literature.map((l) =>
      el(
        'reference',
        { typeCode: 'REFR' },
        el(
          'document',
          { classCode: 'DOC', moodCode: 'EVN' },
          codeEl('code', DOC.literature, CS.documentType),
          l.document ? b64Text(l.document.mediaType, l.document.base64) : undefined,
          el('bibliographicDesignationText', {}, l.reference),
        ),
      ),
    ),
  ];

  const outboundRelationships = [
    relatedInvestigation(
      REL.initialSender,
      el(
        'author',
        { typeCode: 'AUT' },
        el(
          'assignedEntity',
          { classCode: 'ASSIGNED' },
          codeEl('code', c.firstSender, CS.firstSender),
        ),
      ),
    ),
    ...c.linkedReports.map((r) =>
      relatedInvestigation(REL.linkedReport, el('id', { root: OID.linkedReport, extension: r })),
    ),
    ...c.primarySources.map(primarySourceEl),
  ];

  const subjectOf1 = [
    el(
      'subjectOf1',
      { typeCode: 'SUBJ' },
      el(
        'controlActEvent',
        { classCode: 'CACT', moodCode: 'EVN' },
        c.otherIdentifiers.map((o) =>
          el('id', {
            root: OID.otherCaseId,
            assigningAuthorityName: o.source,
            extension: o.caseId,
          }),
        ),
        senderEl(c.sender),
      ),
    ),
  ];

  const subjectOf2 = [
    characteristic(CHAR.reportType, valueCE(c.reportType, CS.reportType)),
    c.otherCaseIdentifiers !== undefined
      ? characteristic(CHAR.otherIds, valueBL(c.otherCaseIdentifiers))
      : undefined,
    c.nullificationAmendment
      ? characteristic(
          CHAR.nullification,
          valueCE(c.nullificationAmendment, CS.nullificationAmendment),
        )
      : undefined,
    c.nullificationReason
      ? characteristic(
          CHAR.reason,
          el('value', { [XSI]: 'CE' }, el('originalText', {}, c.nullificationReason)),
        )
      : undefined,
  ].filter((x): x is XmlElement => x !== undefined);

  return {
    ids: [
      el('id', { root: OID.safetyReportId, extension: c.safetyReportId }),
      el('id', { root: OID.worldwideUid, extension: c.worldwideUniqueId }),
    ],
    effectiveTime: el('effectiveTime', {}, el('low', { value: c.initialReceiptDate })),
    availabilityTime: el('availabilityTime', { value: c.latestReceiptDate }),
    references,
    components: [
      observationEvent(OBS.additionalDocs, valueBL(c.additionalDocumentsAvailable)),
      observationEvent(OBS.expedited, valueBL(c.fulfilExpeditedCriteria)),
    ],
    outboundRelationships,
    subjectOf1,
    subjectOf2,
  };
}
