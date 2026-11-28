/**
 * Référentiels communs : produits, teneurs (DIN), substances, organisations, partenaires,
 * personnes et autorisations (M0 §5.2, §7.1.12 ; implémentation `apps/api/src/m0-core/referentials`).
 *
 * Les modules lisent ces données par l'API publique de M0 (jamais par sa base) ; le statut d'un
 * DIN change par cette API, à la demande de M5 ou M4 (événement `core.presentation.din_status_changed`).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  isoDateSchema,
  uuidSchema,
  type IsoDate,
  type RequestContext,
  type UUID,
} from './common.js';
import {
  authorizationStatusSchema,
  authorizationTypeSchema,
  dinSchema,
  dinStatusSchema,
  organizationRoleSchema,
  partnerTypeSchema,
  productStatusSchema,
  regulatoryRoleSchema,
  rsdScheduleSchema,
  rsdSymbolSchema,
  type RegulatoryRole,
} from './enums.js';

/** Types de référentiels gérés par M0. */
export const REFERENTIAL_KINDS = [
  'product',
  'presentation',
  'substance',
  'organization',
  'partner',
  'person',
  'authorization',
] as const;
/** Type de référentiel. */
export type ReferentialKind = (typeof REFERENTIAL_KINDS)[number];
/** Schéma d'un {@link ReferentialKind}. */
export const referentialKindSchema = z.enum(REFERENTIAL_KINDS);

/**
 * Désignation réglementaire interrogeable par `listPersonsByRole` : toute
 * {@link RegulatoryRole}, y compris `qhp` (DC-M2-04, A19).
 */
export type PersonLookupRole = RegulatoryRole;

/** Numéro d'entreprise du Québec (10 chiffres). */
export const neqSchema = z.string().regex(/^\d{10}$/, 'NEQ à 10 chiffres attendu');

/** Code pays ISO 3166-1 alpha-2. */
export const countryCodeSchema = z.string().regex(/^[A-Z]{2}$/);

/** Adresse d'une organisation (personne morale : pas une PII de patient). */
export const organizationAddressSchema = z
  .object({
    line1: z.string().min(1),
    line2: z.string().optional(),
    city: z.string().min(1),
    province: z.string().optional(),
    postalCode: z.string().optional(),
    country: countryCodeSchema,
  })
  .strict();

/** Substance. */
export const substanceSchema = z
  .object({
    id: uuidSchema,
    innFr: z.string().min(1),
    innEn: z.string().min(1),
    rsdSchedule: rsdScheduleSchema,
    symbol: rsdSymbolSchema,
    atcCode: z.string().max(7).optional(),
  })
  .strict();
/** Vue d'une substance. */
export type SubstanceView = z.infer<typeof substanceSchema>;

/** Teneur d'un produit (un DIN par teneur). */
export const presentationSchema = z
  .object({
    id: uuidSchema,
    productId: uuidSchema,
    strength: z.string().min(1),
    din: dinSchema.optional(),
    dinStatus: dinStatusSchema,
    marketDate: isoDateSchema.optional(),
    upcGtin: z.string().max(14).optional(),
    /** Format de l'emballage (M4-00 (c)). */
    unitsPerPack: z.number().int().positive().optional(),
    /** Quantité de substance par unité, en mg (conversion du rapport mensuel RSD, M4-00 (c)). */
    substanceAmountPerUnitMg: z.number().positive().optional(),
    /** Unité de base (« mg » par défaut, M4-00 (c)). */
    baseUnit: z.string().min(1).max(20).optional(),
  })
  .strict();
/** Vue d'une teneur (DIN). */
export type PresentationView = z.infer<typeof presentationSchema>;

/** Produit (regroupe ses teneurs et substances). */
export const productSchema = z
  .object({
    id: uuidSchema,
    brandName: z.string().min(1),
    dosageForm: z.string().min(1),
    route: z.string().min(1),
    sterile: z.boolean(),
    storageCondition: z.string().optional(),
    licensorPartnerId: uuidSchema.optional(),
    status: productStatusSchema,
    substanceIds: z.array(uuidSchema),
    presentations: z.array(presentationSchema),
  })
  .strict();
/** Vue d'un produit. */
export type ProductView = z.infer<typeof productSchema>;

/** Organisation (Biomed et ses partenaires). */
export const organizationSchema = z
  .object({
    id: uuidSchema,
    legalName: z.string().min(1),
    nameOnRsdLicence: z.string().optional(),
    neq: neqSchema.optional(),
    /** Ex. `101061-B`. */
    delNumber: z.string().optional(),
    address: organizationAddressSchema,
    countryCode: countryCodeSchema,
    provinceCode: z.string().max(3).optional(),
    roles: z.array(organizationRoleSchema),
    smallBusinessStatusUntil: isoDateSchema.optional(),
  })
  .strict();
/** Vue d'une organisation. */
export type OrganizationView = z.infer<typeof organizationSchema>;

/** Partenaire (rôle d'une organisation envers Biomed). */
export const partnerSchema = z
  .object({
    id: uuidSchema,
    organizationId: uuidSchema,
    partnerType: partnerTypeSchema,
    active: z.boolean(),
  })
  .strict();
/** Vue d'un partenaire. */
export type PartnerView = z.infer<typeof partnerSchema>;

/** Désignation réglementaire datée d'une personne (`PersonRegulatoryRole`). */
export const personRegulatoryRoleSchema = z
  .object({
    id: uuidSchema,
    role: regulatoryRoleSchema,
    siteRef: z.string().optional(),
    validFrom: isoDateSchema,
    validTo: isoDateSchema.optional(),
    designationDocumentId: uuidSchema.optional(),
  })
  .strict();

/**
 * Personne (RP, RQ, RQS au sens du RSD ; responsables PV, AQ, Loi 25). Le nom et le courriel
 * professionnel sont des renseignements personnels d'employé : exclus des journaux.
 */
export const personSchema = z
  .object({
    id: uuidSchema,
    userId: uuidSchema.optional(),
    organizationId: uuidSchema,
    fullName: z.string().min(1),
    title: z.string().optional(),
    workEmail: z.string().email().optional(),
    regulatoryRoles: z.array(personRegulatoryRoleSchema),
  })
  .strict();
/** Vue d'une personne. */
export type PersonView = z.infer<typeof personSchema>;

/** Autorisation réglementaire (DIN, licence, permis…), suivie par M5. */
export const authorizationSchema = z
  .object({
    id: uuidSchema,
    type: authorizationTypeSchema,
    number: z.string().optional(),
    status: authorizationStatusSchema,
    holderOrganizationId: uuidSchema,
    productPresentationId: uuidSchema.optional(),
    issuedAt: isoDateSchema.optional(),
    expiresAt: isoDateSchema.optional(),
    conditions: z.string().optional(),
  })
  .strict();
/** Vue d'une autorisation réglementaire. */
export type AuthorizationView = z.infer<typeof authorizationSchema>;

/** Schéma de la vue d'un référentiel, par type. */
export const referentialViewSchemas = {
  product: productSchema,
  presentation: presentationSchema,
  substance: substanceSchema,
  organization: organizationSchema,
  partner: partnerSchema,
  person: personSchema,
  authorization: authorizationSchema,
} as const satisfies Record<ReferentialKind, z.AnyZodObject>;

/**
 * Schéma de l'entrée d'`upsert`, par type : la vue sans `id` (création) ou avec `id` (mise à
 * jour) ; les collections dérivées (`presentations`, `regulatoryRoles`) ne sont pas modifiables
 * par l'upsert du parent.
 */
export const referentialUpsertSchemas = {
  product: productSchema.omit({ presentations: true }).partial({ id: true }),
  presentation: presentationSchema.partial({ id: true }),
  substance: substanceSchema.partial({ id: true }),
  organization: organizationSchema.partial({ id: true }),
  partner: partnerSchema.partial({ id: true }),
  person: personSchema.omit({ regulatoryRoles: true }).partial({ id: true }),
  authorization: authorizationSchema.partial({ id: true }),
} as const satisfies Record<ReferentialKind, z.AnyZodObject>;

/** Service des référentiels. */
export interface ReferentialService {
  getProduct(id: UUID): Promise<ProductView>;
  findPresentationByDin(din: string): Promise<PresentationView | null>;
  listProducts(filter?: { status?: string[]; rsdSchedule?: string[] }): Promise<ProductView[]>;
  getOrganization(id: UUID): Promise<OrganizationView>;
  listPersonsByRole(role: PersonLookupRole, asOf?: IsoDate): Promise<PersonView[]>;
  /** `data` est validé par `referentialUpsertSchemas[kind]` ; motif obligatoire en modification. */
  upsert<T extends ReferentialKind>(
    ctx: RequestContext,
    kind: T,
    data: unknown,
    reason?: string,
  ): Promise<{ id: UUID }>;
}
