/**
 * Sérialiseur E2B(R2) (repli, `HC_CV_FORMAT = R2`) : `ichicsr` selon la DTD ICH ICSR 2.1.
 * Il émet la projection `projectToR2` (voir `../mapping.ts`, statut « à confirmer »).
 * Les noms d'éléments suivent la spec M1 §10.1 ; l'ordre et les éléments non cités par la spec
 * restent à vérifier contre la DTD 2.1 (non disponible lors de la construction).
 */
import { el, toXml, type XmlChild, type XmlElement } from '../../xml/builder.js';
import {
  SERIOUSNESS_KEYS,
  isNullFlavored,
  type BatchInput,
  type Icsr,
  type MeddraTerm,
  type Quantity,
} from '../../model/index.js';
import type { ValidationIssue } from '../../validation/report.js';
import {
  ACTION_R3_TO_R2,
  AGE_UNIT_R3_TO_R2,
  DURATION_UNIT_R3_TO_R2,
  GESTATION_UNIT_R3_TO_R2,
  OUTCOME_R3_TO_R2,
  RECURRENCE_R3_TO_R2,
  projectToR2,
} from '../mapping.js';

const t = (name: string, v: string | number | undefined): XmlElement | undefined =>
  v === undefined ? undefined : el(name, {}, String(v));

const yn = (v: boolean | undefined) => (v === undefined ? undefined : v ? '1' : '2');

/** Code de format de date R2 selon la précision (non vérifié : 102, 610, 602, 204). */
export function dateFormat(v: string): string {
  return v.length === 4 ? '602' : v.length === 6 ? '610' : v.length === 8 ? '102' : '204';
}

/** `<xxxformat>` + `<xxx>` ; les TS longs sont émis sur 14 chiffres (UTC, sans fuseau). */
function date(formatName: string, name: string, v: string | undefined): XmlChild[] {
  if (v === undefined) return [];
  const digits = v.replace(/[+-]\d{4}$/, '');
  return [t(formatName, dateFormat(digits)), t(name, digits)];
}

function qty(
  numName: string,
  unitName: string,
  q: Quantity | undefined,
  table: Record<string, string>,
): XmlChild[] {
  if (!q || table[q.unit] === undefined) return [];
  return [t(numName, q.value), t(unitName, table[q.unit])];
}

const term = (versionName: string, name: string, m: MeddraTerm | undefined): XmlChild[] =>
  m ? [t(versionName, m.version), t(name, m.code)] : [];

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

function safetyReport(icsr: Icsr): XmlElement {
  const { c, d, e, f, g, h } = icsr;
  const seriousKeys = SERIOUSNESS_KEYS.filter((k) => e[0]?.seriousness[k]);
  const serious = seriousKeys.length > 0;
  const flag = (k: (typeof SERIOUSNESS_KEYS)[number]) =>
    serious ? (seriousKeys.includes(k) ? '1' : '2') : undefined;
  const first = c.primarySources[0];
  const litRefs = c.literature.map((l) => l.reference);
  const primarySources = c.primarySources.map((p, i) =>
    el(
      'primarysource',
      {},
      t('reportertitle', str(p.title)),
      t('reportergivename', str(p.givenName)),
      t('reportermiddlename', str(p.middleName)),
      t('reporterfamilyname', str(p.familyName)),
      t('reporterorganization', str(p.organisation)),
      t('reporterdepartment', str(p.department)),
      t('reporterstreet', str(p.street)),
      t('reportercity', str(p.city)),
      t('reporterstate', str(p.state)),
      t('reporterpostcode', str(p.postcode)),
      t('reportercountry', p.country),
      t('qualification', str(p.qualification)),
      t('literaturereference', litRefs[i]),
      i === 0 && c.study
        ? [
            t('studyname', str(c.study.name)),
            t('sponsorstudynumb', str(c.study.sponsorStudyNumber)),
            t('observestudytype', c.study.studyType),
          ]
        : undefined,
    ),
  );
  // Références de littérature au-delà du nombre de sources : entrées `primarysource` dédiées.
  const extraLit = litRefs
    .slice(c.primarySources.length)
    .map((r) => el('primarysource', {}, t('literaturereference', r)));
  const s = c.sender;
  const parent = d.parent;
  const history = (tag: string, prefix: '' | 'parent', list: Icsr['d']['medicalHistory']) =>
    list.map((m) =>
      el(
        tag,
        {},
        term(
          `${prefix || 'patient'}episodenamemeddraversion`,
          `${prefix || 'patient'}episodename`,
          m.term,
        ),
        date(
          `${prefix || 'patient'}medicalstartdateformat`,
          `${prefix || 'patient'}medicalstartdate`,
          str(m.startDate),
        ),
        t(
          `${prefix || 'patient'}medicalcontinue`,
          isNullFlavored(m.continuing) ? '3' : yn(m.continuing),
        ),
        date(
          `${prefix || 'patient'}medicalenddateformat`,
          `${prefix || 'patient'}medicalenddate`,
          str(m.endDate),
        ),
        t(`${prefix || 'patient'}medicalcomment`, m.comments),
      ),
    );
  const cause = (vName: string, name: string, x: { term?: MeddraTerm; text?: string }) =>
    x.term ? term(vName, name, x.term) : [t(name, x.text)];

  return el(
    'safetyreport',
    {},
    t('safetyreportid', c.safetyReportId),
    t('primarysourcecountry', first?.country),
    t('occurcountry', e[0]?.country),
    date('transmissiondateformat', 'transmissiondate', c.transmissionDate),
    t('reporttype', c.reportType),
    t('serious', serious ? '1' : '2'),
    t('seriousnessdeath', flag('death')),
    t('seriousnesslifethreatening', flag('lifeThreatening')),
    t('seriousnesshospitalization', flag('hospitalisation')),
    t('seriousnessdisabling', flag('disabling')),
    t('seriousnesscongenitalanomali', flag('congenitalAnomaly')),
    t('seriousnessother', flag('otherMedicallyImportant')),
    date('receivedateformat', 'receivedate', c.initialReceiptDate),
    date('receiptdateformat', 'receiptdate', c.latestReceiptDate),
    t('additionaldocument', yn(c.additionalDocumentsAvailable)),
    t('documentlist', c.documents[0]?.description),
    t(
      'fulfillexpeditecriteria',
      isNullFlavored(c.fulfilExpeditedCriteria) ? undefined : yn(c.fulfilExpeditedCriteria),
    ),
    t('companynumb', c.worldwideUniqueId),
    t('duplicate', c.otherCaseIdentifiers === true ? '1' : undefined),
    t('casenullification', c.nullificationAmendment === '1' ? '1' : undefined),
    t('nullificationreason', c.nullificationAmendment === '1' ? c.nullificationReason : undefined),
    t('medicallyconfirm', yn(e[0]?.medicallyConfirmed)),
    c.otherIdentifiers.map((o) =>
      el('reportduplicate', {}, t('duplicatesource', o.source), t('duplicatenumb', o.caseId)),
    ),
    c.linkedReports.map((r) => el('linkedreport', {}, t('linkreportnumb', r))),
    primarySources,
    extraLit,
    el(
      'sender',
      {},
      t('sendertype', s.type),
      t('senderorganization', s.organisation),
      t('senderdepartment', s.department),
      t('sendertitle', s.title),
      t('sendergivename', s.givenName),
      t('senderfamilyname', s.familyName),
      t('senderstreetaddress', s.street),
      t('sendercity', s.city),
      t('senderstate', s.state),
      t('senderpostcode', s.postcode),
      t('sendercountrycode', s.country),
      t('sendertel', s.telephone),
      t('senderfax', s.fax),
      t('senderemailaddress', s.email),
    ),
    el(
      'patient',
      {},
      t('patientinitial', str(d.name)),
      date('patientbirthdateformat', 'patientbirthdate', str(d.birthDate)),
      qty('patientonsetage', 'patientonsetageunit', d.ageAtOnset, AGE_UNIT_R3_TO_R2),
      qty('gestationperiod', 'gestationperiodunit', d.gestationAtOnset, GESTATION_UNIT_R3_TO_R2),
      t('patientagegroup', d.ageGroup),
      t('patientweight', d.weightKg),
      t('patientheight', d.heightCm),
      t('patientsex', str(d.sex)),
      date('lastmenstrualdateformat', 'patientlastmenstrualdate', d.lastMenstrualDate),
      t('patientmedicalhistorytext', d.medicalHistoryText),
      history('medicalhistoryepisode', '', d.medicalHistory),
      d.pastDrugs.map((p) =>
        el(
          'patientpastdrugtherapy',
          {},
          t('patientdrugname', p.name),
          date('patientdrugstartdateformat', 'patientdrugstartdate', str(p.startDate)),
          date('patientdrugenddateformat', 'patientdrugenddate', str(p.endDate)),
          term('patientindicationmeddraversion', 'patientdrugindication', p.indication),
          term('patientdrgreactionmeddraversion', 'patientdrugreaction', p.reaction),
        ),
      ),
      d.death
        ? el(
            'patientdeath',
            {},
            date('patientdeathdateformat', 'patientdeathdate', str(d.death.date)),
            t(
              'patientautopsyyesno',
              isNullFlavored(d.death.autopsyDone) ? '3' : yn(d.death.autopsyDone),
            ),
            d.death.reportedCauses.map((x) =>
              el(
                'patientdeathcause',
                {},
                cause('patientdeathreportmeddraversion', 'patientdeathreport', x),
              ),
            ),
            d.death.autopsyCauses.map((x) =>
              el(
                'patientautopsy',
                {},
                cause('patientdetermautopsmeddraversion', 'patientdetermineautopsy', x),
              ),
            ),
          )
        : undefined,
      parent
        ? el(
            'parent',
            {},
            t('parentidentification', str(parent.name)),
            date('parentbirthdateformat', 'parentbirthdate', str(parent.birthDate)),
            qty('parentage', 'parentageunit', parent.age, AGE_UNIT_R3_TO_R2),
            date(
              'parentlastmenstrualdateformat',
              'parentlastmenstrualdate',
              parent.lastMenstrualDate,
            ),
            t('parentweight', parent.weightKg),
            t('parentheight', parent.heightCm),
            t('parentsex', str(parent.sex)),
            t('parentmedicalrelevanttext', parent.medicalHistoryText),
            history('parentmedicalhistoryepisode', 'parent', parent.medicalHistory),
          )
        : undefined,
      e.map((r) =>
        el(
          'reaction',
          {},
          t('primarysourcereaction', r.primarySourceReaction),
          term('reactionmeddraversionllt', 'reactionmeddrallt', r.term),
          t('termhighlighted', r.termHighlighted),
          date('reactionstartdateformat', 'reactionstartdate', str(r.startDate)),
          date('reactionenddateformat', 'reactionenddate', str(r.endDate)),
          qty('reactionduration', 'reactiondurationunit', r.duration, DURATION_UNIT_R3_TO_R2),
          t('reactionoutcome', OUTCOME_R3_TO_R2[r.outcome]),
        ),
      ),
      f.map((x) =>
        el(
          'test',
          {},
          date('testdateformat', 'testdate', str(x.date)),
          t('testname', x.name),
          t('testresult', x.resultValue ?? x.resultText),
          t('testunit', x.resultUnit),
          t('lowtestrange', x.normalLow),
          t('hightestrange', x.normalHigh),
          t('moreinformation', yn(x.moreInformationAvailable)),
        ),
      ),
      g.map((x) => {
        const dose = x.dosages[0];
        const a0 = x.reactionAssessments[0];
        const ind = x.indications[0];
        return el(
          'drug',
          {},
          t('drugcharacterization', x.role),
          t('medicinalproduct', x.nameAsReported),
          t('obtaindrugcountry', x.countryObtained),
          t('drugbatchnumb', dose?.batchNumber),
          t('drugauthorizationnumb', x.authorisationNumber),
          t('drugauthorizationcountry', x.authorisationCountry),
          t('drugauthorizationholder', x.mahName),
          t('drugintervaldosageunitnumb', dose?.numberOfUnitsInInterval),
          t(
            'drugintervaldosagedefinition',
            dose?.intervalUnit !== undefined
              ? DURATION_UNIT_R3_TO_R2[dose.intervalUnit]
              : undefined,
          ),
          t('drugdosagetext', dose?.dosageText),
          t('drugdosageform', dose?.doseFormText),
          t('drugadministrationroute', dose?.routeTermId),
          qty(
            'reactiongestationperiod',
            'reactiongestationperiodunit',
            x.gestationAtExposure,
            GESTATION_UNIT_R3_TO_R2,
          ),
          ind?.term
            ? term('drugindicationmeddraversion', 'drugindication', ind.term)
            : t('drugindication', ind?.text),
          date('drugstartdateformat', 'drugstartdate', str(dose?.startDate)),
          qty('drugstartperiod', 'drugstartperiodunit', a0?.onsetFromStart, DURATION_UNIT_R3_TO_R2),
          qty(
            'druglastperiod',
            'druglastperiodunit',
            a0?.onsetFromLastDose,
            DURATION_UNIT_R3_TO_R2,
          ),
          date('drugenddateformat', 'drugenddate', str(dose?.endDate)),
          qty(
            'drugtreatmentduration',
            'drugtreatmentdurationunit',
            dose?.duration,
            DURATION_UNIT_R3_TO_R2,
          ),
          t('actiondrug', x.actionTaken !== undefined ? ACTION_R3_TO_R2[x.actionTaken] : undefined),
          t(
            'drugrecurreadministration',
            a0?.recurrence !== undefined ? RECURRENCE_R3_TO_R2[a0.recurrence] : undefined,
          ),
          t('drugadditional', x.additionalInfoText),
          x.reactionAssessments.flatMap((a) => {
            const r = e.find((y) => y.id === a.reactionId);
            return a.causality.map((cz) =>
              el(
                'drugreactionrelatedness',
                {},
                term('drugreactionassesmeddraversion', 'drugreactionasses', r?.term),
                t('drugassessmentsource', cz.source),
                t('drugassessmentmethod', cz.method),
                t('drugresult', cz.result),
              ),
            );
          }),
          x.substances.map((sub) => el('activesubstance', {}, t('activesubstancename', sub.name))),
        );
      }),
      el(
        'summary',
        {},
        t('narrativeincludeclinical', h.narrative),
        t('reportercomment', h.reporterComments),
        term('senderdiagnosismeddraversion', 'senderdiagnosis', h.senderDiagnoses[0]),
        t('sendercomment', h.senderComments),
      ),
    ),
  );
}

export interface R2Result {
  xml: string;
  warnings: ValidationIssue[];
}

export function serializeR2(input: BatchInput, lang = 'en'): R2Result {
  const { batch, warnings } = projectToR2(input);
  const root = el(
    'ichicsr',
    { lang },
    el(
      'ichicsrmessageheader',
      {},
      t('messagetype', 'ichicsr'),
      t('messageformatversion', '2.1'),
      t('messageformatrelease', '2.0'),
      t('messagenumb', batch.batchNumber),
      t('messagesenderidentifier', batch.senderId),
      t('messagereceiveridentifier', batch.receiverId),
      t('messagedateformat', '204'),
      t('messagedate', batch.transmissionTime.replace(/[+-]\d{4}$/, '')),
    ),
    batch.messages.map((m) => safetyReport(m.icsr)),
  );
  // Aucune déclaration DOCTYPE : l'identifiant système de la DTD 2.1 attendu par le BGRPC est
  // à confirmer (Q-01) ; la validation DTD se fait hors document (`validateR2Dtd`).
  return { xml: toXml(root), warnings };
}
