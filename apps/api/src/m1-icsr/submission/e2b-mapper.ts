/**
 * Correspondance cas M1 → modèle canonique E2B de `@biovigil/e2b` (§10.1 de la spec M1).
 *
 * Minimisation (Loi 25, QO-07) : M1 ne déchiffre aucune PII pour l'E2B. Les champs chiffrés
 * présents (identité et coordonnées du déclarant, initiales et date de naissance du patient) sont
 * transmis en `nullFlavor = MSK` ; le profil Santé Canada les masquerait de toute façon par défaut
 * (`TRANSMIT_REPORTER_IDENTITY_TO_HC`, `TRANSMIT_PATIENT_DOB_TO_HC` à `false`).
 *
 * @packageDocumentation
 */
import type { IcsrInput } from '@biovigil/e2b';
import type {
  ActionTaken,
  AgeGroup,
  AgeUnit,
  DrugRole,
  Outcome,
  ReporterQualification,
  ReportType,
  Rechallenge,
  Sex,
} from '@biovigil/contracts/m1';
import type { CaseRecord, CodedTerm, VersionRecord, VersionSections } from '../store/model.js';

const MSK = { nullFlavor: 'MSK' } as const;
const UNK = { nullFlavor: 'UNK' } as const;

/** C.1.3 (type de rapport). */
export const REPORT_TYPE_CODE: Record<ReportType, string> = {
  spontaneous: '1',
  study: '2',
  other: '3',
  not_available: '4',
};
/** C.2.r.4 (qualification). */
export const QUALIFICATION_CODE: Record<Exclude<ReporterQualification, 'unknown'>, string> = {
  physician: '1',
  pharmacist: '2',
  other_hcp: '3',
  lawyer: '4',
  consumer: '5',
};
/** D.5 (sexe). */
const SEX_CODE: Partial<Record<Sex, string>> = { male: '1', female: '2' };
/** D.2.2b (UCUM). */
const AGE_UNIT_UCUM: Record<AgeUnit, string> = {
  decade: '10.a',
  year: 'a',
  month: 'mo',
  week: 'wk',
  day: 'd',
  hour: 'h',
};
/** D.2.3. */
const AGE_GROUP_CODE: Record<AgeGroup, string> = {
  neonate: '1',
  infant: '2',
  child: '3',
  adolescent: '4',
  adult: '5',
  elderly: '6',
};
/** E.i.7. */
const OUTCOME_CODE: Record<Outcome, string> = {
  recovered: '1',
  recovering: '2',
  not_recovered: '3',
  recovered_with_sequelae: '4',
  fatal: '5',
  unknown: '0',
};
/** G.k.1. */
const ROLE_CODE: Record<DrugRole, string> = {
  suspect: '1',
  concomitant: '2',
  interacting: '3',
  not_administered: '4',
};
/** G.k.8. */
const ACTION_CODE: Record<ActionTaken, string> = {
  withdrawn: '1',
  dose_reduced: '2',
  dose_increased: '3',
  dose_not_changed: '4',
  unknown: '0',
  not_applicable: '9',
};
/** G.k.9.i.4. */
const RECHALLENGE_CODE: Record<Rechallenge, string> = {
  yes_recurred: '1',
  yes_not_recurred: '2',
  yes_unknown: '3',
  not_done: '4',
};

/** Date partielle ISO (`AAAA`, `AAAA-MM`, `AAAA-MM-JJ`) → HL7 TS. */
export function hl7Date(d: string | undefined): string | undefined {
  if (!d) return undefined;
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(d.slice(0, 10));
  return m ? `${m[1]}${m[2] ?? ''}${m[3] ?? ''}` : undefined;
}

/** Instant ISO → date HL7 `AAAAMMJJ` (UTC). */
export function hl7Day(iso: string): string {
  return iso.slice(0, 10).replace(/-/g, '');
}

const term = (t: CodedTerm) => ({ version: t.meddraVersion, code: String(t.lltCode) });
const clean = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Expéditeur (C.3) : organisation, jamais une personne. */
export interface SenderInfo {
  organisation: string;
  department?: string;
  country?: string;
}

/** Modèle canonique d'une version de cas. */
export function caseToIcsr(
  c: CaseRecord,
  v: VersionRecord,
  s: VersionSections,
  sender: SenderInfo,
): IcsrInput {
  const reactionId = (seq: number) => `R${seq}`;
  const patient = s.patient;
  const deathReactions = s.reactions.filter((r) => r.seriousDeath);
  return {
    c: {
      safetyReportId: c.safetyReportId,
      // Remplacé par l'horodatage de génération (`buildHcMessage`).
      transmissionDate: hl7Day(v.createdAt),
      reportType: REPORT_TYPE_CODE[c.reportType],
      initialReceiptDate: hl7Day(c.initialReceiptAt),
      latestReceiptDate: hl7Day(v.latestInfoAt),
      additionalDocumentsAvailable: s.attachments.length > 0,
      documents: s.attachments.map((a) => ({ description: a.documentTitle })),
      fulfilExpeditedCriteria: s.decisions.some((d) => d.required && d.destination === 'HC_CV'),
      worldwideUniqueId: c.worldwideUid,
      firstSender: String(c.firstSender),
      ...(v.kind === 'nullification'
        ? {
            nullificationAmendment: '1' as const,
            nullificationReason: v.nullificationReason ?? 'nullification',
          }
        : v.kind === 'amendment'
          ? { nullificationAmendment: '2' as const, nullificationReason: v.changeSummary }
          : {}),
      primarySources: s.reporters.map((r) =>
        clean({
          title: r.title ? MSK : undefined,
          givenName: r.givenName ? MSK : undefined,
          familyName: r.familyName ? MSK : undefined,
          organisation: r.organisation ? MSK : undefined,
          department: r.department ? MSK : undefined,
          street: r.street ? MSK : undefined,
          city: r.city ? MSK : undefined,
          state: r.province ? MSK : undefined,
          postcode: r.postcode ? MSK : undefined,
          telephone: r.phone ? MSK : undefined,
          country: r.country,
          qualification: r.qualification === 'unknown' ? UNK : QUALIFICATION_CODE[r.qualification],
          primaryForRegulatory: r.isPrimaryForRegulatory,
        }),
      ),
      sender: clean({
        type: '2',
        organisation: sender.organisation,
        department: sender.department,
        country: sender.country,
      }),
      literature: s.literatureRefs.map((l) => ({ reference: l.citation })),
      ...(s.study
        ? {
            study: clean({
              registrations: s.study.registrations.map((x) => ({
                number: x.number,
                country: x.country,
              })),
              name: s.study.studyName,
              sponsorStudyNumber: s.study.sponsorStudyNo,
              studyType: String(s.study.studyTypeCode ?? 3),
            }),
          }
        : {}),
    },
    d: patient
      ? clean({
          name: patient.initials ? MSK : undefined,
          birthDate: patient.birthDate ? MSK : undefined,
          ageAtOnset: patient.ageAtOnset
            ? { value: patient.ageAtOnset.value, unit: AGE_UNIT_UCUM[patient.ageAtOnset.unit] }
            : undefined,
          ageGroup: patient.ageGroup ? AGE_GROUP_CODE[patient.ageGroup] : undefined,
          weightKg: patient.weightKg,
          heightCm: patient.heightCm,
          sex: SEX_CODE[patient.sex] ?? (patient.sex === 'masked' ? MSK : UNK),
          medicalHistory: patient.medicalHistory.map((h) =>
            clean({
              term: term(h.term),
              startDate: hl7Date(h.startDate),
              continuing: h.continuing,
              endDate: hl7Date(h.endDate),
              comments: h.comments,
              familyHistory: h.familyHistory,
            }),
          ),
          medicalHistoryText: patient.medicalHistoryText,
          concomitantTherapies: patient.concomitantTherapies,
          pastDrugs: patient.pastDrugs.map((p) =>
            clean({
              name: p.nameAsReported,
              startDate: hl7Date(p.startDate),
              endDate: hl7Date(p.endDate),
              indication: p.indication ? term(p.indication) : undefined,
              reaction: p.reaction ? term(p.reaction) : undefined,
            }),
          ),
          ...(deathReactions.length || patient.deathCauses.length
            ? {
                death: clean({
                  date: patient.deathDate ? MSK : undefined,
                  reportedCauses: patient.deathCauses
                    .filter((d) => d.kind === 'reported')
                    .map((d) => clean({ term: term(d.term), text: d.freeText })),
                  autopsyDone: patient.autopsyDone,
                  autopsyCauses: patient.deathCauses
                    .filter((d) => d.kind === 'autopsy')
                    .map((d) => clean({ term: term(d.term), text: d.freeText })),
                }),
              }
            : {}),
        })
      : { name: MSK },
    e: s.reactions.map((r) =>
      clean({
        id: reactionId(r.seq),
        primarySourceReaction: r.verbatim,
        primarySourceLanguage: /^[a-z]{3}$/.test(r.verbatimLanguage)
          ? r.verbatimLanguage
          : undefined,
        translation: r.translation,
        term: { version: r.meddraVersion, code: String(r.lltCode) },
        termHighlighted: r.termHighlighted !== undefined ? String(r.termHighlighted) : undefined,
        seriousness: clean({
          death: r.seriousDeath ? (true as const) : undefined,
          lifeThreatening: r.seriousLifeThreat ? (true as const) : undefined,
          hospitalisation: r.seriousHospital ? (true as const) : undefined,
          disabling: r.seriousDisability ? (true as const) : undefined,
          congenitalAnomaly: r.seriousCongenital ? (true as const) : undefined,
          otherMedicallyImportant: r.seriousOtherMedical ? (true as const) : undefined,
        }),
        startDate: hl7Date(r.startDate),
        endDate: hl7Date(r.endDate),
        duration: r.duration,
        outcome: OUTCOME_CODE[r.outcome],
        medicallyConfirmed: r.medicallyConfirmed,
        country: r.country,
      }),
    ),
    f: s.tests.flatMap((t) => {
      const name = (t as { name?: unknown }).name;
      return typeof name === 'string' && name ? [{ name }] : [];
    }),
    g: s.products.map((p) =>
      clean({
        id: `G${p.seq}`,
        role: ROLE_CODE[p.role],
        nameAsReported: p.nameAsReported,
        substances: p.substances.map((x) =>
          clean({
            name: x.name,
            termId: x.termId,
            strength:
              x.strength !== undefined && x.unit ? { value: x.strength, unit: x.unit } : undefined,
          }),
        ),
        countryObtained: p.countryObtained,
        authorisationNumber: p.authorisationNumber,
        authorisationCountry: p.authorisationCountry,
        mahName: p.mahName,
        dosages: p.dosages.map((d) =>
          clean({
            dose:
              d.doseValue !== undefined && d.doseUnit
                ? { value: d.doseValue, unit: d.doseUnit }
                : undefined,
            numberOfUnitsInInterval: d.intervalValue,
            intervalUnit: d.intervalUnit,
            startDate: hl7Date(d.startDate),
            endDate: hl7Date(d.endDate),
            batchNumber: d.batchLot,
            dosageText: d.dosageText,
            doseFormText: d.doseFormText,
            routeText: d.routeText,
          }),
        ),
        cumulativeDose: p.cumulativeDose,
        gestationAtExposure: p.gestationAtExposure,
        indications: p.indications.map((i) =>
          clean({ text: i.asReported, term: i.term ? term(i.term) : undefined }),
        ),
        actionTaken: p.actionTaken ? ACTION_CODE[p.actionTaken] : undefined,
        reactionAssessments: s.reactions
          .map((r) => {
            const cs = s.causalities.filter(
              (c) => c.productSeq === p.seq && c.reactionSeq === r.seq,
            );
            const first = cs[0];
            if (!first) return undefined;
            return clean({
              reactionId: reactionId(r.seq),
              onsetFromStart: first.onsetFromStart,
              onsetFromLastDose: first.onsetFromLastDose,
              recurrence: first.rechallenge ? RECHALLENGE_CODE[first.rechallenge] : undefined,
              causality: cs.map((c) => ({
                source: c.source,
                method: c.method,
                result: c.result,
              })),
            });
          })
          .filter((x): x is NonNullable<typeof x> => x !== undefined),
        additionalInfoCodes: p.additionalInfoCodes.map(String),
        additionalInfoText: p.additionalInfoText,
      }),
    ),
    h: clean({
      narrative: s.narrative?.narrativeEn ?? '',
      reporterComments: s.narrative?.reporterComments,
      senderDiagnoses: (s.narrative?.senderDiagnosis ?? []).map(term),
      senderComments: s.narrative?.senderComments,
      summaries: s.narrative?.narrativeFr
        ? [{ text: s.narrative.narrativeFr, language: 'fre' }]
        : [],
    }),
  };
}
