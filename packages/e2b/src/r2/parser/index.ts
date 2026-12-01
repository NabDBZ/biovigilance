/**
 * Analyseur E2B(R2) (`ichicsr`, DTD ICH ICSR 2.1) → modèle canonique, pour l'import des cas des
 * partenaires (ex. `11-partenaire.r2.xml`). Les conversions inverses suivent `../mapping.ts`
 * (statut « à confirmer ») ; le résultat est la projection R2 du cas d'origine.
 */
import { BatchSchema, type Batch, type MeddraTerm, type Quantity } from '../../model/index.js';
import { zodIssues } from '../../validation/ich-rules/rules.js';
import type { ValidationIssue } from '../../validation/report.js';
import type { XmlElement } from '../../xml/builder.js';
import { kid, kids, parseXml, text } from '../../xml/parser.js';
import {
  ACTION_R3_TO_R2,
  AGE_UNIT_R3_TO_R2,
  DURATION_UNIT_R3_TO_R2,
  GESTATION_UNIT_R3_TO_R2,
  OUTCOME_R3_TO_R2,
  RECURRENCE_R3_TO_R2,
  invert,
  prune,
  sortAssessments,
} from '../mapping.js';

type Obj = Record<string, unknown>;

const OUTCOME = invert(OUTCOME_R3_TO_R2);
const ACTION = invert(ACTION_R3_TO_R2);
const AGE = invert(AGE_UNIT_R3_TO_R2);
const DURATION = invert(DURATION_UNIT_R3_TO_R2);
const GESTATION = invert(GESTATION_UNIT_R3_TO_R2);
const RECURRENCE = invert(RECURRENCE_R3_TO_R2);

const v = (e: XmlElement | undefined, name: string) => text(kid(e, name));
const n = (e: XmlElement | undefined, name: string) => {
  const s = v(e, name);
  return s === undefined ? undefined : Number(s);
};
const yn = (s: string | undefined) => (s === '1' ? true : s === '2' ? false : undefined);
/** Date R2 → HL7 TS : 14 chiffres = UTC (`+0000`), sinon date partielle telle quelle. */
const date = (e: XmlElement | undefined, name: string) => {
  const s = v(e, name);
  return s !== undefined && s.length > 8 ? `${s}+0000` : s;
};
function qty(
  e: XmlElement | undefined,
  numName: string,
  unitName: string,
  table: Record<string, string>,
): Quantity | undefined {
  const value = n(e, numName);
  const unit = table[v(e, unitName) ?? ''];
  return value === undefined || unit === undefined ? undefined : { value, unit };
}
function term(
  e: XmlElement | undefined,
  versionName: string,
  name: string,
): MeddraTerm | undefined {
  const version = v(e, versionName);
  const code = v(e, name);
  return version !== undefined && code !== undefined ? { version, code } : undefined;
}
const termOrText = (e: XmlElement | undefined, versionName: string, name: string) =>
  term(e, versionName, name) ? { term: term(e, versionName, name) } : { text: v(e, name) };

function history(list: XmlElement[], p: string) {
  return list.map((m) => {
    const cont = v(m, `${p}medicalcontinue`);
    return {
      term: term(m, `${p}episodenamemeddraversion`, `${p}episodename`),
      startDate: date(m, `${p}medicalstartdate`),
      continuing: cont === '3' ? { nullFlavor: 'UNK' } : yn(cont),
      endDate: date(m, `${p}medicalenddate`),
      comments: v(m, `${p}medicalcomment`),
    };
  });
}

const REPORTER_FIELDS = [
  'reportertitle',
  'reportergivename',
  'reportermiddlename',
  'reporterfamilyname',
  'reporterorganization',
  'reporterdepartment',
  'reporterstreet',
  'reportercity',
  'reporterstate',
  'reporterpostcode',
  'reportercountry',
  'qualification',
];

function safetyReport(sr: XmlElement): Obj {
  const sources = kids(sr, 'primarysource');
  const isSource = (p: XmlElement) =>
    kids(p).some((c) => c.name !== 'literaturereference') || kids(p).length === 0;
  const realSources = sources.filter(isSource);
  const first = sources[0];
  const serious = v(sr, 'serious') === '1';
  const flag = (name: string) => (serious && v(sr, name) === '1' ? true : undefined);
  const seriousness = {
    death: flag('seriousnessdeath'),
    lifeThreatening: flag('seriousnesslifethreatening'),
    hospitalisation: flag('seriousnesshospitalization'),
    disabling: flag('seriousnessdisabling'),
    congenitalAnomaly: flag('seriousnesscongenitalanomali'),
    otherMedicallyImportant: flag('seriousnessother'),
  };
  const patient = kid(sr, 'patient');
  const reactions = kids(patient, 'reaction').map((r, i) => ({
    id: `R${i + 1}`,
    primarySourceReaction: v(r, 'primarysourcereaction'),
    term: term(r, 'reactionmeddraversionllt', 'reactionmeddrallt'),
    termHighlighted: v(r, 'termhighlighted'),
    seriousness: { ...seriousness },
    startDate: date(r, 'reactionstartdate'),
    endDate: date(r, 'reactionenddate'),
    duration: qty(r, 'reactionduration', 'reactiondurationunit', DURATION),
    outcome: OUTCOME[v(r, 'reactionoutcome') ?? ''],
    medicallyConfirmed: yn(v(sr, 'medicallyconfirm')),
    country: v(sr, 'occurcountry'),
  }));
  const reactionByCode = (code: string | undefined) =>
    reactions.find((r) => r.term?.code === code)?.id;
  const death = kid(patient, 'patientdeath');
  const parent = kid(patient, 'parent');
  const autopsy = v(death, 'patientautopsyyesno');
  const fulfil = v(sr, 'fulfillexpeditecriteria');
  return {
    c: {
      safetyReportId: v(sr, 'safetyreportid'),
      transmissionDate: date(sr, 'transmissiondate'),
      reportType: v(sr, 'reporttype'),
      initialReceiptDate: date(sr, 'receivedate'),
      latestReceiptDate: date(sr, 'receiptdate'),
      additionalDocumentsAvailable: v(sr, 'additionaldocument') === '1',
      documents:
        v(sr, 'documentlist') !== undefined ? [{ description: v(sr, 'documentlist') }] : [],
      fulfilExpeditedCriteria: yn(fulfil) ?? { nullFlavor: 'NI' },
      worldwideUniqueId: v(sr, 'companynumb'),
      firstSender: '2',
      otherCaseIdentifiers: v(sr, 'duplicate') === '1' ? true : undefined,
      otherIdentifiers: kids(sr, 'reportduplicate').map((d) => ({
        source: v(d, 'duplicatesource'),
        caseId: v(d, 'duplicatenumb'),
      })),
      linkedReports: kids(sr, 'linkedreport').map((l) => v(l, 'linkreportnumb')),
      nullificationAmendment: v(sr, 'casenullification') === '1' ? '1' : undefined,
      nullificationReason: v(sr, 'nullificationreason'),
      primarySources: realSources.map((p, i) => {
        const [
          title,
          givenName,
          middleName,
          familyName,
          organisation,
          department,
          street,
          city,
          state,
          postcode,
          country,
          qualification,
        ] = REPORTER_FIELDS.map((f) => v(p, f));
        return {
          title,
          givenName,
          middleName,
          familyName,
          organisation,
          department,
          street,
          city,
          state,
          postcode,
          country,
          qualification,
          primaryForRegulatory: i === 0,
        };
      }),
      sender: (() => {
        const s = kid(sr, 'sender');
        return {
          type: v(s, 'sendertype'),
          organisation: v(s, 'senderorganization'),
          department: v(s, 'senderdepartment'),
          title: v(s, 'sendertitle'),
          givenName: v(s, 'sendergivename'),
          familyName: v(s, 'senderfamilyname'),
          street: v(s, 'senderstreetaddress'),
          city: v(s, 'sendercity'),
          state: v(s, 'senderstate'),
          postcode: v(s, 'senderpostcode'),
          country: v(s, 'sendercountrycode'),
          telephone: v(s, 'sendertel'),
          fax: v(s, 'senderfax'),
          email: v(s, 'senderemailaddress'),
        };
      })(),
      literature: sources
        .map((p) => v(p, 'literaturereference'))
        .filter((x) => x !== undefined)
        .map((reference) => ({ reference })),
      study:
        v(first, 'observestudytype') !== undefined
          ? {
              registrations: [],
              name: v(first, 'studyname'),
              sponsorStudyNumber: v(first, 'sponsorstudynumb'),
              studyType: v(first, 'observestudytype'),
            }
          : undefined,
    },
    d: {
      name: v(patient, 'patientinitial'),
      birthDate: date(patient, 'patientbirthdate'),
      ageAtOnset: qty(patient, 'patientonsetage', 'patientonsetageunit', AGE),
      gestationAtOnset: qty(patient, 'gestationperiod', 'gestationperiodunit', GESTATION),
      ageGroup: v(patient, 'patientagegroup'),
      weightKg: n(patient, 'patientweight'),
      heightCm: n(patient, 'patientheight'),
      sex: v(patient, 'patientsex'),
      lastMenstrualDate: date(patient, 'patientlastmenstrualdate'),
      medicalHistoryText: v(patient, 'patientmedicalhistorytext'),
      medicalHistory: history(kids(patient, 'medicalhistoryepisode'), 'patient'),
      pastDrugs: kids(patient, 'patientpastdrugtherapy').map((p) => ({
        name: v(p, 'patientdrugname'),
        startDate: date(p, 'patientdrugstartdate'),
        endDate: date(p, 'patientdrugenddate'),
        indication: term(p, 'patientindicationmeddraversion', 'patientdrugindication'),
        reaction: term(p, 'patientdrgreactionmeddraversion', 'patientdrugreaction'),
      })),
      death: death
        ? {
            date: date(death, 'patientdeathdate'),
            autopsyDone: autopsy === '3' ? { nullFlavor: 'UNK' } : yn(autopsy),
            reportedCauses: kids(death, 'patientdeathcause').map((x) =>
              termOrText(x, 'patientdeathreportmeddraversion', 'patientdeathreport'),
            ),
            autopsyCauses: kids(death, 'patientautopsy').map((x) =>
              termOrText(x, 'patientdetermautopsmeddraversion', 'patientdetermineautopsy'),
            ),
          }
        : undefined,
      parent: parent
        ? {
            name: v(parent, 'parentidentification'),
            birthDate: date(parent, 'parentbirthdate'),
            age: qty(parent, 'parentage', 'parentageunit', AGE),
            lastMenstrualDate: date(parent, 'parentlastmenstrualdate'),
            weightKg: n(parent, 'parentweight'),
            heightCm: n(parent, 'parentheight'),
            sex: v(parent, 'parentsex'),
            medicalHistoryText: v(parent, 'parentmedicalrelevanttext'),
            medicalHistory: history(kids(parent, 'parentmedicalhistoryepisode'), 'parent'),
          }
        : undefined,
    },
    e: reactions,
    f: kids(patient, 'test').map((t) => {
      const result = v(t, 'testresult');
      const numeric = result !== undefined && /^-?\d+(\.\d+)?$/.test(result);
      return {
        date: date(t, 'testdate'),
        name: v(t, 'testname'),
        resultValue: numeric ? Number(result) : undefined,
        resultUnit: v(t, 'testunit'),
        resultText: numeric ? undefined : result,
        normalLow: v(t, 'lowtestrange'),
        normalHigh: v(t, 'hightestrange'),
        moreInformationAvailable: yn(v(t, 'moreinformation')),
      };
    }),
    g: kids(patient, 'drug').map((g, k) => {
      const dosage = prune({
        numberOfUnitsInInterval: n(g, 'drugintervaldosageunitnumb'),
        intervalUnit: DURATION[v(g, 'drugintervaldosagedefinition') ?? ''],
        startDate: date(g, 'drugstartdate'),
        endDate: date(g, 'drugenddate'),
        duration: qty(g, 'drugtreatmentduration', 'drugtreatmentdurationunit', DURATION),
        batchNumber: v(g, 'drugbatchnumb'),
        dosageText: v(g, 'drugdosagetext'),
        doseFormText: v(g, 'drugdosageform'),
        routeTermId: v(g, 'drugadministrationroute'),
      });
      const groups = new Map<string, Obj & { reactionId: string; causality: Obj[] }>();
      for (const rel of kids(g, 'drugreactionrelatedness')) {
        const rid = reactionByCode(v(rel, 'drugreactionasses')) ?? 'R1';
        const grp = groups.get(rid) ?? { reactionId: rid, causality: [] };
        grp.causality.push({
          source: v(rel, 'drugassessmentsource'),
          method: v(rel, 'drugassessmentmethod'),
          result: v(rel, 'drugresult'),
        });
        groups.set(rid, grp);
      }
      const assessments = sortAssessments(
        [...groups.values()] as never,
        reactions as never,
      ) as unknown as Obj[];
      const onsetFromStart = qty(g, 'drugstartperiod', 'drugstartperiodunit', DURATION);
      const onsetFromLastDose = qty(g, 'druglastperiod', 'druglastperiodunit', DURATION);
      const recurrence = RECURRENCE[v(g, 'drugrecurreadministration') ?? ''];
      if (onsetFromStart || onsetFromLastDose || recurrence) {
        const target = assessments[0] ?? { reactionId: 'R1', causality: [] };
        if (!assessments.length) assessments.push(target);
        Object.assign(target, { onsetFromStart, onsetFromLastDose, recurrence });
      }
      const indVersion = v(g, 'drugindicationmeddraversion');
      const ind = v(g, 'drugindication');
      return {
        id: `G${k + 1}`,
        role: v(g, 'drugcharacterization'),
        nameAsReported: v(g, 'medicinalproduct'),
        substances: kids(g, 'activesubstance').map((s) => ({ name: v(s, 'activesubstancename') })),
        countryObtained: v(g, 'obtaindrugcountry'),
        authorisationNumber: v(g, 'drugauthorizationnumb'),
        authorisationCountry: v(g, 'drugauthorizationcountry'),
        mahName: v(g, 'drugauthorizationholder'),
        dosages: Object.keys(dosage).length ? [dosage] : [],
        gestationAtExposure: qty(
          g,
          'reactiongestationperiod',
          'reactiongestationperiodunit',
          GESTATION,
        ),
        indications:
          ind === undefined
            ? []
            : [
                indVersion !== undefined
                  ? { term: { version: indVersion, code: ind } }
                  : { text: ind },
              ],
        actionTaken: ACTION[v(g, 'actiondrug') ?? ''],
        reactionAssessments: assessments,
        additionalInfoCodes: [],
        additionalInfoText: v(g, 'drugadditional'),
      };
    }),
    h: (() => {
      const s = kid(patient, 'summary');
      const dx = term(s, 'senderdiagnosismeddraversion', 'senderdiagnosis');
      return {
        narrative: v(s, 'narrativeincludeclinical') ?? '',
        reporterComments: v(s, 'reportercomment'),
        senderDiagnoses: dx ? [dx] : [],
        senderComments: v(s, 'sendercomment'),
        summaries: [],
      };
    })(),
  };
}

export interface R2ParseResult {
  batch?: Batch;
  issues: ValidationIssue[];
}

export function parseR2(xml: string): R2ParseResult {
  const root = parseXml(xml);
  if (root.name !== 'ichicsr') {
    return {
      issues: [
        {
          ruleId: 'PARSE-R2',
          path: '/',
          severity: 'error',
          message: 'élément racine ichicsr attendu',
        },
      ],
    };
  }
  const header = kid(root, 'ichicsrmessageheader');
  const batchNumber = v(header, 'messagenumb');
  const senderId = v(header, 'messagesenderidentifier');
  const receiverId = v(header, 'messagereceiveridentifier');
  const transmissionTime = date(header, 'messagedate');
  const raw = prune({
    batchNumber,
    senderId,
    receiverId,
    transmissionTime,
    messages: kids(root, 'safetyreport').map((sr, i) => ({
      messageNumber: `${batchNumber}-${i + 1}`,
      senderId,
      receiverId,
      creationTime: transmissionTime,
      icsr: safetyReport(sr),
    })),
  });
  const parsed = BatchSchema.safeParse(raw);
  if (!parsed.success) return { issues: zodIssues(parsed.error) };
  return { batch: prune(parsed.data), issues: [] };
}
