/**
 * Formulaires de réception (lot M1-15) : formulaire interne d'effet indésirable ouvert à **tout
 * employé** (REQ-M1-034, écran §9.1), saisie d'un appel téléphonique et saisie d'un courriel
 * reçu hors de la boîte partagée. Les champs sont guidés par les 4 critères minimaux
 * (REQ-M1-006) ; tout ce qui peut identifier une personne ou décrire sa santé est PII : il est
 * composé dans le texte libre initial de l'intake (`summaryFree`), **chiffré** par le codec de M1.
 * Seuls des booléens « critère renseigné » sortent du texte, pour l'audit (sans PII).
 *
 * Les corps de `POST /intakes/internal-form`, `/intakes/phone` et `/intakes/email` sont définis
 * ici (demande de contrat pour les verser à `@biovigil/contracts/m1`) ; `POST /intakes` garde
 * `intakeCreateDtoSchema`.
 *
 * @packageDocumentation
 */
import { isoInstantSchema, uuidSchema } from '@biovigil/contracts';
import { piiTextInput, reporterQualificationSchema, sexSchema } from '@biovigil/contracts/m1';
import { z } from 'zod';

const shortText = (max: number) => z.string().trim().min(1).max(max);

/** Déclarant décrit dans un formulaire (PII). */
const reporterSchema = z
  .object({
    /** L'employé est lui-même le déclarant (ex. effet qu'il a observé ou subi). */
    isSelf: z.boolean().default(false),
    name: piiTextInput(200, 'nom du déclarant').optional(),
    contact: piiTextInput(500, 'coordonnées du déclarant').optional(),
    qualification: reporterQualificationSchema.optional(),
    consentToContact: z.boolean().optional(),
  })
  .strict();

/** Patient décrit dans un formulaire (au moins un descripteur, REQ-M1-006). */
const patientSchema = z
  .object({
    initials: piiTextInput(20, 'initiales du patient').optional(),
    age: piiTextInput(50, 'âge du patient').optional(),
    sex: sexSchema.optional(),
    descriptor: piiTextInput(500, 'autre descripteur du patient').optional(),
  })
  .strict();

const productSchema = z
  .object({
    name: shortText(200),
    din: z
      .string()
      .regex(/^\d{8}$/)
      .optional(),
    lot: shortText(50).optional(),
  })
  .strict();

const eventSchema = z
  .object({ description: piiTextInput(5000, 'description de l’effet') })
  .strict();

/** Corps du formulaire interne (`POST /intakes/internal-form`, tout employé). */
export const internalAeFormSchema = z
  .object({
    /** Date et heure de connaissance par l'employé (donc par Biomed), UTC. */
    awareAt: isoInstantSchema,
    reporter: reporterSchema,
    patient: patientSchema.default({}),
    products: z.array(productSchema).min(1).max(10),
    event: eventSchema,
    additionalInfo: piiTextInput(5000, 'renseignements complémentaires').optional(),
    attachmentIds: z.array(uuidSchema).max(20).default([]),
  })
  .strict();
/** Entrée du formulaire interne. */
export type InternalAeForm = z.infer<typeof internalAeFormSchema>;

/** Corps de la saisie d'un appel (`POST /intakes/phone`). */
export const phoneIntakeSchema = z
  .object({
    /** Date et heure réelles de l'appel (`receivedAt`), même saisi a posteriori. */
    callReceivedAt: isoInstantSchema,
    caller: reporterSchema,
    patient: patientSchema.default({}),
    products: z.array(productSchema).max(10).default([]),
    event: eventSchema,
    notes: piiTextInput(10000, 'notes de l’appel').optional(),
    /** Enregistrement de l'appel (facultatif) ou formulaire papier numérisé. */
    recordingAttachmentId: uuidSchema.optional(),
    /** Saisie a posteriori d'un formulaire papier de prise d'appel (mode dégradé). */
    fromPaperForm: z.boolean().default(false),
  })
  .strict();
/** Entrée de la saisie d'un appel. */
export type PhoneIntake = z.infer<typeof phoneIntakeSchema>;

/** Corps de la saisie d'un courriel reçu hors de la boîte PV (`POST /intakes/email`). */
export const emailIntakeSchema = z
  .object({
    /** Date de réception du courriel (`receivedAt`). */
    emailReceivedAt: isoInstantSchema,
    from: piiTextInput(320, 'expéditeur du courriel'),
    subject: piiTextInput(500, 'objet du courriel').optional(),
    body: piiTextInput(20000, 'corps du courriel'),
    /** Courriel d'origine (MIME) et ses pièces jointes, déjà téléversés. */
    rawAttachmentId: uuidSchema.optional(),
    attachmentIds: z.array(uuidSchema).max(20).default([]),
  })
  .strict();
/** Entrée de la saisie d'un courriel. */
export type EmailIntake = z.infer<typeof emailIntakeSchema>;

/** Indices « critère renseigné » (booléens, sans PII) tracés dans l'audit. */
export interface CriteriaHints {
  reporterKnown: boolean;
  patientKnown: boolean;
  suspectProductKnown: boolean;
  eventKnown: boolean;
}

type Reporter = z.infer<typeof reporterSchema>;
type Patient = z.infer<typeof patientSchema>;
type Product = z.infer<typeof productSchema>;

/** Indices des 4 critères d'un formulaire. */
export function criteriaHints(f: {
  reporter: Reporter;
  patient: Patient;
  products: Product[];
  event: { description: string };
}): CriteriaHints {
  return {
    reporterKnown: f.reporter.isSelf || Boolean(f.reporter.name || f.reporter.contact),
    patientKnown: Boolean(
      f.patient.initials || f.patient.age || f.patient.sex || f.patient.descriptor,
    ),
    suspectProductKnown: f.products.length > 0,
    eventKnown: f.event.description.trim().length > 0,
  };
}

const line = (label: string, value: string | boolean | undefined) =>
  value === undefined || value === '' ? [] : [`${label}: ${String(value)}`];

/**
 * Compose le texte libre initial (PII, chiffré ensuite) : rubriques stables en anglais, valeurs
 * telles que saisies.
 */
export function composeSummary(
  header: string,
  f: {
    reporter: Reporter;
    patient: Patient;
    products: Product[];
    event: { description: string };
    extra?: { label: string; text?: string }[];
  },
): string {
  return [
    `[${header}]`,
    '# reporter',
    ...line('self', f.reporter.isSelf || undefined),
    ...line('name', f.reporter.name),
    ...line('contact', f.reporter.contact),
    ...line('qualification', f.reporter.qualification),
    ...line('consent_to_contact', f.reporter.consentToContact),
    '# patient',
    ...line('initials', f.patient.initials),
    ...line('age', f.patient.age),
    ...line('sex', f.patient.sex),
    ...line('descriptor', f.patient.descriptor),
    '# suspect_products',
    ...f.products.flatMap((p, i) => [
      `- ${i + 1}: ${p.name}`,
      ...line('  din', p.din),
      ...line('  lot', p.lot),
    ]),
    '# event',
    f.event.description,
    ...(f.extra ?? []).flatMap((x) => (x.text ? [`# ${x.label}`, x.text] : [])),
  ].join('\n');
}
