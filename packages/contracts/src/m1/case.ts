/**
 * DTO des cas et de leurs versions (`/api/v1/m1/cases…`, M1 §3.3, §5, §7) : sections cliniques
 * C à H (E2B(R3)), correctif partiel, versions, transitions, triage, causalité, récit,
 * signatures, annulation.
 *
 * Deux formes par section : l'**entrée** (`…InputSchema`, PII en clair, marquée `[PII]`) et la
 * **sortie** (`…ViewSchema`, PII masquée par défaut : `{masked: true}` tant qu'aucun démasquage
 * motivé n'a eu lieu).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  isoInstantSchema,
  pageRequestQuerySchema,
  reasonSchema,
  sha256HexSchema,
  uuidSchema,
} from '../common.js';
import { csvQuery } from '../api/m0/schemas.js';
import { esignProofSchema } from '../esign.js';
import { countryCodeSchema } from '../referentials.js';
import { RULE_CODE_PATTERN } from '../deadlines.js';
import {
  actionTakenSchema,
  ageGroupSchema,
  ageUnitSchema,
  caseSectionSchema,
  caseStatusSchema,
  causalityMethodSchema,
  causalitySourceSchema,
  destinationSchema,
  drugRoleSchema,
  outcomeSchema,
  rechallengeSchema,
  reportTypeSchema,
  reporterQualificationSchema,
  seriousnessSourceSchema,
  sexSchema,
  sourceNatureSchema,
  specialSituationSchema,
  versionKindSchema,
  versionStatusSchema,
} from './enums.js';
import {
  caseNumberSchema,
  iso639_2Schema,
  meddraCodedTermSchema,
  meddraVersionSchema,
  partialDateSchema,
  piiTextInput,
  piiTextOutput,
  shortCodeSchema,
  versionNoParamSchema,
  versionNoSchema,
} from './pii.js';

/** Code de règle M1 (`M1_…`). */
export const m1RuleCodeSchema = z
  .string()
  .regex(RULE_CODE_PATTERN)
  .refine((c) => c.startsWith('M1_'), 'règle M1 attendue');

/** Paramètres `{id}`. */
export const caseIdParamsSchema = z.object({ id: uuidSchema });
/** Paramètres `{id}/versions/{v}`. */
export const caseVersionParamsSchema = z.object({ id: uuidSchema, v: versionNoParamSchema });

const amount = z
  .object({ value: z.number().nonnegative(), unit: z.string().min(1).max(50) })
  .strict();

// ───────────────────────────── C.2 Déclarants ─────────────────────────────

const reporterBase = {
  seq: z.number().int().positive(),
  organisation: z.string().max(200).optional(),
  department: z.string().max(200).optional(),
  city: z.string().max(100).optional(),
  province: z.string().max(100).optional(),
  country: countryCodeSchema.optional(),
  qualification: reporterQualificationSchema,
  /** C.2.r.5 : exactement un par version (REQ-M1-037). */
  isPrimaryForRegulatory: z.boolean(),
  consentToContact: z.boolean().optional(),
  preferredLanguage: z.enum(['fr', 'en']).optional(),
};

/** Déclarant (C.2.r) en entrée. */
export const reporterInputSchema = z
  .object({
    ...reporterBase,
    title: piiTextInput(50).optional(),
    givenName: piiTextInput(200).optional(),
    familyName: piiTextInput(200).optional(),
    street: piiTextInput(300).optional(),
    postcode: piiTextInput(20).optional(),
    phone: piiTextInput(50).optional(),
    email: piiTextInput(320).optional(),
  })
  .strict();

/** Déclarant (C.2.r) en sortie. */
export const reporterViewSchema = z
  .object({
    id: uuidSchema,
    ...reporterBase,
    title: piiTextOutput(50).optional(),
    givenName: piiTextOutput(200).optional(),
    familyName: piiTextOutput(200).optional(),
    street: piiTextOutput(300).optional(),
    postcode: piiTextOutput(20).optional(),
    phone: piiTextOutput(50).optional(),
    email: piiTextOutput(320).optional(),
  })
  .strict();

// ───────────────────────────── D Patient ─────────────────────────────

const medicalHistorySchema = z
  .object({
    term: meddraCodedTermSchema,
    startDate: partialDateSchema.optional(),
    continuing: z.boolean().optional(),
    endDate: partialDateSchema.optional(),
    comments: z.string().max(2000).optional(),
    familyHistory: z.boolean().default(false),
  })
  .strict();

const pastDrugSchema = z
  .object({
    nameAsReported: z.string().min(1).max(250),
    startDate: partialDateSchema.optional(),
    endDate: partialDateSchema.optional(),
    indication: meddraCodedTermSchema.optional(),
    reaction: meddraCodedTermSchema.optional(),
  })
  .strict();

const deathCauseSchema = z
  .object({
    kind: z.enum(['reported', 'autopsy']),
    term: meddraCodedTermSchema,
    freeText: z.string().max(1000).optional(),
  })
  .strict();

const patientBase = {
  ageAtOnset: z
    .object({ value: z.number().nonnegative(), unit: ageUnitSchema })
    .strict()
    .optional(),
  gestationAtOnset: amount.optional(),
  ageGroup: ageGroupSchema.optional(),
  weightKg: z.number().positive().max(700).optional(),
  heightCm: z.number().positive().max(300).optional(),
  sex: sexSchema,
  /** D.7.2 : relu, sans identifiant. */
  medicalHistoryText: z.string().max(10000).optional(),
  concomitantTherapies: z.boolean().optional(),
  autopsyDone: z.boolean().optional(),
  medicalHistory: z.array(medicalHistorySchema).max(200).default([]),
  pastDrugs: z.array(pastDrugSchema).max(200).default([]),
  deathCauses: z.array(deathCauseSchema).max(50).default([]),
};

/** Patient (D) en entrée. */
export const patientInputSchema = z
  .object({
    ...patientBase,
    initials: piiTextInput(10, 'D.1').optional(),
    recordNumbers: z
      .array(
        z
          .object({
            kind: z.enum(['gp', 'specialist', 'hospital', 'investigation']),
            value: piiTextInput(100, 'D.1.1.x'),
          })
          .strict(),
      )
      .max(4)
      .optional(),
    birthDate: piiTextInput(10, 'D.2.1').optional(),
    lastMenstrualDate: piiTextInput(10, 'D.6').optional(),
    deathDate: piiTextInput(10, 'D.9.1').optional(),
    /** D.10 (parent) : texte structuré, chiffré côté application. */
    parent: piiTextInput(10000, 'D.10').optional(),
  })
  .strict();

/** Patient (D) en sortie. */
export const patientViewSchema = z
  .object({
    id: uuidSchema,
    ...patientBase,
    initials: piiTextOutput(10, 'D.1').optional(),
    recordNumbers: piiTextOutput(1000, 'D.1.1.x').optional(),
    birthDate: piiTextOutput(10, 'D.2.1').optional(),
    lastMenstrualDate: piiTextOutput(10, 'D.6').optional(),
    deathDate: piiTextOutput(10, 'D.9.1').optional(),
    parent: piiTextOutput(10000, 'D.10').optional(),
  })
  .strict();

// ───────────────────────────── G Produits ─────────────────────────────

/** Posologie (G.k.4.r). */
export const dosageSchema = z
  .object({
    doseValue: z.number().nonnegative().optional(),
    doseUnit: z.string().max(50).optional(),
    numberOfUnits: z.number().int().positive().optional(),
    intervalValue: z.number().positive().optional(),
    intervalUnit: z.string().max(50).optional(),
    startDate: partialDateSchema.optional(),
    endDate: partialDateSchema.optional(),
    /** G.k.4.r.7, indexé pour M4. */
    batchLot: z.string().max(64).optional(),
    dosageText: z.string().max(2000).optional(),
    doseFormText: z.string().max(200).optional(),
    doseFormTermId: z.string().max(50).optional(),
    doseFormTermIdVer: z.string().max(20).optional(),
    routeText: z.string().max(200).optional(),
    routeTermId: z.string().max(50).optional(),
    routeTermIdVer: z.string().max(20).optional(),
    parentRouteTermId: z.string().max(50).optional(),
  })
  .strict();

/** Produit (G.k) ; identique en entrée et en sortie (aucune PII). */
export const productSchema = z
  .object({
    id: uuidSchema.optional(),
    seq: z.number().int().positive(),
    role: drugRoleSchema,
    isBiomedProduct: z.boolean(),
    productPresentationId: uuidSchema.optional(),
    productId: uuidSchema.optional(),
    nameAsReported: z.string().min(1).max(250),
    substances: z
      .array(
        z
          .object({
            name: z.string().min(1).max(250),
            termIdVersion: z.string().max(20).optional(),
            termId: z.string().max(50).optional(),
            strength: z.number().nonnegative().optional(),
            unit: z.string().max(50).optional(),
          })
          .strict(),
      )
      .max(20),
    countryObtained: countryCodeSchema.optional(),
    authorisationNumber: z.string().max(60).optional(),
    authorisationCountry: countryCodeSchema.optional(),
    mahName: z.string().max(200).optional(),
    cumulativeDose: amount.optional(),
    gestationAtExposure: amount.optional(),
    actionTaken: actionTakenSchema.optional(),
    additionalInfoCodes: z.array(z.number().int().min(1).max(11)).max(11).default([]),
    additionalInfoText: z.string().max(2000).optional(),
    dosages: z.array(dosageSchema).max(50).default([]),
    indications: z
      .array(
        z
          .object({
            asReported: z.string().max(250).optional(),
            term: meddraCodedTermSchema.optional(),
          })
          .strict(),
      )
      .max(20)
      .default([]),
  })
  .strict();

// ───────────────────────────── E Réactions ─────────────────────────────

/** Réaction (E.i) ; le verbatim est relu sans identifiant (REQ-M1-021). */
export const reactionSchema = z
  .object({
    id: uuidSchema.optional(),
    seq: z.number().int().positive(),
    verbatim: z.string().min(1).max(1000),
    verbatimLanguage: iso639_2Schema,
    translation: z.string().max(1000).optional(),
    term: meddraCodedTermSchema,
    termHighlighted: z.number().int().min(1).max(4).optional(),
    seriousDeath: z.boolean().default(false),
    seriousLifeThreat: z.boolean().default(false),
    seriousHospital: z.boolean().default(false),
    seriousDisability: z.boolean().default(false),
    seriousCongenital: z.boolean().default(false),
    seriousOtherMedical: z.boolean().default(false),
    seriousnessSource: seriousnessSourceSchema,
    startDate: partialDateSchema.optional(),
    endDate: partialDateSchema.optional(),
    duration: amount.optional(),
    outcome: outcomeSchema.default('unknown'),
    medicallyConfirmed: z.boolean().optional(),
    country: countryCodeSchema.optional(),
  })
  .strict();

// ───────────────────────────── F Examens ─────────────────────────────

/** Examen (F.r). */
export const testResultSchema = z
  .object({
    id: uuidSchema.optional(),
    testDate: partialDateSchema.optional(),
    term: meddraCodedTermSchema.optional(),
    testNameFree: z.string().max(250).optional(),
    resultCode: z.number().int().min(1).max(4).optional(),
    resultValue: z.string().max(100).optional(),
    resultUnit: z.string().max(50).optional(),
    normalLow: z.string().max(50).optional(),
    normalHigh: z.string().max(50).optional(),
    comments: z.string().max(2000).optional(),
    moreInfo: z.boolean().optional(),
  })
  .strict();

// ───────────────────────────── G.k.9 Causalité, caractère prévu ─────────────────────────────

/** Évaluation de causalité (G.k.9.i) pour un couple produit × réaction. */
export const causalitySchema = z
  .object({
    productSeq: z.number().int().positive(),
    reactionSeq: z.number().int().positive(),
    source: causalitySourceSchema,
    method: causalityMethodSchema,
    result: z.string().min(1).max(100),
    /** Règle de déclarabilité des cas sollicités (REQ-M1-008). */
    reasonablePossibility: z.boolean(),
    onsetFromStart: amount.optional(),
    onsetFromLastDose: amount.optional(),
    rechallenge: rechallengeSchema.optional(),
    dechallenge: z.enum(['positive', 'negative', 'unknown', 'na']).optional(),
  })
  .strict();

/** Catégories OMS-UMC (G.k.9.i.2.r.3). */
export const WHO_UMC_CATEGORIES = [
  'certain',
  'probable_likely',
  'possible',
  'unlikely',
  'conditional_unclassified',
  'unassessable_unclassifiable',
] as const;

/** Évaluation saisie pour un couple produit × réaction et une source. */
export const causalityAssessmentInputSchema = z
  .object({
    productSeq: z.number().int().positive(),
    reactionSeq: z.number().int().positive(),
    source: causalitySourceSchema,
    method: causalityMethodSchema.default('who_umc'),
    /** Résultat (G.k.9.i.2.r.3) ; dérivé pour OMS-UMC et Naranjo. */
    result: z.string().trim().min(1).max(100).optional(),
    whoUmc: z.enum(WHO_UMC_CATEGORIES).optional(),
    naranjoAnswers: z
      .array(z.enum(['yes', 'no', 'unknown']))
      .length(10)
      .optional(),
    /** Seulement plus prudent que la méthode (oui quand elle donne non), jamais l'inverse. */
    reasonablePossibility: z.boolean().optional(),
    onsetFromStart: amount.optional(),
    onsetFromLastDose: amount.optional(),
    rechallenge: rechallengeSchema.optional(),
    dechallenge: z.enum(['positive', 'negative', 'unknown', 'na']).optional(),
  })
  .strict();
/** Évaluation saisie. */
export type CausalityAssessmentInput = z.input<typeof causalityAssessmentInputSchema>;

/** Corps de `PUT /cases/{id}/versions/{v}/causality` (extension de `causalityPutBodySchema`). */
export const causalityAssessBodySchema = z
  .object({
    causalities: z.array(causalityAssessmentInputSchema).max(500),
    reason: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();

/** Forme stockée des évaluations (ancienne forme du corps ; le corps réel est `causalityAssessBodySchema`). */
export const causalityPutBodySchema = z
  .object({ causalities: z.array(causalitySchema).max(500) })
  .strict();

/** Caractère prévu d'un couple (suspect Biomed, réaction) selon la RSI. */
export const expectednessDecisionSchema = z
  .object({
    productSeq: z.number().int().positive(),
    reactionSeq: z.number().int().positive(),
    rsiId: uuidSchema,
    systemProposal: z.boolean(),
    expected: z.boolean(),
    /** Obligatoire si la décision diffère de la proposition. */
    rationale: z.string().max(2000).optional(),
  })
  .strict()
  .refine((e) => e.expected === e.systemProposal || (e.rationale ?? '').length > 0, {
    message: 'justification obligatoire si la décision diffère de la proposition',
    path: ['rationale'],
  });

// ───────────────────────────── H Récit, C.4 littérature, C.5 étude ─────────────────────────────

/** Récit (H) : sans nom ni coordonnées (contrôle automatique, M1-24). */
export const narrativeSchema = z
  .object({
    documentVersionId: uuidSchema.optional(),
    narrativeEn: z.string().min(1).max(100000),
    narrativeFr: z.string().max(100000).optional(),
    reporterComments: z.string().max(20000).optional(),
    senderDiagnosis: z.array(meddraCodedTermSchema).max(50).default([]),
    senderComments: z.string().max(20000).optional(),
  })
  .strict();

/** Référence de littérature (C.4.r). */
export const literatureRefSchema = z
  .object({
    citation: z.string().min(1).max(4000),
    doi: z.string().max(300).optional(),
    m3ArticleId: uuidSchema.optional(),
    attachmentId: uuidSchema.optional(),
  })
  .strict();

/** Étude ou programme (C.5). */
export const studySchema = z
  .object({
    registrations: z
      .array(z.object({ number: z.string().max(50), country: countryCodeSchema }).strict())
      .max(20)
      .default([]),
    studyName: z.string().max(2000).optional(),
    sponsorStudyNo: z.string().max(50).optional(),
    studyTypeCode: z.number().int().positive().optional(),
    programType: z.enum(['psp', 'market_research', 'nis']).optional(),
  })
  .strict();

/** Pièce jointe liée (C.1.6.1.r). */
export const attachmentLinkSchema = z
  .object({
    attachmentId: uuidSchema,
    documentTitle: z.string().min(1).max(2000),
    includeInE2b: z.boolean().default(false),
  })
  .strict();

// ───────────────────────────── Correctif partiel et vue ─────────────────────────────

/** Sections cliniques modifiables d'une version brouillon (entrée). */
export const caseVersionSectionsInputSchema = z
  .object({
    reportType: reportTypeSchema.optional(),
    sourceNature: sourceNatureSchema.optional(),
    occurrenceCountry: countryCodeSchema.optional(),
    primarySourceCountry: countryCodeSchema.optional(),
    reporters: z.array(reporterInputSchema).max(20).optional(),
    patient: patientInputSchema.optional(),
    products: z.array(productSchema).max(100).optional(),
    reactions: z.array(reactionSchema).max(200).optional(),
    tests: z.array(testResultSchema).max(500).optional(),
    narrative: narrativeSchema.optional(),
    literatureRefs: z.array(literatureRefSchema).max(50).optional(),
    study: studySchema.optional(),
    attachments: z.array(attachmentLinkSchema).max(100).optional(),
    otherIdentifiers: z
      .array(
        z
          .object({ source: z.string().min(1).max(100), identifier: z.string().min(1).max(100) })
          .strict(),
      )
      .max(50)
      .optional(),
    linkedReports: z
      .array(
        z
          .object({
            toCaseId: uuidSchema.optional(),
            externalId: z.string().max(100).optional(),
            linkType: z.enum(['parent_child', 'same_patient', 'other']),
          })
          .strict(),
      )
      .max(50)
      .optional(),
  })
  .strict();

/** Corps de `PATCH /cases/{id}/versions/{v}` : sections remplacées en bloc, motif. */
export const caseVersionPatchBodySchema = z
  .object({ sections: caseVersionSectionsInputSchema, reason: reasonSchema.optional() })
  .strict();

/** Décision de déclarabilité par destinataire (REQ-M1-033). */
export const reportabilityDecisionSchema = z
  .object({
    destination: destinationSchema,
    partnerId: uuidSchema.optional(),
    required: z.boolean(),
    ruleCode: m1RuleCodeSchema.optional(),
    ruleSetVersion: z.string().min(1).max(50),
    rationale: z.string().min(1).max(2000),
    deadlineId: uuidSchema.optional(),
    decidedById: uuidSchema,
    decidedAt: isoInstantSchema,
  })
  .strict();

/** Vue d'une version de cas (PII masquée par défaut). */
export const caseVersionViewSchema = z
  .object({
    id: uuidSchema,
    versionNo: versionNoSchema,
    kind: versionKindSchema,
    status: versionStatusSchema,
    latestInfoAt: isoInstantSchema,
    significantNewInfo: z.boolean(),
    /** Absent si et seulement si `kind = amendment` (REQ-M1-015). */
    day0At: isoInstantSchema.optional(),
    changeSummary: z.string().max(2000),
    nullificationReason: z.string().max(2000).optional(),
    meddraVersion: meddraVersionSchema,
    rsiVersionId: uuidSchema.optional(),
    snapshotSha256: sha256HexSchema.optional(),
    reviewSignatureId: uuidSchema.optional(),
    approvalSignatureId: uuidSchema.optional(),
    lockedAt: isoInstantSchema.optional(),
    createdById: uuidSchema,
    createdAt: isoInstantSchema,
    reporters: z.array(reporterViewSchema),
    patient: patientViewSchema.optional(),
    products: z.array(productSchema),
    reactions: z.array(reactionSchema),
    tests: z.array(testResultSchema),
    causalities: z.array(causalitySchema),
    expectedness: z.array(expectednessDecisionSchema),
    narrative: narrativeSchema.optional(),
    literatureRefs: z.array(literatureRefSchema),
    study: studySchema.optional(),
    attachments: z.array(attachmentLinkSchema),
    flags: z.array(
      z
        .object({ situation: specialSituationSchema, m4NotifiedAt: isoInstantSchema.optional() })
        .strict(),
    ),
    decisions: z.array(reportabilityDecisionSchema),
  })
  .strict();
/** Vue d'une version de cas. */
export type CaseVersionView = z.infer<typeof caseVersionViewSchema>;

/** Résumé d'un cas (liste ; aucune PII). */
export const caseSummarySchema = z
  .object({
    id: uuidSchema,
    caseNumber: caseNumberSchema,
    safetyReportId: z.string().max(100),
    status: caseStatusSchema,
    currentVersionNo: versionNoSchema,
    day0At: isoInstantSchema,
    isSerious: z.boolean(),
    isUnexpectedAnySuspect: z.boolean(),
    isDomestic: z.boolean(),
    isControlledSubstance: z.boolean(),
    productIds: z.array(uuidSchema),
    licensorPartnerId: uuidSchema.optional(),
    nextDueAt: isoInstantSchema.optional(),
  })
  .strict();

/** Vue complète d'un cas (`GET /cases/{id}`). */
export const caseViewSchema = caseSummarySchema
  .extend({
    worldwideUid: z.string().max(100),
    firstSender: z.union([z.literal(1), z.literal(2)]),
    reportType: reportTypeSchema,
    sourceNature: sourceNatureSchema,
    initialReceiptAt: isoInstantSchema,
    occurrenceCountry: countryCodeSchema.optional(),
    primarySourceCountry: countryCodeSchema.optional(),
    cvAerNumber: z.string().max(50).optional(),
    duplicateOfCaseId: uuidSchema.optional(),
    closedAt: isoInstantSchema.optional(),
    closureReason: z.string().max(2000).optional(),
    nullifiedAt: isoInstantSchema.optional(),
    createdAt: isoInstantSchema,
    version: caseVersionViewSchema,
    versions: z.array(
      z
        .object({
          versionNo: versionNoSchema,
          kind: versionKindSchema,
          status: versionStatusSchema,
          lockedAt: isoInstantSchema.optional(),
        })
        .strict(),
    ),
    /** Vrai si des champs PII ont été démasqués dans cette réponse (audit `view_pii`). */
    unmasked: z.boolean(),
  })
  .strict();
/** Vue complète d'un cas. */
export type CaseView = z.infer<typeof caseViewSchema>;

/** Chaîne de requête de `GET /cases` (aucune PII). */
export const caseListQuerySchema = pageRequestQuerySchema.extend({
  status: csvQuery(caseStatusSchema).optional(),
  productId: uuidSchema.optional(),
  din: z
    .string()
    .regex(/^\d{8}$/)
    .optional(),
  serious: z.enum(['true', 'false']).optional(),
  dueBefore: isoInstantSchema.optional(),
  partnerId: uuidSchema.optional(),
});

/**
 * Chaîne de requête de `GET /cases/{id}` : version et démasquage. Le motif de démasquage est un
 * **code** de la liste paramétrée (aucun texte libre dans l'URL).
 */
export const caseGetQuerySchema = z.object({
  version: versionNoParamSchema.optional(),
  unmask: shortCodeSchema.optional(),
});

/** Corps de `POST /cases/{id}/versions` (nouvelle version clonée). */
export const caseVersionCreateBodySchema = z
  .object({
    kind: z.enum(['followup', 'amendment']),
    significantNewInfo: z.boolean(),
    latestInfoAt: isoInstantSchema,
    changeSummary: z.string().trim().min(1).max(2000),
  })
  .strict()
  .refine((b) => b.kind === 'followup' || !b.significantNewInfo, {
    message: 'un amendement ne porte pas de renseignement nouveau (REQ-M1-015)',
    path: ['significantNewInfo'],
  });

/** Corps de `POST /cases/{id}/versions/{v}/transition` (§3.3). */
export const caseTransitionBodySchema = z
  .object({ to: caseStatusSchema, reason: reasonSchema.optional() })
  .strict();

/** Réponse d'une transition. */
export const caseTransitionResultSchema = z
  .object({
    caseId: uuidSchema,
    versionNo: versionNoSchema,
    from: caseStatusSchema,
    to: caseStatusSchema,
    versionStatus: versionStatusSchema,
  })
  .strict();

/** Corps de `POST /cases/{id}/versions/{v}/triage`. */
export const caseTriageBodySchema = z
  .object({
    /** Gravité par réaction (jamais déclassée sous l'avis du déclarant, REQ-M1-007). */
    reactionSeriousness: z
      .array(
        z
          .object({
            reactionSeq: z.number().int().positive(),
            seriousDeath: z.boolean(),
            seriousLifeThreat: z.boolean(),
            seriousHospital: z.boolean(),
            seriousDisability: z.boolean(),
            seriousCongenital: z.boolean(),
            seriousOtherMedical: z.boolean(),
            seriousnessSource: seriousnessSourceSchema,
          })
          .strict(),
      )
      .min(1),
    expectedness: z.array(expectednessDecisionSchema),
    occurrenceCountry: countryCodeSchema.optional(),
    /** Pays inconnu ⇒ traité comme canadien (flag `m1.unknown_country_is_domestic`). */
    isDomestic: z.boolean(),
    sourceNature: sourceNatureSchema,
    specialSituations: z.array(specialSituationSchema).max(17),
    /**
     * Manque d'efficacité **inhabituel** (REQ-M1-025, règle `M1_HC_DOMESTIC_UNUSUAL_LOE_15D`) ;
     * ajout 0.3.0 (demande `2026-11-29-m1-domaine` §3).
     */
    lackOfEfficacyUnusual: z.boolean().optional(),
    /**
     * Exclusion documentée d'un cas étranger par les critères de l'Avis 4.3 (REQ-M1-011) :
     * réservée au `medical_reviewer` (contrôle côté service).
     */
    foreignExclusion: z
      .object({ criterion: shortCodeSchema, rationale: reasonSchema })
      .strict()
      .optional(),
    /** « Marque non identifiée » à reprendre dans le récit (REQ-M1-011). */
    brandUnidentified: z.boolean().optional(),
    reason: reasonSchema.optional(),
  })
  .strict();

/** Corps de `POST /cases/{id}/versions/{v}/triage`. */
export type CaseTriageBody = z.infer<typeof caseTriageBodySchema>;

/** Réponse du triage : décisions de déclarabilité et échéances (re)programmées. */
export const caseTriageResultSchema = z
  .object({
    caseId: uuidSchema,
    versionNo: versionNoSchema,
    isSerious: z.boolean(),
    isUnexpected: z.boolean(),
    isDomestic: z.boolean(),
    decisions: z.array(reportabilityDecisionSchema),
    ruleCodes: z.array(m1RuleCodeSchema),
  })
  .strict();

/** Brouillon de récit généré depuis les champs structurés (à relire). */
export const narrativeDraftSchema = z
  .object({ narrativeEn: z.string().max(100000), narrativeFr: z.string().max(100000).optional() })
  .strict();

/** Corps de `POST /cases/{id}/versions/{v}/sign-challenge`. */
export const caseSignChallengeBodySchema = z
  .object({ meaning: z.enum(['reviewed', 'approved']) })
  .strict();

/** Corps de `POST /cases/{id}/versions/{v}/sign` (`EsignProof`, DC-M0-ESIGN). */
export const caseSignBodySchema = z
  .object({ meaning: z.enum(['reviewed', 'approved']), esign: esignProofSchema })
  .strict();

/** Réponse de la signature d'une version (verrouillage si `approved`). */
export const caseSignResultSchema = z
  .object({
    signatureId: uuidSchema,
    caseId: uuidSchema,
    versionNo: versionNoSchema,
    locked: z.boolean(),
    snapshotSha256: sha256HexSchema.optional(),
  })
  .strict();

/** Motif codé d'annulation (C.1.11.2). */
export const NULLIFICATION_REASON_CODES = [
  'duplicate',
  'erroneous',
  'not_biomed_product',
  'other',
] as const;

/** Corps de `POST /cases/{id}/nullify` (signé par `pv_head`, REQ-M1-016, REQ-M1-040). */
export const caseNullifyBodySchema = z
  .object({
    reasonCode: z.enum(NULLIFICATION_REASON_CODES),
    reason: reasonSchema,
    masterCaseId: uuidSchema.optional(),
    esign: esignProofSchema,
  })
  .strict()
  .refine((b) => b.reasonCode !== 'duplicate' || b.masterCaseId !== undefined, {
    message: 'cas principal obligatoire pour un doublon',
    path: ['masterCaseId'],
  });

/** Réponse de l'annulation : version `nullification` et message associé. */
export const caseNullifyResultSchema = z
  .object({
    caseId: uuidSchema,
    versionNo: versionNoSchema,
    messageId: uuidSchema.optional(),
    signatureId: uuidSchema,
  })
  .strict();

/** Résumé des changements d'un correctif (sections touchées). */
export const caseVersionPatchResultSchema = z
  .object({
    caseId: uuidSchema,
    versionNo: versionNoSchema,
    changedSections: z.array(caseSectionSchema),
  })
  .strict();
