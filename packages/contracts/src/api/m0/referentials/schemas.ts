/**
 * Schémas REST des référentiels de M0 ajoutés par le lot M0-42 (M0 §5.2, §7.1.12, §7.2) :
 * filtres de liste, suppression logique, changement de statut du DIN (transitions contrôlées),
 * désignations réglementaires datées, ententes des partenaires, approbation des jours fériés et
 * fin d'une autorisation de communication hors Québec (Loi 25, art. 17).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  isoDateSchema,
  isoInstantSchema,
  pageRequestQuerySchema,
  reasonSchema,
  uuidSchema,
} from '../../../common.js';
import {
  agreementKindSchema,
  dinSchema,
  dinStatusSchema,
  regulatoryRoleSchema,
  type DinStatus,
} from '../../../enums.js';
import { csvQuery } from '../schemas.js';

// ───────────────────────────── Statut du DIN ─────────────────────────────

/**
 * Transitions permises du statut d'un DIN (`DinStatus`). La spec ne les énumère pas : graphe
 * prudent retenu par M0-42 (question ouverte QO-M0-42-01) — `pending` → `assigned` (DIN
 * attribué) ; `assigned` → `marketed` (date de commercialisation) ; `marketed` ⇄ `dormant` ;
 * tout état non terminal → `cancelled` ; `cancelled` est terminal.
 */
export const DIN_STATUS_TRANSITIONS: Readonly<Record<DinStatus, readonly DinStatus[]>> = {
  pending: ['assigned', 'cancelled'],
  assigned: ['marketed', 'cancelled'],
  marketed: ['dormant', 'cancelled'],
  dormant: ['marketed', 'cancelled'],
  cancelled: [],
};

/** Vrai si la transition `from` → `to` du statut d'un DIN est permise. */
export function isDinStatusTransitionAllowed(from: DinStatus, to: DinStatus): boolean {
  return DIN_STATUS_TRANSITIONS[from].includes(to);
}

/** Statuts qui exigent un DIN attribué. */
export const DIN_REQUIRED_STATUSES: readonly DinStatus[] = ['assigned', 'marketed', 'dormant'];

/** Corps de `POST /referentials/presentation/{id}/din-status` (demande de M5 ou de M4). */
export const dinStatusChangeBodySchema = z
  .object({
    to: dinStatusSchema,
    /** DIN attribué (obligatoire pour passer de `pending` à `assigned` s'il manque). */
    din: dinSchema.optional(),
    /** Date de commercialisation (obligatoire pour `marketed` si elle manque). */
    marketDate: isoDateSchema.optional(),
    reason: reasonSchema,
  })
  .strict();
/** Corps d'un changement de statut du DIN. */
export type DinStatusChangeBody = z.infer<typeof dinStatusChangeBodySchema>;

// ───────────────────────────── Listes et suppression ─────────────────────────────

const boolQuery = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();

/** Chaîne de requête de `GET /referentials/{kind}`. */
export const referentialListQuerySchema = pageRequestQuerySchema.extend({
  /** Inclure les éléments supprimés logiquement (défaut : non). */
  includeDeleted: boolQuery,
  /** `person` : désignation active (`listPersonsByRole`). */
  role: regulatoryRoleSchema.optional(),
  /** `person` : date d'effet de la désignation (défaut : aujourd'hui, HE). */
  asOf: isoDateSchema.optional(),
  /** `presentation` : recherche par DIN. */
  din: dinSchema.optional(),
  /** `presentation`, `authorization` : teneurs d'un produit. */
  productId: uuidSchema.optional(),
  /** `partner`, `person`, `authorization` : organisation (titulaire). */
  organizationId: uuidSchema.optional(),
  /** Filtre de statut (`product`, `presentation`, `authorization`). */
  status: csvQuery(z.string().regex(/^[a-z_]+$/)).optional(),
});
/** Filtres de liste d'un référentiel. */
export type ReferentialListQuery = z.infer<typeof referentialListQuerySchema>;

/** Corps de `DELETE /referentials/{kind}/{id}` (suppression logique, motif obligatoire). */
export const referentialDeleteBodySchema = z.object({ reason: reasonSchema }).strict();

// ───────────────────────────── Désignations ─────────────────────────────

/** Paramètres de `/referentials/person/{id}/designations/{designationId}`. */
export const designationParamsSchema = z.object({ id: uuidSchema, designationId: uuidSchema });

/** Corps de `POST /referentials/person/{id}/designations` (désignation datée). */
export const designationBodySchema = z
  .object({
    role: regulatoryRoleSchema,
    /** Installation RSD (référence M4/M5). */
    siteRef: z.string().trim().min(1).max(100).optional(),
    validFrom: isoDateSchema,
    validTo: isoDateSchema.optional(),
    designationDocumentId: uuidSchema.optional(),
    reason: reasonSchema.optional(),
  })
  .strict()
  .refine((b) => b.validTo === undefined || b.validTo >= b.validFrom, {
    message: 'validTo doit suivre validFrom',
    path: ['validTo'],
  });

/** Corps de `POST /referentials/person/{id}/designations/{designationId}/end`. */
export const designationEndBodySchema = z
  .object({ validTo: isoDateSchema, reason: reasonSchema })
  .strict();

// ───────────────────────────── Ententes des partenaires ─────────────────────────────

/** Corps de `POST /referentials/partner/{id}/agreements`. */
export const partnerAgreementBodySchema = z
  .object({
    kind: agreementKindSchema,
    /** Entente signée (document de la GED). */
    documentId: uuidSchema,
    effectiveFrom: isoDateSchema,
    effectiveTo: isoDateSchema.optional(),
    reason: reasonSchema.optional(),
  })
  .strict()
  .refine((b) => b.effectiveTo === undefined || b.effectiveTo >= b.effectiveFrom, {
    message: 'effectiveTo doit suivre effectiveFrom',
    path: ['effectiveTo'],
  });

/** Vue d'une entente de partenaire (`PartnerAgreement`). */
export const partnerAgreementViewSchema = z
  .object({
    id: uuidSchema,
    partnerId: uuidSchema,
    kind: agreementKindSchema,
    documentId: uuidSchema,
    effectiveFrom: isoDateSchema,
    effectiveTo: isoDateSchema.optional(),
    createdAt: isoInstantSchema,
  })
  .strict();
/** Vue d'une entente de partenaire. */
export type PartnerAgreementView = z.infer<typeof partnerAgreementViewSchema>;

// ───────────────────────────── Jours fériés ─────────────────────────────

/** Chaîne de requête de `GET /holidays/changes`. */
export const holidayChangesQuerySchema = pageRequestQuerySchema.extend({
  status: csvQuery(z.enum(['proposed', 'approved', 'applied', 'rejected'])).optional(),
});

// ───────────────────────────── Autorisations de communication ─────────────────────────────

/** Corps de `POST /transfer-authorizations/{id}/end` (fin anticipée, motif obligatoire). */
export const transferAuthorizationEndBodySchema = z
  .object({ validTo: isoDateSchema, reason: reasonSchema })
  .strict();
