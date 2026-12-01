/** Section C — Renseignements administratifs et d'identification du cas. */
import { z } from 'zod';
import {
  AttachmentSchema,
  CountrySchema,
  Hl7TsSchema,
  NullFlavorSchema,
  TextSchema,
  nf,
} from './common.js';

export const CodeSchema = z.string().regex(/^\d{1,3}$/, 'code numérique');

/**
 * C.1.1 : `pays-entreprise-numéro`, sans tiret dans le segment entreprise (REQ-M1-037).
 * Le motif propre à Biomed (`CA-BIOMED-AAAANNNNNN`) est vérifié par le profil régional.
 */
export const SAFETY_REPORT_ID_PATTERN = /^[A-Z]{2}-[A-Za-z0-9]+-[A-Za-z0-9._/]+$/;

export const DocumentSchema = z
  .object({
    description: TextSchema, // C.1.6.1.r.1
    attachment: AttachmentSchema.optional(), // C.1.6.1.r.2 (R3 seulement)
  })
  .strict();

export const OtherIdentifierSchema = z
  .object({
    source: TextSchema, // C.1.9.1.r.1 (ex. CA-HC-CV pour un n° AER)
    caseId: TextSchema, // C.1.9.1.r.2
  })
  .strict();

export const PrimarySourceSchema = z
  .object({
    title: nf(TextSchema).optional(), // C.2.r.1.1
    givenName: nf(TextSchema).optional(), // C.2.r.1.2
    middleName: nf(TextSchema).optional(), // C.2.r.1.3
    familyName: nf(TextSchema).optional(), // C.2.r.1.4
    organisation: nf(TextSchema).optional(), // C.2.r.2.1
    department: nf(TextSchema).optional(), // C.2.r.2.2
    street: nf(TextSchema).optional(), // C.2.r.2.3
    city: nf(TextSchema).optional(), // C.2.r.2.4
    state: nf(TextSchema).optional(), // C.2.r.2.5
    postcode: nf(TextSchema).optional(), // C.2.r.2.6
    telephone: nf(TextSchema).optional(), // C.2.r.2.7
    country: CountrySchema.optional(), // C.2.r.3
    qualification: nf(CodeSchema).optional(), // C.2.r.4
    primaryForRegulatory: z.boolean(), // C.2.r.5 (exactement un `true` par cas)
  })
  .strict();
export type PrimarySource = z.infer<typeof PrimarySourceSchema>;

export const SenderSchema = z
  .object({
    type: CodeSchema, // C.3.1
    organisation: TextSchema, // C.3.2
    department: TextSchema.optional(), // C.3.3.1
    title: TextSchema.optional(), // C.3.3.2
    givenName: TextSchema.optional(), // C.3.3.3
    familyName: TextSchema.optional(), // C.3.3.5
    street: TextSchema.optional(), // C.3.4.1
    city: TextSchema.optional(), // C.3.4.2
    state: TextSchema.optional(), // C.3.4.3
    postcode: TextSchema.optional(), // C.3.4.4
    country: CountrySchema.optional(), // C.3.4.5
    telephone: TextSchema.optional(), // C.3.4.6
    fax: TextSchema.optional(), // C.3.4.7
    email: TextSchema.optional(), // C.3.4.8
  })
  .strict();
export type Sender = z.infer<typeof SenderSchema>;

export const LiteratureSchema = z
  .object({
    reference: TextSchema, // C.4.r.1 (Vancouver)
    document: AttachmentSchema.optional(), // C.4.r.2 (FLAG_LIT_ATTACH)
  })
  .strict();

export const StudySchema = z
  .object({
    registrations: z
      .array(z.object({ number: TextSchema, country: CountrySchema.optional() }).strict())
      .default([]), // C.5.1.r.1 / C.5.1.r.2
    name: nf(TextSchema).optional(), // C.5.2
    sponsorStudyNumber: nf(TextSchema).optional(), // C.5.3
    studyType: CodeSchema, // C.5.4
  })
  .strict();
export type Study = z.infer<typeof StudySchema>;

export const CaseSectionSchema = z
  .object({
    safetyReportId: z.string().regex(SAFETY_REPORT_ID_PATTERN, 'C.1.1 : pays-entreprise-numéro'), // C.1.1
    transmissionDate: Hl7TsSchema, // C.1.2
    reportType: CodeSchema, // C.1.3
    initialReceiptDate: Hl7TsSchema, // C.1.4
    latestReceiptDate: Hl7TsSchema, // C.1.5
    additionalDocumentsAvailable: z.boolean(), // C.1.6.1
    documents: z.array(DocumentSchema).default([]), // C.1.6.1.r
    fulfilExpeditedCriteria: nf(z.boolean()), // C.1.7
    worldwideUniqueId: TextSchema, // C.1.8.1 (jamais modifié par un retransmetteur)
    firstSender: CodeSchema, // C.1.8.2
    otherCaseIdentifiers: z
      .union([z.literal(true), z.object({ nullFlavor: NullFlavorSchema })])
      .optional(), // C.1.9.1
    otherIdentifiers: z.array(OtherIdentifierSchema).default([]), // C.1.9.1.r
    linkedReports: z.array(TextSchema).default([]), // C.1.10.r
    nullificationAmendment: z.enum(['1', '2']).optional(), // C.1.11.1
    nullificationReason: TextSchema.optional(), // C.1.11.2
    primarySources: z.array(PrimarySourceSchema).min(1), // C.2.r
    sender: SenderSchema, // C.3
    literature: z.array(LiteratureSchema).default([]), // C.4.r
    study: StudySchema.optional(), // C.5
  })
  .strict();
export type CaseSection = z.infer<typeof CaseSectionSchema>;
