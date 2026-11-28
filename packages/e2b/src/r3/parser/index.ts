/**
 * Analyseur E2B(R3) : XML HL7 v3 → modèle canonique. Utilisé pour importer les fichiers des
 * partenaires (M1-16) ; tolère les nullFlavor partout où le modèle les admet.
 * Il lit la structure produite par `../serializer` (correspondance HL7 non vérifiée, voir
 * `../hl7.ts`) : à revalider contre les instances de référence ICH dès leur réception.
 */
import {
  BatchSchema,
  type Batch,
  type MeddraTerm,
  type NullFlavor,
  type NullFlavored,
  type Quantity,
} from '../../model/index.js';
import { zodIssues } from '../../validation/ich-rules/rules.js';
import type { ValidationIssue } from '../../validation/report.js';
import type { XmlElement } from '../../xml/builder.js';
import { attr, kid, kids, parseXml, path, text } from '../../xml/parser.js';
import { AUTHOR, CHAR, CS, DOC, OBS, OID, ORG, REL } from '../hl7.js';

type Obj = Record<string, unknown>;

const nfOf = (e: XmlElement | undefined): NullFlavored | undefined => {
  const n = attr(e, 'nullFlavor');
  return n ? { nullFlavor: n as NullFlavor } : undefined;
};
const tsVal = (e: XmlElement | undefined) => (e ? (nfOf(e) ?? attr(e, 'value')) : undefined);
const txtVal = (e: XmlElement | undefined) => (e ? (nfOf(e) ?? text(e) ?? '') : undefined);
const codeVal = (e: XmlElement | undefined) => (e ? (nfOf(e) ?? attr(e, 'code')) : undefined);
const num = (s: string | undefined) => (s === undefined ? undefined : Number(s));
const blVal = (e: XmlElement | undefined): boolean | NullFlavored | undefined =>
  e ? (nfOf(e) ?? attr(e, 'value') === 'true') : undefined;
const pq = (e: XmlElement | undefined): Quantity | undefined =>
  e && attr(e, 'value') !== undefined
    ? { value: Number(attr(e, 'value')), unit: attr(e, 'unit') as string }
    : undefined;
const meddra = (v: XmlElement | undefined): MeddraTerm | undefined =>
  v && attr(v, 'codeSystem') === CS.meddra
    ? { version: attr(v, 'codeSystemVersion') as string, code: attr(v, 'code') as string }
    : undefined;
const obsCode = (o: XmlElement | undefined) =>
  attr(kid(o, 'code'), 'codeSystem') === CS.observation ? attr(kid(o, 'code'), 'code') : undefined;
const value = (o: XmlElement | undefined) => kid(o, 'value');
const localRef = (e: XmlElement | undefined) => attr(kid(e, 'id'), 'extension');

/** Retire les clés `undefined` pour une comparaison stable. */
function clean<T extends Obj>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

function ivlDates(t: XmlElement | undefined) {
  return { low: tsVal(kid(t, 'low')), high: tsVal(kid(t, 'high')), width: pq(kid(t, 'width')) };
}

function personName(n: XmlElement | undefined) {
  const given = kids(n, 'given');
  let givenName = txtVal(given[0]);
  const middleName = txtVal(given[1]);
  if (middleName !== undefined && typeof givenName === 'object' && givenName.nullFlavor === 'NI') {
    givenName = undefined;
  }
  return {
    title: txtVal(kid(n, 'prefix')),
    givenName,
    middleName,
    familyName: txtVal(kid(n, 'family')),
  };
}

function addr(a: XmlElement | undefined) {
  return {
    street: txtVal(kid(a, 'streetAddressLine')),
    city: txtVal(kid(a, 'city')),
    state: txtVal(kid(a, 'state')),
    postcode: txtVal(kid(a, 'postalCode')),
  };
}

function orgNames(o: XmlElement | undefined) {
  return {
    department: txtVal(kid(o, 'name')),
    organisation: txtVal(path(o, 'assignedEntity', 'representedOrganization', 'name')),
  };
}

function parsePrimarySource(rel: XmlElement): Obj {
  const ae = path(
    rel,
    'relatedInvestigation',
    'subjectOf2',
    'controlActEvent',
    'author',
    'assignedEntity',
  );
  const person = kid(ae, 'assignedPerson');
  const tel = kid(ae, 'telecom');
  const org = kid(ae, 'representedOrganization');
  return clean({
    ...personName(kid(person, 'name')),
    ...(org ? orgNames(org) : {}),
    ...addr(kid(ae, 'addr')),
    telephone: tel ? (nfOf(tel) ?? attr(tel, 'value')?.replace(/^tel:/, '')) : undefined,
    country: attr(path(person, 'asLocatedEntity', 'location', 'code'), 'code'),
    qualification: codeVal(path(person, 'asQualifiedEntity', 'code')),
    primaryForRegulatory: kid(rel, 'priorityNumber') !== undefined,
  });
}

function parseSender(author: XmlElement | undefined): Obj {
  const ae = kid(author, 'assignedEntity');
  const tel = (scheme: string) =>
    kids(ae, 'telecom')
      .map((t) => attr(t, 'value'))
      .find((v) => v?.startsWith(`${scheme}:`))
      ?.slice(scheme.length + 1);
  const org = kid(ae, 'representedOrganization');
  const names = orgNames(org);
  return clean({
    type: attr(kid(ae, 'code'), 'code'),
    organisation: names.organisation,
    department: names.department,
    ...personName(path(ae, 'assignedPerson', 'name')),
    ...addr(kid(ae, 'addr')),
    country: text(path(org, 'assignedEntity', 'representedOrganization', 'addr', 'country')),
    telephone: tel('tel'),
    fax: tel('fax'),
    email: tel('mailto'),
  });
}

function b64(t: XmlElement | undefined) {
  return t ? { mediaType: attr(t, 'mediaType') as string, base64: text(t) ?? '' } : undefined;
}

function parseHistory(org: XmlElement | undefined) {
  const out = {
    medicalHistory: [] as Obj[],
    medicalHistoryText: undefined as unknown,
    concomitant: undefined as unknown,
  };
  for (const o of kids(org, 'component').map((c) => kid(c, 'observation'))) {
    const code = obsCode(o);
    if (code === OBS.historyText) out.medicalHistoryText = text(value(o));
    else if (code === OBS.concomitant) out.concomitant = blVal(value(o));
    else {
      const c = kid(o, 'code');
      const t = ivlDates(kid(o, 'effectiveTime'));
      const rel = (type: string, c2: string) =>
        kids(o, 'outboundRelationship2')
          .filter((r) => attr(r, 'typeCode') === type)
          .map((r) => kid(r, 'observation'))
          .find((x) => obsCode(x) === c2);
      const continuing = kids(o, 'inboundRelationship')
        .map((r) => kid(r, 'observation'))
        .find((x) => obsCode(x) === OBS.continuing);
      out.medicalHistory.push(
        clean({
          term: { version: attr(c, 'codeSystemVersion'), code: attr(c, 'code') },
          startDate: t.low,
          endDate: t.high,
          comments: text(value(rel('COMP', OBS.comment))),
          familyHistory: blVal(value(rel('EXPL', OBS.familyHistory))),
          continuing: blVal(value(continuing)),
        }),
      );
    }
  }
  return out;
}

function parseCause(v: XmlElement | undefined): Obj {
  return clean({ term: meddra(v), text: text(kid(v, 'originalText')) });
}

function parseTest(o: XmlElement): Obj {
  const code = kid(o, 'code');
  const center = path(o, 'value', 'center');
  const range = (k: string) =>
    kids(o, 'referenceRange')
      .map((r) => kid(r, 'observationRange'))
      .find((r) => attr(kid(r, 'interpretationCode'), 'code') === k);
  const pert = (c: string) =>
    kids(o, 'outboundRelationship2')
      .map((r) => kid(r, 'observation'))
      .find((x) => obsCode(x) === c);
  return clean({
    date: tsVal(kid(o, 'effectiveTime')),
    name: text(kid(code, 'originalText')),
    term: attr(code, 'code')
      ? { version: attr(code, 'codeSystemVersion'), code: attr(code, 'code') }
      : undefined,
    resultCode: attr(kid(o, 'interpretationCode'), 'code'),
    resultValue: num(attr(center, 'value')),
    resultUnit: attr(center, 'unit'),
    resultText: text(kid(o, 'text')),
    normalLow: text(value(range('L'))),
    normalHigh: text(value(range('H'))),
    comments: text(value(pert(OBS.comment))),
    moreInformationAvailable: blVal(value(pert(OBS.moreInfo))),
  });
}

function parseReaction(o: XmlElement): Obj {
  const v = value(o);
  const ot = kid(v, 'originalText');
  const t = ivlDates(kid(o, 'effectiveTime'));
  const pert = new Map(
    kids(o, 'outboundRelationship2')
      .map((r) => kid(r, 'observation'))
      .map((x) => [obsCode(x), x] as const),
  );
  const seriousness: Obj = {};
  const keys: [string, string][] = [
    ['death', OBS.death],
    ['lifeThreatening', OBS.lifeThreatening],
    ['hospitalisation', OBS.hospitalisation],
    ['disabling', OBS.disabling],
    ['congenitalAnomaly', OBS.congenitalAnomaly],
    ['otherMedicallyImportant', OBS.otherMedicallyImportant],
  ];
  for (const [k, c] of keys)
    if (attr(value(pert.get(c)), 'value') === 'true') seriousness[k] = true;
  return clean({
    id: localRef(o),
    primarySourceReaction: text(ot),
    primarySourceLanguage: attr(ot, 'language'),
    translation: text(value(pert.get(OBS.translation))),
    term: meddra(v),
    termHighlighted: attr(value(pert.get(OBS.termHighlighted)), 'code'),
    seriousness,
    startDate: t.low,
    endDate: t.high,
    duration: t.width,
    outcome: attr(value(pert.get(OBS.outcome)), 'code'),
    medicallyConfirmed: blVal(value(pert.get(OBS.medicallyConfirmed))),
    country: attr(path(o, 'location', 'locatedEntity', 'locatedPlace', 'code'), 'code'),
  });
}

function parseDosage(sa: XmlElement): Obj {
  const et = kid(sa, 'effectiveTime');
  const comps = kids(et, 'comp');
  const period = kid(
    comps.find((c) => attr(c, 'xsi:type') === 'PIVL_TS'),
    'period',
  );
  const ivl = ivlDates(comps.find((c) => attr(c, 'xsi:type') === 'IVL_TS'));
  const route = kid(sa, 'routeCode');
  const form = path(sa, 'consumable', 'instanceOfKind', 'kindOfProduct', 'formCode');
  const dose = kid(sa, 'doseQuantity');
  return clean({
    dose: pq(dose),
    numberOfUnitsInInterval: num(attr(period, 'value')),
    intervalUnit: attr(period, 'unit'),
    startDate: ivl.low,
    endDate: ivl.high,
    duration: ivl.width,
    batchNumber: text(
      path(sa, 'consumable', 'instanceOfKind', 'productInstanceInstance', 'lotNumberText'),
    ),
    dosageText: text(kid(sa, 'text')),
    doseFormText: text(kid(form, 'originalText')),
    doseFormTermId: attr(form, 'code'),
    routeText: text(kid(route, 'originalText')),
    routeTermId: attr(route, 'code'),
  });
}

function parseDrug(sa: XmlElement, roles: Map<string, string>, causality: Map<string, Obj[]>): Obj {
  const kind = path(sa, 'consumable', 'instanceOfKind', 'kindOfProduct');
  const approval = path(kind, 'asManufacturedProduct', 'subjectOf', 'approval');
  const id = localRef(sa) as string;
  const assess = new Map<string, Obj>();
  const get = (rid: string) => {
    const a = assess.get(rid) ?? { reactionId: rid, causality: [] };
    assess.set(rid, a);
    return a;
  };
  const extra: Obj = { additionalInfoCodes: [] as string[], dosages: [] as Obj[] };
  for (const r of kids(sa, 'outboundRelationship1')) {
    const rid = localRef(kid(r, 'actReference')) as string;
    get(rid)[attr(r, 'typeCode') === 'SAS' ? 'onsetFromStart' : 'onsetFromLastDose'] = pq(
      kid(r, 'pauseQuantity'),
    );
  }
  for (const r of kids(sa, 'outboundRelationship2')) {
    const o = kid(r, 'observation');
    const code = obsCode(o);
    if (kid(r, 'substanceAdministration'))
      (extra.dosages as Obj[]).push(parseDosage(kid(r, 'substanceAdministration') as XmlElement));
    else if (code === OBS.recurrence) {
      get(localRef(path(o, 'outboundRelationship1', 'actReference')) as string).recurrence = attr(
        value(o),
        'code',
      );
    } else if (code === OBS.cumulativeDose) extra.cumulativeDose = pq(value(o));
    else if (code === OBS.gestation) extra.gestationAtExposure = pq(value(o));
    else if (code === OBS.additionalInfo)
      (extra.additionalInfoCodes as string[]).push(attr(value(o), 'code') as string);
    else if (code === OBS.additionalInfoText) extra.additionalInfoText = text(value(o));
  }
  const indications: Obj[] = [];
  for (const r of kids(sa, 'inboundRelationship')) {
    if (attr(r, 'typeCode') === 'RSON') {
      const v = value(kid(r, 'observation'));
      indications.push(clean({ text: text(kid(v, 'originalText')), term: meddra(v) }));
    } else extra.actionTaken = attr(path(r, 'act', 'code'), 'code');
  }
  for (const c of causality.get(id) ?? []) {
    const { reactionId, ...rest } = c as { reactionId: string };
    (get(reactionId).causality as Obj[]).push(rest);
  }
  return clean({
    id,
    role: roles.get(id),
    nameAsReported: text(kid(kind, 'name')),
    substances: kids(kind, 'ingredient').map((ing) =>
      clean({
        name: text(path(ing, 'ingredientSubstance', 'name')),
        termId: attr(path(ing, 'ingredientSubstance', 'code'), 'code'),
        strength: pq(path(ing, 'quantity', 'numerator')),
      }),
    ),
    countryObtained: text(
      path(
        sa,
        'consumable',
        'instanceOfKind',
        'subjectOf',
        'productEvent',
        'performer',
        'assignedEntity',
        'representedOrganization',
        'addr',
        'country',
      ),
    ),
    authorisationNumber: attr(kid(approval, 'id'), 'extension'),
    authorisationCountry: attr(
      path(approval, 'author', 'territorialAuthority', 'territory', 'code'),
      'code',
    ),
    mahName: text(path(approval, 'holder', 'role', 'playingOrganization', 'name')),
    indications,
    reactionAssessments: [...assess.values()].map((a) => clean(a)),
    ...extra,
  });
}

function parseInvestigation(inv: XmlElement, transmissionDate: string | undefined): Obj {
  const ids = kids(inv, 'id');
  const idOf = (root: string) =>
    attr(
      ids.find((i) => attr(i, 'root') === root),
      'extension',
    );
  const c: Obj = {
    safetyReportId: idOf(OID.safetyReportId),
    worldwideUniqueId: idOf(OID.worldwideUid),
    transmissionDate,
    initialReceiptDate: attr(path(inv, 'effectiveTime', 'low'), 'value'),
    latestReceiptDate: attr(kid(inv, 'availabilityTime'), 'value'),
    documents: [] as Obj[],
    literature: [] as Obj[],
    linkedReports: [] as string[],
    primarySources: [] as Obj[],
    otherIdentifiers: [] as Obj[],
  };
  for (const r of kids(inv, 'reference')) {
    const doc = kid(r, 'document');
    if (attr(kid(doc, 'code'), 'code') === DOC.literature) {
      (c.literature as Obj[]).push(
        clean({
          reference: text(kid(doc, 'bibliographicDesignationText')),
          document: b64(kid(doc, 'text')),
        }),
      );
    } else {
      (c.documents as Obj[]).push(
        clean({ description: text(kid(doc, 'title')), attachment: b64(kid(doc, 'text')) }),
      );
    }
  }
  let assessment: XmlElement | undefined;
  for (const comp of kids(inv, 'component')) {
    const oe = kid(comp, 'observationEvent');
    if (kid(comp, 'adverseEventAssessment')) assessment = kid(comp, 'adverseEventAssessment');
    else if (obsCode(oe) === OBS.additionalDocs) c.additionalDocumentsAvailable = blVal(value(oe));
    else if (obsCode(oe) === OBS.expedited) c.fulfilExpeditedCriteria = blVal(value(oe));
  }
  for (const rel of kids(inv, 'outboundRelationship')) {
    const ri = kid(rel, 'relatedInvestigation');
    const code = attr(kid(ri, 'code'), 'code');
    const cae = path(ri, 'subjectOf2', 'controlActEvent');
    if (code === REL.initialSender)
      c.firstSender = attr(path(cae, 'author', 'assignedEntity', 'code'), 'code');
    else if (code === REL.linkedReport)
      (c.linkedReports as string[]).push(attr(kid(cae, 'id'), 'extension') as string);
    else (c.primarySources as Obj[]).push(parsePrimarySource(rel));
  }
  const cae = path(inv, 'subjectOf1', 'controlActEvent');
  c.otherIdentifiers = kids(cae, 'id').map((i) => ({
    source: attr(i, 'assigningAuthorityName'),
    caseId: attr(i, 'extension'),
  }));
  c.sender = parseSender(kid(cae, 'author'));
  for (const s of kids(inv, 'subjectOf2')) {
    const ic = kid(s, 'investigationCharacteristic');
    const code = attr(kid(ic, 'code'), 'code');
    const v = value(ic);
    if (code === CHAR.reportType) c.reportType = attr(v, 'code');
    else if (code === CHAR.otherIds) c.otherCaseIdentifiers = blVal(v);
    else if (code === CHAR.nullification) c.nullificationAmendment = attr(v, 'code');
    else if (code === CHAR.reason) c.nullificationReason = text(kid(v, 'originalText'));
  }

  // --- Évaluation : patient, réactions, examens, produits, récit ---
  const role = path(assessment, 'subject1', 'primaryRole');
  const player = kid(role, 'player1');
  const d: Obj = {};
  d.name = txtVal(kid(player, 'name'));
  d.sex = codeVal(kid(player, 'administrativeGenderCode'));
  d.birthDate = tsVal(kid(player, 'birthTime'));
  let death: Obj | undefined = kid(player, 'deceasedInd')
    ? { date: tsVal(kid(player, 'deceasedTime')), reportedCauses: [], autopsyCauses: [] }
    : undefined;
  const parentRole = kid(player, 'role');
  if (parentRole) {
    const ap = kid(parentRole, 'associatedPerson');
    const p: Obj = {
      name: txtVal(kid(ap, 'name')),
      sex: codeVal(kid(ap, 'administrativeGenderCode')),
      birthDate: tsVal(kid(ap, 'birthTime')),
    };
    for (const s of kids(parentRole, 'subjectOf2')) {
      const o = kid(s, 'observation');
      const code = obsCode(o);
      if (kid(s, 'organizer')) {
        const h = parseHistory(kid(s, 'organizer'));
        p.medicalHistory = h.medicalHistory;
        p.medicalHistoryText = h.medicalHistoryText;
      } else if (code === OBS.age) p.age = pq(value(o));
      else if (code === OBS.lmp) p.lastMenstrualDate = attr(value(o), 'value');
      else if (code === OBS.weight) p.weightKg = num(attr(value(o), 'value'));
      else if (code === OBS.height) p.heightCm = num(attr(value(o), 'value'));
    }
    d.parent = clean(p);
  }
  const study = path(role, 'subjectOf1', 'researchStudy');
  if (study) {
    const sid = kid(study, 'id');
    c.study = clean({
      sponsorStudyNumber: sid ? (nfOf(sid) ?? attr(sid, 'extension')) : undefined,
      studyType: attr(kid(study, 'code'), 'code'),
      name: txtVal(kid(study, 'title')),
      registrations: kids(study, 'authorization').map((a) =>
        clean({
          number: attr(path(a, 'studyRegistration', 'id'), 'extension'),
          country: attr(
            path(
              a,
              'studyRegistration',
              'author',
              'territorialAuthority',
              'governingPlace',
              'code',
            ),
            'code',
          ),
        }),
      ),
    });
  }
  const e: Obj[] = [];
  const f: Obj[] = [];
  const drugEls: XmlElement[] = [];
  for (const s of kids(role, 'subjectOf2')) {
    const org = kid(s, 'organizer');
    const o = kid(s, 'observation');
    if (org) {
      const oc = attr(kid(org, 'code'), 'code');
      const comps = kids(org, 'component');
      if (oc === ORG.medicalHistory) {
        const h = parseHistory(org);
        d.medicalHistory = h.medicalHistory;
        d.medicalHistoryText = h.medicalHistoryText;
        d.concomitantTherapies = h.concomitant;
      } else if (oc === ORG.pastDrugs) {
        d.pastDrugs = comps.map((cp) => {
          const sa = kid(cp, 'substanceAdministration');
          const t = ivlDates(kid(sa, 'effectiveTime'));
          const rel = (type: string) =>
            value(
              kid(
                kids(sa, 'outboundRelationship2').find((r) => attr(r, 'typeCode') === type),
                'observation',
              ),
            );
          return clean({
            name: text(path(sa, 'consumable', 'instanceOfKind', 'kindOfProduct', 'name')),
            startDate: t.low,
            endDate: t.high,
            indication: meddra(rel('RSON')),
            reaction: meddra(rel('CAUS')),
          });
        });
      } else if (oc === ORG.tests) {
        f.push(...comps.map((cp) => parseTest(kid(cp, 'observation') as XmlElement)));
      } else if (oc === ORG.drugs) {
        drugEls.push(...comps.map((cp) => kid(cp, 'substanceAdministration') as XmlElement));
      }
      continue;
    }
    const code = obsCode(o);
    if (code === OBS.reaction) e.push(parseReaction(o as XmlElement));
    else if (code === OBS.age) d.ageAtOnset = pq(value(o));
    else if (code === OBS.gestation) d.gestationAtOnset = pq(value(o));
    else if (code === OBS.ageGroup) d.ageGroup = attr(value(o), 'code');
    else if (code === OBS.weight) d.weightKg = num(attr(value(o), 'value'));
    else if (code === OBS.height) d.heightCm = num(attr(value(o), 'value'));
    else if (code === OBS.lmp) d.lastMenstrualDate = attr(value(o), 'value');
    else if (code === OBS.deathCause || code === OBS.autopsy) {
      death ??= { reportedCauses: [], autopsyCauses: [] };
      if (code === OBS.deathCause) (death.reportedCauses as Obj[]).push(parseCause(value(o)));
      else {
        death.autopsyDone = blVal(value(o));
        death.autopsyCauses = kids(o, 'outboundRelationship2').map((r) =>
          parseCause(value(kid(r, 'observation'))),
        );
      }
    }
  }
  if (death) d.death = clean(death);

  const roles = new Map<string, string>();
  const causality = new Map<string, Obj[]>();
  for (const comp of kids(assessment, 'component')) {
    const ca = kid(comp, 'causalityAssessment');
    const pid = localRef(path(ca, 'subject2', 'productUseReference')) as string;
    if (obsCode(ca) === OBS.characterization) roles.set(pid, attr(value(ca), 'code') as string);
    else {
      const list = causality.get(pid) ?? [];
      list.push({
        reactionId: localRef(path(ca, 'subject1', 'adverseEffectReference')),
        source: text(path(ca, 'author', 'assignedEntity', 'code', 'originalText')),
        method: text(path(ca, 'methodCode', 'originalText')),
        result: text(value(ca)),
      });
      causality.set(pid, list);
    }
  }
  const h: Obj = {
    narrative: text(kid(inv, 'text')) ?? '',
    senderDiagnoses: [] as MeddraTerm[],
    summaries: [] as Obj[],
  };
  for (const c1 of kids(assessment, 'component1')) {
    const oe = kid(c1, 'observationEvent');
    const code = obsCode(oe);
    const author = attr(path(oe, 'author', 'assignedEntity', 'code'), 'code');
    const v = value(oe);
    if (code === OBS.diagnosis) (h.senderDiagnoses as MeddraTerm[]).push(meddra(v) as MeddraTerm);
    else if (code === OBS.summary)
      (h.summaries as Obj[]).push({ text: text(v), language: attr(v, 'language') });
    else if (author === AUTHOR.reporter) h.reporterComments = text(v);
    else h.senderComments = text(v);
  }
  return {
    c: clean(c),
    d: clean(d),
    e,
    f,
    g: drugEls.map((sa) => parseDrug(sa, roles, causality)),
    h: clean(h),
  };
}

export interface ParseResult {
  batch?: Batch;
  issues: ValidationIssue[];
}

/** Analyse un lot R3. Les erreurs de structure sont rapportées sans contenu du document. */
export function parseR3(xml: string): ParseResult {
  const root = parseXml(xml);
  if (root.name !== 'MCCI_IN200100UV01') {
    return {
      issues: [
        {
          ruleId: 'PARSE-R3',
          path: '/',
          severity: 'error',
          message: 'élément racine MCCI_IN200100UV01 attendu',
        },
      ],
    };
  }
  const device = (e: XmlElement | undefined, rel: string) =>
    attr(path(e, rel, 'device', 'id'), 'extension');
  const raw = {
    batchNumber: attr(kid(root, 'id'), 'extension'),
    senderId: device(root, 'sender'),
    receiverId: device(root, 'receiver'),
    transmissionTime: attr(kid(root, 'creationTime'), 'value'),
    messages: kids(root, 'PORR_IN049016UV').map((m) => {
      const cap = kid(m, 'controlActProcess');
      const inv = path(cap, 'subject', 'investigationEvent');
      return {
        messageNumber: attr(kid(m, 'id'), 'extension'),
        senderId: device(m, 'sender'),
        receiverId: device(m, 'receiver'),
        creationTime: attr(kid(m, 'creationTime'), 'value'),
        icsr: inv ? parseInvestigation(inv, attr(kid(cap, 'effectiveTime'), 'value')) : undefined,
      };
    }),
  };
  const parsed = BatchSchema.safeParse(raw);
  if (!parsed.success) return { issues: zodIssues(parsed.error) };
  return { batch: parsed.data, issues: [] };
}
