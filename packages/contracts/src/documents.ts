/**
 * Gestion documentaire, export et import (M0 §7.1.7 ; implémentation `packages/documents`).
 *
 * Une version signée est immuable ; une version `in_review` est figée (contenu, champs fusionnés,
 * hachage). Les gabarits des modules vivent sous `packages/documents/templates/m<n>/`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  entityRefSchema,
  isoInstantSchema,
  jsonValueSchema,
  moduleCodeSchema,
  sha256HexSchema,
  uuidSchema,
  type EntityRef,
  type IsoInstant,
  type JsonValue,
  type Locale,
  type ModuleCode,
  type RequestContext,
  type TxClient,
  type UUID,
} from './common.js';
import {
  confidentialitySchema,
  documentLifecycleSchema,
  documentTypeSchema,
  documentVersionStatusSchema,
  type Confidentiality,
  type DocumentLifecycle,
  type DocumentType,
  type DocumentVersionStatus,
} from './enums.js';
import {
  signatureMeaningSchema,
  signatureViewSchema,
  type SignatureMeaning,
  type SignatureView,
} from './esign.js';

/** Statut d'une version de document (alias de {@link DocumentVersionStatus}). */
export type VersionStatus = DocumentVersionStatus;

/** Langue d'un document créé dans BioVigil. */
export const DOCUMENT_CREATE_LANGUAGES = ['fr', 'en', 'bilingual'] as const;
/** Langue d'un document créé dans BioVigil. */
export type DocumentCreateLanguage = (typeof DOCUMENT_CREATE_LANGUAGES)[number];

/** Rôle d'un rattachement document ↔ entité. */
export const DOCUMENT_LINK_ROLES = ['subject', 'evidence', 'reference'] as const;
/** Rôle d'un rattachement. */
export type DocumentLinkRole = (typeof DOCUMENT_LINK_ROLES)[number];

/** Source du contenu d'un nouveau document. */
export type DocumentSource =
  | { kind: 'template'; templateDocumentId: UUID; mergeContext?: EntityRef[] }
  | { kind: 'blank' }
  /** Binaire (DOCX/PDF reçu) : `contentFormat = binary`. */
  | { kind: 'upload'; fileId: UUID }
  /** Ex. rapport généré par un module. */
  | { kind: 'generated'; tiptapJson: JsonValue };

/** Étape d'un plan de signature. */
export interface SignaturePlanStep {
  order: number;
  meaning: SignatureMeaning;
  assigneeUserId?: UUID;
  assigneeRole?: string;
}

/** Entrée de `DocumentService.create`. */
export interface CreateDocumentInput {
  type: DocumentType;
  title: string;
  module: ModuleCode;
  language: DocumentCreateLanguage;
  confidentiality?: Confidentiality;
  classificationCode: string;
  links?: { entity: EntityRef; role?: DocumentLinkRole }[];
  source: DocumentSource;
  signaturePlanOverride?: SignaturePlanStep[];
}

const signaturePlanStepSchema = z
  .object({
    order: z.number().int().positive(),
    meaning: signatureMeaningSchema,
    assigneeUserId: uuidSchema.optional(),
    assigneeRole: z.string().optional(),
  })
  .strict();

/** Schéma d'un {@link CreateDocumentInput}. */
export const createDocumentInputSchema = z
  .object({
    type: documentTypeSchema,
    title: z.string().trim().min(1).max(500),
    module: moduleCodeSchema,
    language: z.enum(DOCUMENT_CREATE_LANGUAGES),
    confidentiality: confidentialitySchema.optional(),
    classificationCode: z.string().min(1),
    links: z
      .array(
        z
          .object({ entity: entityRefSchema, role: z.enum(DOCUMENT_LINK_ROLES).optional() })
          .strict(),
      )
      .optional(),
    source: z.discriminatedUnion('kind', [
      z
        .object({
          kind: z.literal('template'),
          templateDocumentId: uuidSchema,
          mergeContext: z.array(entityRefSchema).optional(),
        })
        .strict(),
      z.object({ kind: z.literal('blank') }).strict(),
      z.object({ kind: z.literal('upload'), fileId: uuidSchema }).strict(),
      z.object({ kind: z.literal('generated'), tiptapJson: jsonValueSchema }).strict(),
    ]),
    signaturePlanOverride: z.array(signaturePlanStepSchema).optional(),
  })
  .strict();

/** Vue d'une version de document. */
export interface VersionView {
  id: UUID;
  /** `major.minor`, ex. `1.0`. */
  version: string;
  status: VersionStatus;
  hashSha256?: string;
  lockedAt?: IsoInstant;
  renditions: {
    format: string;
    language: string;
    fileId: UUID;
    sha256: string;
    conformance?: string;
  }[];
  signatures: SignatureView[];
  steps: {
    /** Identifiant de l'étape (entité `signature_step` de l'échéance `CORE_SIGNATURE_STEP`). */
    id?: UUID;
    order: number;
    meaning: SignatureMeaning;
    assignee?: string;
    status: string;
  }[];
}

/** Schéma d'une {@link VersionView}. */
export const versionViewSchema = z
  .object({
    id: uuidSchema,
    version: z.string().regex(/^\d+\.\d+$/),
    status: documentVersionStatusSchema,
    hashSha256: sha256HexSchema.optional(),
    lockedAt: isoInstantSchema.optional(),
    renditions: z.array(
      z
        .object({
          format: z.string(),
          language: z.string(),
          fileId: uuidSchema,
          sha256: sha256HexSchema,
          conformance: z.string().optional(),
        })
        .strict(),
    ),
    signatures: z.array(signatureViewSchema),
    steps: z.array(
      z
        .object({
          id: uuidSchema.optional(),
          order: z.number().int().positive(),
          meaning: signatureMeaningSchema,
          assignee: z.string().optional(),
          status: z.string(),
        })
        .strict(),
    ),
  })
  .strict();

/** Vue d'un document. */
export interface DocumentView {
  id: UUID;
  number: string;
  type: DocumentType;
  title: string;
  module: ModuleCode;
  language: string;
  confidentiality: Confidentiality;
  classificationCode: string;
  retentionClass: string;
  retentionUntil?: IsoInstant;
  legalHold: boolean;
  lifecycle: DocumentLifecycle;
  currentVersion: VersionView;
  effectiveVersion?: VersionView;
  links: { entity: EntityRef; role: string }[];
}

/** Schéma d'une {@link DocumentView}. */
export const documentViewSchema = z
  .object({
    id: uuidSchema,
    number: z.string(),
    type: documentTypeSchema,
    title: z.string(),
    module: moduleCodeSchema,
    language: z.string(),
    confidentiality: confidentialitySchema,
    classificationCode: z.string(),
    retentionClass: z.string(),
    retentionUntil: isoInstantSchema.optional(),
    legalHold: z.boolean(),
    lifecycle: documentLifecycleSchema,
    currentVersion: versionViewSchema,
    effectiveVersion: versionViewSchema.optional(),
    links: z.array(z.object({ entity: entityRefSchema, role: z.string() }).strict()),
  })
  .strict();

/** Différence entre deux versions. */
export interface VersionDiff {
  blocks: {
    op: 'equal' | 'insert' | 'delete' | 'modify';
    path: string;
    before?: string;
    after?: string;
  }[];
  mergeFieldChanges: { key: string; before?: string; after?: string }[];
}

/** Schéma d'une {@link VersionDiff}. */
export const versionDiffSchema = z
  .object({
    blocks: z.array(
      z
        .object({
          op: z.enum(['equal', 'insert', 'delete', 'modify']),
          path: z.string(),
          before: z.string().optional(),
          after: z.string().optional(),
        })
        .strict(),
    ),
    mergeFieldChanges: z.array(
      z
        .object({ key: z.string(), before: z.string().optional(), after: z.string().optional() })
        .strict(),
    ),
  })
  .strict();

/** Service de gestion documentaire. */
export interface DocumentService {
  create(ctx: RequestContext, input: CreateDocumentInput): Promise<DocumentView>;
  get(ctx: RequestContext, id: UUID): Promise<DocumentView>;
  /** Vue d'une version (lecture seule ; `NOT_FOUND` si inconnue, contrôle de lecture du document). */
  getVersion(ctx: RequestContext, versionId: UUID): Promise<VersionView>;
  listForEntity(
    ctx: RequestContext,
    entity: EntityRef,
    filter?: { types?: DocumentType[]; status?: VersionStatus[] },
  ): Promise<DocumentView[]>;
  /** `CONFLICT` si `revision` est périmée. */
  updateContent(
    ctx: RequestContext,
    versionId: UUID,
    input: { tiptapJson: JsonValue; revision: number },
  ): Promise<{ revision: number }>;
  newVersion(
    ctx: RequestContext,
    documentId: UUID,
    input: { kind: 'minor' | 'major'; changeReason: string },
  ): Promise<VersionView>;
  /** Gel + instantané des champs fusionnés + hachage + étapes de signature. */
  submitForReview(ctx: RequestContext, versionId: UUID): Promise<VersionView>;
  reject(ctx: RequestContext, versionId: UUID, reason: string): Promise<VersionView>;
  /** Appelé par EsignService après chaque signature ; passe à approved/signed lorsque le plan est complet. */
  onSignatureApplied(
    ctx: RequestContext & { tx: TxClient },
    versionId: UUID,
    signatureId: UUID,
  ): Promise<VersionView>;
  /** Appelé par M6. */
  markSubmitted(
    ctx: RequestContext,
    versionId: UUID,
    submissionId: UUID,
    signatureId: UUID,
  ): Promise<VersionView>;
  retire(
    ctx: RequestContext,
    versionId: UUID,
    reason: string,
    signatureId: UUID,
  ): Promise<VersionView>;
  link(ctx: RequestContext, documentId: UUID, entity: EntityRef, role?: string): Promise<void>;
  unlink(ctx: RequestContext, documentId: UUID, entity: EntityRef, reason: string): Promise<void>;
  setLegalHold(
    ctx: RequestContext,
    scope: { documentIds?: UUID[]; entity?: EntityRef },
    reason: string,
  ): Promise<{ holdId: UUID }>;
  releaseLegalHold(ctx: RequestContext, holdId: UUID, reason: string): Promise<void>;
  compare(ctx: RequestContext, fromVersionId: UUID, toVersionId: UUID): Promise<VersionDiff>;
}

/** Type d'un champ fusionné. */
export const MERGE_FIELD_TYPES = ['text', 'date', 'number', 'list'] as const;

/** Fournisseur de champs fusionnés déclaré par un module (espace de noms). */
export interface MergeFieldProvider {
  /** `product`, `presentation`, `icsr`, `recall`… */
  namespace: string;
  fields: {
    /** Ex. `product.brand_name`. */
    key: string;
    labelKey: string;
    type: (typeof MERGE_FIELD_TYPES)[number];
    pii: boolean;
  }[];
  resolve(
    ctx: RequestContext,
    entity: EntityRef,
    keys: string[],
    locale: Locale,
  ): Promise<Record<string, { value: string | null; sourceRef: EntityRef; asOf: IsoInstant }>>;
}

/** Format d'un élément de paquet ZIP. */
export const PACKAGE_ITEM_FORMATS = ['pdfa', 'docx', 'original', 'xml'] as const;

/** Manifeste d'un paquet ZIP exporté (avec SHA256SUMS). */
export interface PackageManifest {
  packageId: UUID;
  createdAt: IsoInstant;
  createdBy: UUID;
  items: {
    path: string;
    documentNumber: string;
    version: string;
    sha256: string;
    status: VersionStatus;
  }[];
}

/** Schéma d'un {@link PackageManifest}. */
export const packageManifestSchema = z
  .object({
    packageId: uuidSchema,
    createdAt: isoInstantSchema,
    createdBy: uuidSchema,
    items: z.array(
      z
        .object({
          path: z.string(),
          documentNumber: z.string(),
          version: z.string(),
          sha256: sha256HexSchema,
          status: documentVersionStatusSchema,
        })
        .strict(),
    ),
  })
  .strict();

/** Entrée de `ExportService.buildPackage`. */
export interface BuildPackageInput {
  name: string;
  items: { versionId: UUID; format: (typeof PACKAGE_ITEM_FORMATS)[number]; pathInZip?: string }[];
  /** Contrôle `TransferGuard` si la destination est une organisation. */
  destination?: { organizationId: UUID };
}

/** Schéma d'un {@link BuildPackageInput}. */
export const buildPackageInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    items: z
      .array(
        z
          .object({
            versionId: uuidSchema,
            format: z.enum(PACKAGE_ITEM_FORMATS),
            pathInZip: z.string().max(500).optional(),
          })
          .strict(),
      )
      .min(1),
    destination: z.object({ organizationId: uuidSchema }).strict().optional(),
  })
  .strict();

/** Service d'export (DOCX, PDF/A, paquets ZIP). */
export interface ExportService {
  renderDocx(
    ctx: RequestContext,
    versionId: UUID,
    opts?: { language?: Locale },
  ): Promise<{ fileId: UUID; sha256: string }>;
  renderPdfA(
    ctx: RequestContext,
    versionId: UUID,
    opts?: {
      language?: Locale;
      /** Défaut `true` si la version est signée. */
      includeSignaturePage?: boolean;
      includeAuditSummary?: boolean;
    },
  ): Promise<{ fileId: UUID; sha256: string; conformance: string }>;
  buildPackage(
    ctx: RequestContext,
    input: BuildPackageInput,
  ): Promise<{ fileId: UUID; sha256: string; manifest: PackageManifest }>;
}

/** Statut d'origine déclaré pour un document importé. */
export const IMPORT_ORIGINAL_STATUSES = ['signed', 'superseded', 'draft'] as const;

/** Entrée de `ImportService.confirmItem`. */
export interface ConfirmImportItemInput {
  type: DocumentType;
  title: string;
  language: DocumentCreateLanguage;
  classificationCode: string;
  links: { entity: EntityRef; role?: string }[];
  originalStatus: (typeof IMPORT_ORIGINAL_STATUSES)[number];
  confidentiality: Confidentiality;
}

/** Schéma d'un {@link ConfirmImportItemInput}. */
export const confirmImportItemInputSchema = z
  .object({
    type: documentTypeSchema,
    title: z.string().trim().min(1).max(500),
    language: z.enum(DOCUMENT_CREATE_LANGUAGES),
    classificationCode: z.string().min(1),
    links: z.array(z.object({ entity: entityRefSchema, role: z.string().optional() }).strict()),
    originalStatus: z.enum(IMPORT_ORIGINAL_STATUSES),
    confidentiality: confidentialitySchema,
  })
  .strict();

/** Service d'import de la documentation antérieure. */
export interface ImportService {
  createBatch(
    ctx: RequestContext,
    input: { sourceDescription: string; procedureDocumentId?: UUID },
  ): Promise<{ batchId: UUID; number: string }>;
  addFiles(ctx: RequestContext, batchId: UUID, fileIds: UUID[]): Promise<{ itemIds: UUID[] }>;
  confirmItem(
    ctx: RequestContext,
    itemId: UUID,
    input: ConfirmImportItemInput,
  ): Promise<{ documentId: UUID }>;
  excludeItem(ctx: RequestContext, itemId: UUID, reason: string): Promise<void>;
  /** Produit le procès-verbal de transfert à signer. */
  closeBatch(ctx: RequestContext, batchId: UUID): Promise<{ transferRecordDocumentId: UUID }>;
}
