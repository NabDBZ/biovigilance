/**
 * DTO de la réception des signalements (`/api/v1/m1/intakes…`, M1 §3.1-3.2, §7) et de la
 * création d'un cas depuis la littérature (DC-M3-01, INT-06).
 *
 * Les fichiers (E2B, CIOMS, pièces jointes) sont d'abord téléversés par `POST /api/v1/m0/files`
 * puis désignés par leur identifiant : les corps restent du JSON strict.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  entityRefSchema,
  isoDateSchema,
  isoInstantSchema,
  pageRequestQuerySchema,
  reasonSchema,
  uuidSchema,
} from '../common.js';
import { csvQuery } from '../api/m0/schemas.js';
import {
  ageGroupSchema,
  ageUnitSchema,
  intakeChannelSchema,
  intakeLinkModeSchema,
  intakeStatusSchema,
  literatureCaseStatusSchema,
  literatureDay0BasisSchema,
  reporterQualificationSchema,
  sexSchema,
  sourceNatureSchema,
  specialSituationSchema,
  versionKindSchema,
} from './enums.js';
import {
  caseNumberSchema,
  intakeNumberSchema,
  meddraCodeSchema,
  piiTextInput,
  piiTextOutput,
  shortCodeSchema,
  versionNoSchema,
} from './pii.js';

/** Type de référence externe d'une réception. */
export const EXTERNAL_REF_TYPES = [
  'partner_case',
  'cv_aer',
  'm3_article',
  'm4_complaint',
  'psp_id',
] as const;
/** Schéma du type de référence externe. */
export const externalRefTypeSchema = z.enum(EXTERNAL_REF_TYPES);

/** Corps de `POST /intakes` (`IntakeCreateDto`, formulaire interne ouvert à tout employé). */
export const intakeCreateDtoSchema = z
  .object({
    channel: intakeChannelSchema,
    sourceNature: sourceNatureSchema.optional(),
    /** Date et heure de connaissance par Biomed (UTC). */
    receivedAt: isoInstantSchema,
    /** Biomed ou le partenaire qui l'a reçu en premier ; défaut : Biomed. */
    awarenessPartyOrgId: uuidSchema.optional(),
    partnerReceivedAt: isoInstantSchema.optional(),
    /** Texte libre initial (peut contenir des données de santé). */
    summaryFree: piiTextInput(20000, 'texte libre initial'),
    attachmentIds: z.array(uuidSchema).max(20).default([]),
    specialSituations: z.array(specialSituationSchema).max(17).optional(),
    externalRef: z.string().trim().min(1).max(100).optional(),
    externalRefType: externalRefTypeSchema.optional(),
  })
  .strict();
/** Entrée de `POST /intakes`. */
export type IntakeCreateDto = z.infer<typeof intakeCreateDtoSchema>;

/** Réponse de `POST /intakes` : accusé avec numéro (l'employé ne voit pas le cas ensuite). */
export const intakeCreatedSchema = z
  .object({ id: uuidSchema, intakeNumber: intakeNumberSchema })
  .strict();

/** Corps de `POST /intakes/import/e2b` : fichier XML R2/R3 déjà téléversé. */
export const intakeImportE2bBodySchema = z
  .object({ fileId: uuidSchema, partnerId: uuidSchema })
  .strict();

/** Rapport d'analyse d'un fichier E2B importé (sans PII). */
export const intakeImportReportSchema = z
  .object({
    intakes: z.array(intakeCreatedSchema),
    format: z.enum(['R2', 'R3']),
    messageCount: z.number().int().nonnegative(),
    issues: z.array(
      z
        .object({
          ruleId: z.string().min(1).max(100),
          severity: z.enum(['error', 'warning', 'info']),
          path: z.string().max(300),
        })
        .strict(),
    ),
  })
  .strict();

/** Corps de `POST /intakes/import/cioms` : PDF déjà téléversé + champs saisis. */
export const intakeImportCiomsBodySchema = z
  .object({
    fileId: uuidSchema,
    partnerId: uuidSchema.optional(),
    receivedAt: isoInstantSchema,
    partnerReceivedAt: isoInstantSchema.optional(),
    externalRef: z.string().trim().min(1).max(100).optional(),
    summaryFree: piiTextInput(20000, 'champs CIOMS saisis').optional(),
  })
  .strict();

/** Chaîne de requête de `GET /intakes` (aucune PII dans les paramètres). */
export const intakeListQuerySchema = pageRequestQuerySchema.extend({
  status: csvQuery(intakeStatusSchema).optional(),
  channel: csvQuery(intakeChannelSchema).optional(),
  from: isoInstantSchema.optional(),
  to: isoInstantSchema.optional(),
});

/** Critère minimal d'un cas valide (REQ-M1-006). */
export const minimumCriterionSchema = z
  .object({
    met: z.boolean(),
    metAt: isoInstantSchema.optional(),
    /** Référence de la preuve (pièce jointe, courriel) ; jamais la donnée elle-même. */
    evidenceAttachmentId: uuidSchema.optional(),
    note: z.string().max(500).optional(),
  })
  .strict()
  .refine((c) => !c.met || c.metAt !== undefined, {
    message: 'metAt obligatoire si le critère est rempli',
    path: ['metAt'],
  });

/** Les 4 critères minimaux, dans des champs structurés. */
export const minimumCriteriaSchema = z
  .object({
    reporter: minimumCriterionSchema,
    patient: minimumCriterionSchema,
    suspectProduct: minimumCriterionSchema,
    event: minimumCriterionSchema,
  })
  .strict();

/** Vue d'une réception (PII masquée par défaut). */
export const intakeViewSchema = z
  .object({
    id: uuidSchema,
    intakeNumber: intakeNumberSchema,
    channel: intakeChannelSchema,
    sourceNature: sourceNatureSchema,
    status: intakeStatusSchema,
    receivedAt: isoInstantSchema,
    receivedByUserId: uuidSchema.optional(),
    awarenessPartyOrgId: uuidSchema,
    partnerReceivedAt: isoInstantSchema.optional(),
    minimumCriteria: minimumCriteriaSchema.optional(),
    day0At: isoInstantSchema.optional(),
    externalRef: z.string().max(100).optional(),
    externalRefType: externalRefTypeSchema.optional(),
    rawAttachmentId: uuidSchema.optional(),
    summaryFree: piiTextOutput(20000, 'texte libre initial').optional(),
    specialSituations: z.array(specialSituationSchema),
    exclusionRationale: z.string().max(2000).optional(),
    caseId: uuidSchema.optional(),
    /**
     * Compte à rebours de la boîte de réception (§9.2) : aperçu par le moteur d'échéances de
     * l'échéance la plus courte (`M1_HC_SERIOUS_DOMESTIC_ADR_15D`) depuis le jour 0, ou depuis la
     * réception tant que le jour 0 n'est pas fixé (valeur prudente).
     */
    dueAt: isoInstantSchema.optional(),
    createdAt: isoInstantSchema,
  })
  .strict();
/** Vue d'une réception. */
export type IntakeView = z.infer<typeof intakeViewSchema>;

/**
 * Descripteurs structurés des 4 critères minimaux (REQ-M1-006 ; demande `2026-11-29-m1-domaine`
 * §1, contrats 0.3.0). **Aucune PII** : présences (`has…`), codes et valeurs non identifiantes.
 * Un critère marqué rempli sans descripteur structuré est refusé (« descripteur présent seulement
 * dans le récit ») ; `patientCount > 1` : groupe, chaque patient doit être identifié.
 */
export const intakeValidityDescriptorsSchema = z
  .object({
    reporter: z
      .object({
        qualification: reporterQualificationSchema.optional(),
        hasName: z.boolean().optional(),
        hasInitials: z.boolean().optional(),
        hasContact: z.boolean().optional(),
      })
      .strict()
      .optional(),
    patient: z
      .object({
        ageAtOnset: z
          .object({ value: z.number().nonnegative(), unit: ageUnitSchema })
          .strict()
          .optional(),
        ageGroup: ageGroupSchema.optional(),
        hasBirthDate: z.boolean().optional(),
        sex: sexSchema.optional(),
        hasInitials: z.boolean().optional(),
        hasRecordNumber: z.boolean().optional(),
      })
      .strict()
      .optional(),
    suspectProduct: z
      .object({
        /** Nom du produit tel que déclaré (pas une donnée du patient). */
        nameAsReported: z.string().trim().min(1).max(250).optional(),
        productPresentationId: uuidSchema.optional(),
        substanceName: z.string().trim().min(1).max(250).optional(),
      })
      .strict()
      .optional(),
    event: z
      .object({ described: z.boolean().optional(), lltCode: meddraCodeSchema.optional() })
      .strict()
      .optional(),
    /** Nombre de patients décrits (> 1 : groupe). */
    patientCount: z.number().int().positive().optional(),
  })
  .strict();
/** Descripteurs structurés des critères minimaux. */
export type IntakeValidityDescriptors = z.infer<typeof intakeValidityDescriptorsSchema>;

/** Corps de `POST /intakes/{id}/validity` : 4 critères, preuves et dates ; motif si incomplet. */
export const intakeValidityBodySchema = z
  .object({
    criteria: minimumCriteriaSchema,
    /** Descripteurs structurés (REQ-M1-006) ; facultatif (ajout compatible 0.3.0). */
    descriptors: intakeValidityDescriptorsSchema.optional(),
    /** Information sans EI (abus, surdose, détournement sans effet) : `non_case_information`. */
    nonCaseInformation: z
      .object({ category: specialSituationSchema, rationale: reasonSchema })
      .strict()
      .optional(),
    reason: reasonSchema.optional(),
  })
  .strict();

/** Candidat doublon (sans PII : score et règles déclenchées). */
export const duplicateCandidateSchema = z
  .object({
    candidateId: uuidSchema,
    caseId: uuidSchema,
    caseNumber: caseNumberSchema,
    score: z.number().min(0).max(100),
    ruleHits: z.array(shortCodeSchema),
  })
  .strict();

/** Réponse de `POST /intakes/{id}/duplicate-check`. */
export const duplicateCheckResultSchema = z
  .object({ intakeId: uuidSchema, candidates: z.array(duplicateCandidateSchema) })
  .strict();

/** Corps de `POST /intakes/{id}/link`. */
export const intakeLinkBodySchema = z
  .object({
    mode: intakeLinkModeSchema,
    caseId: uuidSchema.optional(),
    /** Suivi : l'information est-elle nouvelle et importante (nouveau jour 0, REQ-M1-014) ? */
    significantNewInfo: z.boolean().optional(),
    reason: reasonSchema.optional(),
  })
  .strict()
  .refine((b) => b.mode === 'new_case' || b.caseId !== undefined, {
    message: 'caseId obligatoire pour un suivi ou un doublon',
    path: ['caseId'],
  });

/** Réponse de `POST /intakes/{id}/link` : cas et version créés ou rattachés. */
export const intakeLinkResultSchema = z
  .object({
    intakeId: uuidSchema,
    status: intakeStatusSchema,
    caseId: uuidSchema,
    caseNumber: caseNumberSchema,
    versionNo: versionNoSchema.optional(),
    versionKind: versionKindSchema.optional(),
  })
  .strict();

/** Corps de `POST /intakes/{id}/out-of-scope` (REQ-M1-011). */
export const intakeOutOfScopeBodySchema = z
  .object({ exclusionCriterion: shortCodeSchema, justification: reasonSchema })
  .strict();

// ───────────────────────────── Littérature (DC-M3-01, DC-M3-02) ─────────────────────────────

/** Référence bibliographique (C.4.r) : aucune PII. */
export const literatureReferenceSchema = z
  .object({
    citation: z.string().trim().min(1).max(4000),
    pmid: z
      .string()
      .regex(/^\d{1,9}$/)
      .optional(),
    doi: z
      .string()
      .regex(/^10\.\d{4,9}\/\S+$/)
      .max(300)
      .optional(),
    embasePui: z.string().max(50).optional(),
    isConferenceAbstract: z.boolean(),
  })
  .strict();

/**
 * Corps de `POST /cases/from-literature` (DC-M3-01, acceptée avec modification) : M1 crée un
 * intake `literature` valide (jour 0 imposé par M3, `day0At` = 00:00 HE de `day0`), exécute le
 * contrôle de doublons, puis crée le cas s'il n'y a aucun candidat. Idempotent sur
 * `m3OutcomeId`.
 */
export const literatureCaseCreateBodySchema = z
  .object({
    m3OutcomeId: uuidSchema,
    substanceId: uuidSchema,
    presentationIds: z.array(uuidSchema).max(50),
    /** `false` = « marque non identifiée » (REQ-M1-010). */
    presumedOwnProduct: z.boolean(),
    /**
     * Mention « marque non identifiée » (même nom que le triage de M1) : la référence citée ne
     * nomme pas la marque ; le produit est présumé Biomed (demande 2026-11-29-m3-montage-api §7).
     */
    brandUnidentified: z.boolean().optional(),
    day0: isoDateSchema,
    day0Basis: literatureDay0BasisSchema,
    literatureReference: literatureReferenceSchema,
    primarySourceAuthor: z
      .object({
        lastName: piiTextInput(200, 'auteur, source principale'),
        firstName: piiTextInput(200, 'auteur, source principale').optional(),
        contact: piiTextInput(500, 'coordonnées de l’auteur').optional(),
      })
      .strict(),
    /** Index du patient dans l'article (ex. `1`, `case-2`) : sans PII. */
    patientIndex: z.string().trim().min(1).max(50),
    /** Descripteur du patient (âge, sexe…) tel que publié. */
    patientDescriptor: piiTextInput(500, 'descripteur publié du patient'),
    reactionsVerbatim: z.array(z.string().trim().min(1).max(1000)).min(1).max(50),
    translationAttachmentId: uuidSchema.optional(),
    articleCopyAttachmentId: uuidSchema.optional(),
    /**
     * Descripteurs structurés des 4 critères (décision 2026-11-29b « AM », facultatifs, sans PII),
     * remplis par M3 depuis son descripteur structuré : déclarant (auteur), patient, produit,
     * réaction. Absents ou incomplets : intake `literature` laissé en revue de validité
     * (`validity_pending`, tâche de revue), jamais de validité présumée.
     */
    descriptors: intakeValidityDescriptorsSchema
      .pick({ reporter: true, patient: true, suspectProduct: true, event: true })
      .strict()
      .optional(),
  })
  .strict();
/** Entrée de `POST /cases/from-literature`. */
export type LiteratureCaseCreateBody = z.infer<typeof literatureCaseCreateBodySchema>;

/** Réponse de `POST /cases/from-literature` (`caseId` absent tant qu'un doublon est en revue). */
export const literatureCaseCreateResultSchema = z
  .object({
    intakeId: uuidSchema,
    intakeNumber: intakeNumberSchema,
    caseId: uuidSchema.optional(),
    caseNumber: caseNumberSchema.optional(),
    status: literatureCaseStatusSchema,
  })
  .strict()
  .refine((r) => r.status === 'duplicate_review' || r.status === 'validity_pending' || r.caseId, {
    message: 'caseId obligatoire sauf en revue de doublon ou de validité',
    path: ['caseId'],
  });

/**
 * Chaîne de requête de `GET /cases/search` (DC-M3-02) : identifiants de publication ; au moins
 * l'un des deux est exigé (contrôle par {@link isLiteratureCaseSearchQueryComplete}).
 */
export const literatureCaseSearchQuerySchema = z.object({
  pmid: z
    .string()
    .regex(/^\d{1,9}$/)
    .optional(),
  doi: z
    .string()
    .regex(/^10\.\d{4,9}\/\S+$/)
    .max(300)
    .optional(),
});

/** Vrai si la recherche porte au moins un identifiant (`pmid` ou `doi`). */
export function isLiteratureCaseSearchQueryComplete(
  q: z.infer<typeof literatureCaseSearchQuerySchema>,
): boolean {
  return q.pmid !== undefined || q.doi !== undefined;
}

/** Résultat de `GET /cases/search` (sans PII). */
export const literatureCaseSearchResultSchema = z.array(
  z
    .object({
      caseId: uuidSchema,
      caseNumber: caseNumberSchema,
      literaturePatientIndex: z.string().max(50),
    })
    .strict(),
);

/** Référence de l'origine d'un cas (issue M3 ou plainte M4), reprise dans `icsr.case.created`. */
export const caseSourceRefSchema = entityRefSchema;

// ───────────────────────────── Formulaires de réception (§9.1) ─────────────────────────────

const formText = (max: number) => z.string().trim().min(1).max(max);

/** Déclarant d'un formulaire de réception (formulaire interne, appel). */
export const aeFormReporterSchema = z
  .object({
    /** L'employé est lui-même le déclarant (ex. effet qu'il a observé ou subi). */
    isSelf: z.boolean().default(false),
    name: piiTextInput(200, 'nom du déclarant').optional(),
    contact: piiTextInput(500, 'coordonnées du déclarant').optional(),
    qualification: reporterQualificationSchema.optional(),
    consentToContact: z.boolean().optional(),
  })
  .strict();

/** Patient d'un formulaire de réception. */
export const aeFormPatientSchema = z
  .object({
    initials: piiTextInput(20, 'initiales du patient').optional(),
    age: piiTextInput(50, 'âge du patient').optional(),
    sex: sexSchema.optional(),
    descriptor: piiTextInput(500, 'autre descripteur du patient').optional(),
  })
  .strict();

/** Produit d'un formulaire de réception. */
export const aeFormProductSchema = z
  .object({
    name: formText(200),
    din: z
      .string()
      .regex(/^\d{8}$/)
      .optional(),
    lot: formText(50).optional(),
  })
  .strict();

/** Effet décrit dans un formulaire de réception. */
export const aeFormEventSchema = z
  .object({ description: piiTextInput(5000, 'description de l’effet') })
  .strict();

/** Corps de `POST /intakes/internal-form` (formulaire « Déclarer un effet indésirable », §9.1). */
export const internalAeFormSchema = z
  .object({
    /** Date et heure de connaissance par l'employé (donc par Biomed), UTC. */
    awareAt: isoInstantSchema,
    reporter: aeFormReporterSchema,
    patient: aeFormPatientSchema.default({}),
    products: z.array(aeFormProductSchema).min(1).max(10),
    event: aeFormEventSchema,
    additionalInfo: piiTextInput(5000, 'renseignements complémentaires').optional(),
    attachmentIds: z.array(uuidSchema).max(20).default([]),
  })
  .strict();
/** Corps du formulaire interne. */
export type InternalAeFormBody = z.infer<typeof internalAeFormSchema>;
