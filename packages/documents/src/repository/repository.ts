/**
 * Dépôt documentaire (lot M0-23 ; M0 §3.1 P2, §5.2, §7.1.7) : création (gabarit, vide, fichier
 * déposé, contenu généré), consultation, liste, enregistrement du brouillon, nouvelle version
 * (mineure ou majeure), rattachements (`DocumentLink`), numérotation métier, plan de classement,
 * confidentialité, classe et dates de conservation, index de recherche.
 *
 * Chaque écriture est **auditée dans sa transaction** (`audit.record` avec `ctx.tx`) et publie
 * ses événements `core.document*` par l'outbox (`events.publish` dans la même transaction).
 * Aucune PII dans l'audit, les événements ou l'index (le contenu d'un document `restricted_pii`
 * n'est pas indexé ; seule l'empreinte du contenu entre dans l'audit).
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  BiovigilError,
  CONFIDENTIALITIES,
  coreDocumentCreated,
  coreDocumentLinked,
  coreDocumentVersionCreated,
  coreDocumentVersionStatusChanged,
  createDocumentInputSchema,
  entityRefSchema,
  type AuditService,
  type AuthzService,
  type Confidentiality,
  type CreateDocumentInput,
  type DocumentLinkRole,
  type DocLanguage,
  type DocumentType,
  type DocumentVersionStatus,
  type DocumentView,
  type EntityRef,
  type EventBus,
  type JsonValue,
  type ModuleCode,
  type Page,
  type RequestContext,
  type SignatureView,
  type TxClient,
  type TxRequestContext,
  type UUID,
  type VersionView,
} from '@biovigil/contracts';
import type { MergeSnapshot } from '../render/docx/merge-values.js';
import {
  blankDocument,
  canonicalJson,
  parseTiptapContent,
  plainText,
  prismaCitedPassageLookup,
  sha256Hex,
  verifyCitationPassages,
} from './content.js';
import { DOCUMENT_ENTITY_TYPE, DOCUMENT_VERSION_ENTITY_TYPE } from './entity-types.js';
import {
  DEFAULT_NUMBERING_PATTERN,
  NUMBERING_TOKENS,
  expandPlan,
  parsePolicySteps,
  type PlannedStep,
} from './policies.js';
import { signatureView, type SignatureRecords } from './signature-records.js';
import { addYears, easternYear } from './time.js';

/** Client de transaction Prisma. */
export type Tx = Prisma.TransactionClient;

/** Client Prisma d'un `TxClient` des contrats (opaque). */
export function prismaTx(tx: TxClient): Tx {
  return tx as unknown as Tx;
}

/** Dépendances du dépôt. */
export interface DocumentRepositoryDeps {
  prisma: PrismaClient;
  audit: AuditService;
  events: EventBus;
  authz: AuthzService;
  /** Lecture et invalidation des signatures (`EsignService` réel de M0-25, ou table). */
  signatures: SignatureRecords;
  /** Registre des types d'entités : valide les rattachements (M0 §5.1). */
  entityTypes?: { resolve(ref: EntityRef): unknown };
  /** Horloge (tests). */
  now?: () => Date;
  /** Délai des transactions interactives, en ms (défaut 30 s). */
  transactionTimeoutMs?: number;
}

/** Filtre de {@link DocumentRepository.list}. */
export interface DocumentListQuery {
  entity?: EntityRef;
  types?: DocumentType[];
  status?: DocumentVersionStatus[];
  /** Langue du document. */
  language?: DocLanguage;
  /** Recherche dans le numéro et le titre (sans distinction de casse). */
  q?: string;
  cursor?: string;
  limit?: number;
}

/** Résultat de recherche plein texte. */
export interface DocumentSearchHit {
  documentId: UUID;
  number: string;
  title: string;
  rank: number;
}

/** Relations chargées avec une version. */
export const versionInclude = {
  renditions: { include: { file: true }, orderBy: { createdAt: 'asc' } },
  signatureSteps: { orderBy: { order: 'asc' } },
} satisfies Prisma.DocumentVersionInclude;

/** Ligne de version avec ses rendus et ses étapes. */
export type VersionRow = Prisma.DocumentVersionGetPayload<{ include: typeof versionInclude }>;

const documentInclude = {
  classificationNode: true,
  // Rattachements en vigueur seulement (suppression logique, contrats 0.3.0).
  links: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.DocumentInclude;

/** Ligne de document avec son nœud de classement et ses liens. */
export type DocumentRow = Prisma.DocumentGetPayload<{ include: typeof documentInclude }>;

const CONFIDENTIALITY_RANK: Record<Confidentiality, number> = Object.fromEntries(
  CONFIDENTIALITIES.map((c, i) => [c, i]),
) as Record<Confidentiality, number>;

/** Année sentinelle des compteurs perpétuels (motif sans `{year}`). */
export const PERPETUAL_SEQUENCE_YEAR = 2000;

/** Permission de lecture d'un document. */
export const DOCUMENT_READ_PERMISSION = 'core.document.read';

/** Attributs ABAC d'un document (politiques de `@biovigil/identity/authz`). */
export function documentAttributes(
  doc: Pick<DocumentRow, 'confidentiality' | 'type' | 'module' | 'ownerUserId'>,
  extra: Record<string, JsonValue> = {},
): Record<string, JsonValue> {
  return {
    confidentiality: doc.confidentiality,
    documentType: doc.type,
    module: doc.module,
    ownerUserIds: [doc.ownerUserId],
    ...extra,
  };
}

/** Rôle d'un rattachement accepté par l'événement `core.document.linked`. */
function linkRole(role: string): DocumentLinkRole {
  if (role === 'subject' || role === 'evidence' || role === 'reference') return role;
  throw new BiovigilError('VALIDATION', 'core.documents.errors.linkRole', { role });
}

function encodeCursor(id: string): string {
  return Buffer.from(id, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string | undefined): string | undefined {
  if (!cursor) return undefined;
  const id = Buffer.from(cursor, 'base64url').toString('utf8');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BiovigilError('VALIDATION', 'errors.page.cursor');
  return id;
}

/** Dépôt documentaire. */
export class DocumentRepository {
  readonly prisma: PrismaClient;

  constructor(readonly deps: DocumentRepositoryDeps) {
    this.prisma = deps.prisma;
  }

  /** Instant courant. */
  now(): Date {
    return (this.deps.now ?? (() => new Date()))();
  }

  /** Exécute `fn` dans la transaction du contexte, ou dans une nouvelle transaction. */
  async inTx<T>(
    ctx: RequestContext,
    fn: (tctx: TxRequestContext, tx: Tx) => Promise<T>,
  ): Promise<T> {
    if (ctx.tx) return fn(ctx as TxRequestContext, prismaTx(ctx.tx));
    return this.prisma.$transaction((tx) => fn({ ...ctx, tx: tx as unknown as TxClient }, tx), {
      timeout: this.deps.transactionTimeoutMs ?? 30_000,
      maxWait: 10_000,
    });
  }

  // ───────────────────────────── Lecture ─────────────────────────────

  /** Document (sans contrôle d'accès ; services M0). */
  async findDocument(id: string, db: Tx | PrismaClient = this.prisma): Promise<DocumentRow | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    return db.document.findFirst({ where: { id, deletedAt: null }, include: documentInclude });
  }

  /** Document ou `NOT_FOUND`. */
  async requireDocument(id: string, db: Tx | PrismaClient = this.prisma): Promise<DocumentRow> {
    const doc = await this.findDocument(id, db);
    if (!doc) throw new BiovigilError('NOT_FOUND', 'core.documents.errors.notFound', { id });
    return doc;
  }

  /** Version et son document, ou `NOT_FOUND`. */
  async requireVersion(
    id: string,
    db: Tx | PrismaClient = this.prisma,
  ): Promise<{ version: VersionRow; document: DocumentRow }> {
    const version = /^[0-9a-f-]{36}$/i.test(id)
      ? await db.documentVersion.findUnique({ where: { id }, include: versionInclude })
      : null;
    const document = version ? await this.findDocument(version.documentId, db) : null;
    if (!version || !document) {
      throw new BiovigilError('NOT_FOUND', 'core.documents.errors.versionNotFound', { id });
    }
    return { version, document };
  }

  /** Vue contractuelle d'une version. */
  async versionView(version: VersionRow, known?: SignatureView[]): Promise<VersionView> {
    // `known` : signatures lues dans la transaction en cours (pas encore visibles hors d'elle).
    const signatures =
      known ??
      (await this.deps.signatures.listForTarget({ documentVersionId: version.id as UUID }));
    return {
      id: version.id as UUID,
      version: version.version,
      status: version.status,
      ...(version.hashSha256 ? { hashSha256: version.hashSha256 } : {}),
      ...(version.lockedAt ? { lockedAt: version.lockedAt.toISOString() } : {}),
      renditions: version.renditions.map((r) => ({
        format: r.format,
        language: r.language,
        fileId: r.fileId as UUID,
        sha256: r.file.sha256,
        ...(r.conformance ? { conformance: r.conformance } : {}),
      })),
      signatures,
      steps: version.signatureSteps.map((s) => ({
        id: s.id as UUID,
        order: s.order,
        meaning: s.meaning,
        ...(s.assigneeUserId || s.assigneeRole
          ? { assignee: s.assigneeUserId ?? s.assigneeRole ?? undefined }
          : {}),
        status: s.status,
      })),
    };
  }

  /** Vue contractuelle d'un document (version courante et version en vigueur). */
  async documentView(doc: DocumentRow, db: Tx | PrismaClient = this.prisma): Promise<DocumentView> {
    const ids = [doc.currentVersionId, doc.effectiveVersionId].filter((v): v is string => !!v);
    const versions = await db.documentVersion.findMany({
      where: { id: { in: ids } },
      include: versionInclude,
    });
    const current = versions.find((v) => v.id === doc.currentVersionId);
    if (!current) throw new BiovigilError('INVALID_STATE', 'core.documents.errors.noVersion');
    const effective = versions.find((v) => v.id === doc.effectiveVersionId);
    return {
      id: doc.id as UUID,
      number: doc.number,
      type: doc.type,
      title: doc.title,
      module: doc.module,
      language: doc.language,
      confidentiality: doc.confidentiality,
      classificationCode: doc.classificationNode.code,
      retentionClass: doc.retentionClassCode,
      ...(doc.retentionUntil ? { retentionUntil: doc.retentionUntil.toISOString() } : {}),
      legalHold: doc.legalHold,
      lifecycle: doc.lifecycle,
      currentVersion: await this.versionView(current),
      ...(effective ? { effectiveVersion: await this.versionView(effective) } : {}),
      links: doc.links.map((l) => ({
        entity: { module: l.entityModule, type: l.entityType, id: l.entityId as UUID },
        role: l.linkRole,
      })),
    };
  }

  /** Contrôle la lecture d'un document (confidentialité, politiques ABAC). */
  async assertRead(ctx: RequestContext, doc: DocumentRow): Promise<void> {
    await this.deps.authz.assert(ctx, DOCUMENT_READ_PERMISSION, {
      entity: { module: 'm0', type: DOCUMENT_ENTITY_TYPE, id: doc.id as UUID },
      attributes: documentAttributes(doc, { view: 'metadata' }),
    });
  }

  /** `DocumentService.get`. */
  async get(ctx: RequestContext, id: UUID): Promise<DocumentView> {
    const doc = await this.requireDocument(id);
    await this.assertRead(ctx, doc);
    return this.documentView(doc);
  }

  /** Liste paginée (curseur), filtrée par entité, type, statut de la version courante et ACL. */
  async list(ctx: RequestContext, query: DocumentListQuery): Promise<Page<DocumentView>> {
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
    const after = decodeCursor(query.cursor);
    const rows = await this.prisma.document.findMany({
      where: {
        deletedAt: null,
        ...(query.types?.length ? { type: { in: query.types } } : {}),
        ...(query.language ? { language: query.language } : {}),
        ...(query.q
          ? {
              OR: [
                { number: { contains: query.q, mode: 'insensitive' as const } },
                { title: { contains: query.q, mode: 'insensitive' as const } },
              ],
            }
          : {}),
        ...(query.entity
          ? {
              links: {
                some: {
                  entityModule: query.entity.module,
                  entityType: query.entity.type,
                  entityId: query.entity.id,
                  deletedAt: null,
                },
              },
            }
          : {}),
        ...(after ? { id: { lt: after } } : {}),
      },
      include: documentInclude,
      orderBy: { id: 'desc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const items: DocumentView[] = [];
    for (const doc of page) {
      const allowed = await this.deps.authz.can(ctx, DOCUMENT_READ_PERMISSION, {
        entity: { module: 'm0', type: DOCUMENT_ENTITY_TYPE, id: doc.id as UUID },
        attributes: documentAttributes(doc, { view: 'metadata' }),
      });
      if (!allowed) continue;
      const view = await this.documentView(doc);
      if (query.status?.length && !query.status.includes(view.currentVersion.status)) continue;
      items.push(view);
    }
    const last = page[page.length - 1];
    return {
      items,
      ...(rows.length > limit && last ? { nextCursor: encodeCursor(last.id) } : {}),
    };
  }

  /** `DocumentService.listForEntity`. */
  async listForEntity(
    ctx: RequestContext,
    entity: EntityRef,
    filter: { types?: DocumentType[]; status?: DocumentVersionStatus[] } = {},
  ): Promise<DocumentView[]> {
    const out: DocumentView[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.list(ctx, {
        entity,
        ...filter,
        limit: 200,
        ...(cursor ? { cursor } : {}),
      });
      out.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);
    return out;
  }

  // ───────────────────────────── Création ─────────────────────────────

  private validateEntity(entity: EntityRef): EntityRef {
    const parsed = entityRefSchema.safeParse(entity);
    if (!parsed.success) throw new BiovigilError('VALIDATION', 'core.documents.errors.badEntity');
    this.deps.entityTypes?.resolve(parsed.data as EntityRef);
    return parsed.data as EntityRef;
  }

  /** Prochain numéro lisible selon le motif de la politique (compteur transactionnel). */
  async nextNumber(
    tx: Tx,
    pattern: string,
    vars: { year: number; area: string; type: string },
  ): Promise<string> {
    let seqWidth = 6;
    let hasSeq = false;
    const template = pattern.replace(NUMBERING_TOKENS, (_m, token: string, width?: string) => {
      if (token === 'year') return String(vars.year);
      if (token === 'area') return vars.area;
      if (token === 'type') return vars.type;
      hasSeq = true;
      seqWidth = width ? Number(width) : 6;
      return '\u0000';
    });
    if (!hasSeq || /[{}]/.test(template)) {
      throw new BiovigilError('VALIDATION', 'core.documents.errors.numberingPattern');
    }
    // Compteur par motif résolu (sans la séquence) : lettres majuscules hors « BIO ».
    const scope =
      template
        .replace('\u0000', '')
        .replace(/^BIO-/, '')
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .slice(0, 10) || 'DOC';
    const key = scope.length >= 2 ? scope : `${scope}X`;
    // Motif sans année : compteur perpétuel, rangé sous l'année sentinelle 2000 (contrainte
    // `number_sequences_year_chk` : 2000 à 2999).
    const year = pattern.includes('{year}') ? vars.year : PERPETUAL_SEQUENCE_YEAR;
    const rows = await tx.$queryRawUnsafe<{ n: string }[]>(
      'SELECT biovigil_number($1::text, $2::integer, $3::integer) AS n',
      key,
      year,
      Math.min(Math.max(seqWidth, 4), 9),
    );
    const seq = Number(rows[0]?.n.split('-').pop() ?? NaN);
    if (!Number.isInteger(seq)) throw new Error('numérotation impossible');
    return template.replace('\u0000', String(seq).padStart(seqWidth, '0'));
  }

  /** `DocumentService.create`. */
  async create(ctx: RequestContext, raw: CreateDocumentInput): Promise<DocumentView> {
    const input = createDocumentInputSchema.parse(raw) as CreateDocumentInput;
    const node = await this.prisma.classificationNode.findUnique({
      where: { code: input.classificationCode },
    });
    if (!node || !node.active) {
      throw new BiovigilError('VALIDATION', 'core.documents.errors.classificationUnknown', {
        code: input.classificationCode,
      });
    }
    const confidentiality = input.confidentiality ?? node.defaultConfidentiality;
    if (CONFIDENTIALITY_RANK[confidentiality] < CONFIDENTIALITY_RANK[node.defaultConfidentiality]) {
      // Valeur prudente : la confidentialité ne descend pas sous celle du nœud de classement.
      throw new BiovigilError('VALIDATION', 'core.documents.errors.confidentialityBelowNode', {
        minimum: node.defaultConfidentiality,
      });
    }
    const attributes: Record<string, JsonValue> = {
      confidentiality,
      documentType: input.type,
      module: input.module,
    };
    await this.deps.authz.assert(ctx, 'core.document.create', { attributes });
    if (input.type === 'template') {
      await this.deps.authz.assert(ctx, 'core.template.manage', { attributes });
    }
    const policy = await this.prisma.documentTypePolicy.findUnique({
      where: { documentType: input.type },
    });
    const retentionCode = node.defaultRetentionClass || policy?.defaultRetention;
    const retention = retentionCode
      ? await this.prisma.retentionClass.findUnique({ where: { code: retentionCode } })
      : null;
    if (!retention) {
      throw new BiovigilError('VALIDATION', 'core.documents.errors.retentionClassUnknown', {
        code: retentionCode ?? null,
      });
    }
    const links = new Map<string, { entity: EntityRef; role: DocumentLinkRole }>();
    const addLink = (entity: EntityRef, role: DocumentLinkRole) => {
      const e = this.validateEntity(entity);
      links.set(`${e.module}:${e.type}:${e.id}:${role}`, { entity: e, role });
    };
    for (const l of input.links ?? []) addLink(l.entity, l.role ?? 'subject');

    // Contenu initial.
    let contentFormat: 'tiptap_json' | 'binary' = 'tiptap_json';
    let content: JsonValue | null = null;
    let sourceFileId: string | null = null;
    let uploadedFormat: UploadedRenditionFormat | undefined;
    let templateDocumentId: string | null = null;
    const source = input.source;
    if (source.kind === 'blank') content = blankDocument() as unknown as JsonValue;
    else if (source.kind === 'generated') {
      content = parseTiptapContent(source.tiptapJson) as unknown as JsonValue;
    } else if (source.kind === 'upload') {
      const file = await this.prisma.fileObject.findUnique({ where: { id: source.fileId } });
      if (!file || file.purgedAt) {
        throw new BiovigilError('NOT_FOUND', 'core.documents.errors.fileNotFound', {
          fileId: source.fileId,
        });
      }
      contentFormat = 'binary';
      sourceFileId = file.id;
      uploadedFormat = renditionFormatOfMime(file.mime);
    } else {
      const template = await this.requireDocument(source.templateDocumentId);
      const effective = template.effectiveVersionId
        ? await this.prisma.documentVersion.findUnique({
            where: { id: template.effectiveVersionId },
          })
        : null;
      if (template.type !== 'template' || !effective?.frozenContent) {
        // Un gabarit est signé avant usage (M0 §10.1).
        throw new BiovigilError('INVALID_STATE', 'core.documents.errors.templateNotSigned', {
          templateDocumentId: template.id,
        });
      }
      await this.assertRead(ctx, template);
      content = effective.frozenContent as JsonValue;
      templateDocumentId = template.id;
      for (const entity of source.mergeContext ?? []) addLink(entity, 'reference');
    }

    const at = this.now();
    const plan = expandPlan(
      {
        ...(policy ? { policy: parsePolicySteps(policy.requiredSteps) } : {}),
        ...(input.signaturePlanOverride ? { override: input.signaturePlanOverride } : {}),
      },
      ctx.actor.id,
    );
    const area = (input.classificationCode.split(/[-.]/)[0] ?? 'GEN')
      .toUpperCase()
      .replace(/[^A-Z]/g, '');
    const retentionUntil =
      retention.trigger === 'created' && retention.durationYears !== null
        ? addYears(at, retention.durationYears)
        : null;

    return this.inTx(ctx, async (tctx, tx) => {
      const number = await this.nextNumber(
        tx,
        policy?.numberingPattern ?? DEFAULT_NUMBERING_PATTERN,
        {
          year: easternYear(at),
          area: area || 'GEN',
          type: input.type.toUpperCase().replace(/[^A-Z]/g, ''),
        },
      );
      const doc = await tx.document.create({
        data: {
          number,
          type: input.type,
          title: input.title,
          module: input.module,
          language: input.language,
          confidentiality,
          origin: source.kind === 'generated' ? 'generated' : 'native',
          classificationNodeId: node.id,
          retentionClassCode: retention.code,
          retentionStartsAt: retention.trigger === 'created' ? at : null,
          retentionUntil,
          ownerUserId: ctx.actor.id,
          templateDocumentId,
          createdBy: ctx.actor.id,
        },
      });
      const version = await tx.documentVersion.create({
        data: {
          documentId: doc.id,
          version: '1.0',
          major: 1,
          minor: 0,
          status: 'draft',
          contentFormat,
          ...(content !== null ? { contentRef: content as Prisma.InputJsonValue } : {}),
          sourceFileId,
          createdBy: ctx.actor.id,
        },
      });
      await tx.document.update({ where: { id: doc.id }, data: { currentVersionId: version.id } });
      if (sourceFileId && uploadedFormat) {
        // Fichier téléversé : rendition « original » au format du fichier (décision 2026-11-29b),
        // lue par les modules qui remettent ce fichier tel quel (ex. XML E2B par M6).
        await tx.documentRendition.create({
          data: {
            documentVersionId: version.id,
            format: uploadedFormat,
            language: input.language,
            fileId: sourceFileId,
            generatorVersion: UPLOAD_RENDITION_GENERATOR,
          },
        });
      }
      await this.createSteps(tx, version.id, plan);
      for (const l of links.values()) {
        await tx.documentLink.create({
          data: {
            documentId: doc.id,
            entityModule: l.entity.module,
            entityType: l.entity.type,
            entityId: l.entity.id,
            linkRole: l.role,
            createdBy: ctx.actor.id,
          },
        });
      }
      const linkList = [...links.values()].map((l) => ({
        entity: { module: l.entity.module, type: l.entity.type, id: l.entity.id },
        role: l.role,
      }));
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: { module: 'm0', type: DOCUMENT_ENTITY_TYPE, id: doc.id as UUID },
        after: {
          number,
          type: input.type,
          module: input.module,
          language: input.language,
          confidentiality,
          classificationCode: node.code,
          retentionClassCode: retention.code,
          retentionClassVersion: retention.version,
          retentionUntil: retentionUntil?.toISOString() ?? null,
          ownerUserId: ctx.actor.id,
          templateDocumentId,
          links: linkList,
        },
        metadata: { source: source.kind },
      });
      await this.auditVersionCreated(tctx, version, content, plan, {
        source: source.kind,
      });
      await this.deps.events.publish(tctx, coreDocumentCreated, {
        documentId: doc.id as UUID,
        number,
        type: input.type,
        module: input.module as ModuleCode,
        links: linkList.map((l) => l.entity as EntityRef),
      });
      await this.deps.events.publish(tctx, coreDocumentVersionCreated, {
        documentId: doc.id as UUID,
        versionId: version.id as UUID,
        version: version.version,
      });
      await this.reindex(tx, doc.id);
      return this.documentView(await this.requireDocument(doc.id, tx), tx);
    });
  }

  /** Crée les étapes du plan de signatures d'une version. */
  async createSteps(tx: Tx, versionId: string, plan: readonly PlannedStep[]): Promise<void> {
    for (const s of plan) {
      await tx.signatureStep.create({
        data: {
          documentVersionId: versionId,
          order: s.order,
          meaning: s.meaning,
          assigneeUserId: s.assigneeUserId ?? null,
          assigneeRole: s.assigneeRole ?? null,
        },
      });
    }
  }

  private async auditVersionCreated(
    tctx: TxRequestContext,
    version: {
      id: string;
      documentId: string;
      version: string;
      contentFormat: string;
      sourceFileId: string | null;
    },
    content: JsonValue | null,
    plan: readonly PlannedStep[],
    metadata: Record<string, JsonValue>,
    reason?: string,
  ): Promise<void> {
    await this.deps.audit.record(tctx, {
      action: 'create',
      entity: { module: 'm0', type: DOCUMENT_VERSION_ENTITY_TYPE, id: version.id as UUID },
      after: {
        documentId: version.documentId,
        version: version.version,
        status: 'draft',
        contentFormat: version.contentFormat,
        contentSha256: content === null ? null : sha256Hex(canonicalJson(content)),
        sourceFileId: version.sourceFileId,
        signaturePlan: plan.map((s) => ({
          order: s.order,
          meaning: s.meaning,
          assigneeUserId: s.assigneeUserId ?? null,
          assigneeRole: s.assigneeRole ?? null,
        })),
      },
      ...(reason ? { reason } : {}),
      metadata,
    });
  }

  // ───────────────────────────── Brouillon et versions ─────────────────────────────

  /** Contrôle d'écriture sur un document. */
  async assertEdit(ctx: RequestContext, doc: DocumentRow): Promise<void> {
    await this.deps.authz.assert(ctx, 'core.document.edit', {
      entity: { module: 'm0', type: DOCUMENT_ENTITY_TYPE, id: doc.id as UUID },
      attributes: documentAttributes(doc),
    });
  }

  /** `DocumentService.getVersion` : vue d'une version (lecture contrôlée comme le document). */
  async getVersion(ctx: RequestContext, versionId: UUID): Promise<VersionView> {
    const { version, document } = await this.requireVersion(versionId);
    await this.assertRead(ctx, document);
    return this.versionView(version);
  }

  /** `DocumentService.updateContent` : brouillon seulement (`LOCKED` sinon), révision optimiste. */
  /**
   * Contenu d'une version (`GET /document-versions/{id}/content`) : brouillon en cours et sa
   * révision, ou contenu figé et instantané des champs fusionnés à partir de `in_review`.
   * Lecture contrôlée comme celle du document (confidentialité, politiques ABAC).
   */
  async getContent(
    ctx: RequestContext,
    versionId: UUID,
  ): Promise<{
    tiptapJson: JsonValue;
    revision: number;
    mergeSnapshot?: Record<
      string,
      { value: string | null; resolvedAt?: string; sourceRef?: EntityRef }
    >;
  }> {
    const { version, document } = await this.requireVersion(versionId);
    await this.assertRead(ctx, document);
    if (version.contentFormat !== 'tiptap_json') {
      throw new BiovigilError('VALIDATION', 'core.documents.errors.binaryContent');
    }
    const frozen = version.status !== 'draft';
    const content = (
      frozen ? (version.frozenContent ?? version.contentRef) : version.contentRef
    ) as JsonValue | null;
    const snapshot = frozen ? (version.mergeSnapshot as Record<string, unknown> | null) : null;
    return {
      tiptapJson: content ?? { type: 'doc', content: [] },
      revision: version.revision,
      ...(snapshot && Object.keys(snapshot).length > 0
        ? {
            mergeSnapshot: snapshot as Record<
              string,
              { value: string | null; resolvedAt?: string; sourceRef?: EntityRef }
            >,
          }
        : {}),
    };
  }

  async updateContent(
    ctx: RequestContext,
    versionId: UUID,
    input: { tiptapJson: JsonValue; revision: number },
  ): Promise<{ revision: number }> {
    const { version, document } = await this.requireVersion(versionId);
    await this.assertEdit(ctx, document);
    if (version.status !== 'draft' || version.lockedAt) {
      throw new BiovigilError('LOCKED', 'core.documents.errors.versionLocked', {
        status: version.status,
      });
    }
    if (version.contentFormat !== 'tiptap_json') {
      throw new BiovigilError('VALIDATION', 'core.documents.errors.binaryContent');
    }
    const parsed = parseTiptapContent(input.tiptapJson);
    // Citations de l'assistant IA : passage existant, de la source indiquée, empreinte concordante.
    await verifyCitationPassages(parsed, prismaCitedPassageLookup(this.prisma));
    const content = parsed as unknown as JsonValue;
    return this.inTx(ctx, async (tctx, tx) => {
      const updated = await tx.documentVersion.updateMany({
        where: { id: versionId, revision: input.revision, status: 'draft', lockedAt: null },
        data: { contentRef: content as Prisma.InputJsonValue, revision: { increment: 1 } },
      });
      if (updated.count === 0) {
        const fresh = await tx.documentVersion.findUnique({ where: { id: versionId } });
        if (fresh && fresh.status !== 'draft') {
          throw new BiovigilError('LOCKED', 'core.documents.errors.versionLocked', {
            status: fresh.status,
          });
        }
        throw new BiovigilError('CONFLICT', 'core.documents.errors.staleRevision', {
          revision: fresh?.revision ?? null,
        });
      }
      const revision = input.revision + 1;
      await this.deps.audit.record(tctx, {
        action: 'update',
        entity: { module: 'm0', type: DOCUMENT_VERSION_ENTITY_TYPE, id: versionId },
        before: {
          revision: input.revision,
          contentSha256: version.contentRef
            ? sha256Hex(canonicalJson(version.contentRef as JsonValue))
            : null,
        },
        after: { revision, contentSha256: sha256Hex(canonicalJson(content)) },
        // Point de sauvegarde du brouillon (M0 §3.1 P2.2) : motif fixé par le système.
        reason: 'draft_checkpoint',
      });
      await this.reindex(tx, document.id);
      return { revision };
    });
  }

  /** `DocumentService.newVersion` : depuis la version en vigueur (signée ou soumise). */
  async newVersion(
    ctx: RequestContext,
    documentId: UUID,
    input: { kind: 'minor' | 'major'; changeReason: string },
  ): Promise<VersionView> {
    const changeReason = input.changeReason?.trim();
    if (!changeReason)
      throw new BiovigilError('REASON_REQUIRED', 'core.documents.errors.changeReason');
    const document = await this.requireDocument(documentId);
    await this.assertEdit(ctx, document);
    return this.inTx(ctx, async (tctx, tx) => {
      // Verrou de ligne : deux nouvelles versions concurrentes sont sérialisées.
      await tx.$queryRawUnsafe(
        'SELECT id FROM documents WHERE id = $1::uuid FOR UPDATE',
        documentId,
      );
      const doc = await this.requireDocument(documentId, tx);
      const current = doc.currentVersionId
        ? await tx.documentVersion.findUnique({
            where: { id: doc.currentVersionId },
            include: versionInclude,
          })
        : null;
      if (!current || ['draft', 'in_review', 'approved'].includes(current.status)) {
        throw new BiovigilError('INVALID_STATE', 'core.documents.errors.versionInProgress', {
          status: current?.status ?? null,
        });
      }
      const source = doc.effectiveVersionId
        ? await tx.documentVersion.findUnique({
            where: { id: doc.effectiveVersionId },
            include: versionInclude,
          })
        : null;
      if (!source || !['signed', 'submitted'].includes(source.status)) {
        throw new BiovigilError('INVALID_STATE', 'core.documents.errors.noEffectiveVersion');
      }
      const major = input.kind === 'major' ? current.major + 1 : current.major;
      const minor = input.kind === 'major' ? 0 : current.minor + 1;
      const content = (source.frozenContent ?? source.contentRef ?? null) as JsonValue | null;
      const version = await tx.documentVersion.create({
        data: {
          documentId,
          version: `${major}.${minor}`,
          major,
          minor,
          status: 'draft',
          contentFormat: source.contentFormat,
          ...(content !== null ? { contentRef: content as Prisma.InputJsonValue } : {}),
          sourceFileId: source.sourceFileId,
          changeReason,
          createdBy: ctx.actor.id,
        },
      });
      const plan: PlannedStep[] = source.signatureSteps.map((s) => ({
        order: s.order,
        meaning: s.meaning,
        // L'étape « authored » revient à l'auteur de la nouvelle version.
        ...(s.meaning === 'authored' && !s.assigneeRole
          ? { assigneeUserId: ctx.actor.id }
          : s.assigneeUserId
            ? { assigneeUserId: s.assigneeUserId as UUID }
            : {}),
        ...(s.assigneeRole ? { assigneeRole: s.assigneeRole } : {}),
      }));
      await this.createSteps(tx, version.id, plan);
      await tx.document.update({
        where: { id: documentId },
        data: { currentVersionId: version.id },
      });
      await this.auditVersionCreated(
        tctx,
        version,
        content,
        plan,
        { sourceVersionId: source.id, kind: input.kind },
        changeReason,
      );
      await this.deps.events.publish(tctx, coreDocumentVersionCreated, {
        documentId,
        versionId: version.id as UUID,
        version: version.version,
      });
      await this.reindex(tx, documentId);
      const row = await tx.documentVersion.findUniqueOrThrow({
        where: { id: version.id },
        include: versionInclude,
      });
      return this.versionView(row);
    });
  }

  // ───────────────────────────── Rattachements ─────────────────────────────

  /**
   * `DocumentService.link` (idempotent). Un rattachement retiré (suppression logique) est
   * réactivé ; le retrait et le nouveau rattachement restent dans la piste d'audit.
   */
  async link(
    ctx: RequestContext,
    documentId: UUID,
    entity: EntityRef,
    role = 'subject',
  ): Promise<void> {
    const r = linkRole(role);
    const e = this.validateEntity(entity);
    const document = await this.requireDocument(documentId);
    await this.assertEdit(ctx, document);
    await this.inTx(ctx, async (tctx, tx) => {
      const key = {
        documentId,
        entityModule: e.module,
        entityType: e.type,
        entityId: e.id,
        linkRole: r,
      };
      const existing = await tx.documentLink.findUnique({
        where: { documentId_entityModule_entityType_entityId_linkRole: key },
      });
      if (existing && existing.deletedAt === null) return;
      if (existing) {
        await tx.documentLink.update({
          where: { documentId_entityModule_entityType_entityId_linkRole: key },
          data: {
            deletedAt: null,
            deletedBy: null,
            deleteReason: null,
            createdBy: ctx.actor.id,
            createdAt: this.now(),
          },
        });
      } else {
        await tx.documentLink.create({ data: { ...key, createdBy: ctx.actor.id } });
      }
      await this.deps.audit.record(tctx, {
        action: 'link',
        entity: { module: 'm0', type: DOCUMENT_ENTITY_TYPE, id: documentId },
        after: { entity: { module: e.module, type: e.type, id: e.id }, role: r },
      });
      await this.deps.events.publish(tctx, coreDocumentLinked, { documentId, entity: e, role: r });
      await this.reindex(tx, documentId);
    });
  }

  /** `DocumentService.unlink` (motif obligatoire) : suppression logique auditée. */
  async unlink(
    ctx: RequestContext,
    documentId: UUID,
    entity: EntityRef,
    reason: string,
  ): Promise<void> {
    if (!reason?.trim())
      throw new BiovigilError('REASON_REQUIRED', 'core.documents.errors.unlinkReason');
    const e = this.validateEntity(entity);
    const document = await this.requireDocument(documentId);
    await this.assertEdit(ctx, document);
    await this.inTx(ctx, async (tctx, tx) => {
      const where = {
        documentId,
        entityModule: e.module,
        entityType: e.type,
        entityId: e.id,
        deletedAt: null,
      };
      const rows = await tx.documentLink.findMany({ where });
      if (rows.length === 0) {
        throw new BiovigilError('NOT_FOUND', 'core.documents.errors.linkNotFound');
      }
      // Suppression logique (`deleted_at`, `deleted_by`, `delete_reason` ; contrats 0.3.0).
      await tx.documentLink.updateMany({
        where,
        data: { deletedAt: this.now(), deletedBy: ctx.actor.id, deleteReason: reason.trim() },
      });
      await this.deps.audit.record(tctx, {
        action: 'unlink',
        entity: { module: 'm0', type: DOCUMENT_ENTITY_TYPE, id: documentId },
        before: {
          entity: { module: e.module, type: e.type, id: e.id },
          roles: rows.map((x) => x.linkRole),
        },
        after: null,
        reason: reason.trim(),
      });
      await this.reindex(tx, documentId);
    });
  }

  // ───────────────────────────── Statut et index ─────────────────────────────

  /** Change le statut d'une version : audit `status_change` et `core.document_version.status_changed`. */
  async recordStatusChange(
    tctx: TxRequestContext,
    input: {
      document: Pick<DocumentRow, 'id' | 'type' | 'module'>;
      versionId: string;
      from: DocumentVersionStatus;
      to: DocumentVersionStatus;
      hashSha256?: string | null;
      reason?: string;
      metadata?: Record<string, JsonValue>;
      approvedBy?: UUID;
    },
  ): Promise<void> {
    await this.deps.audit.record(tctx, {
      action: 'status_change',
      entity: { module: 'm0', type: DOCUMENT_VERSION_ENTITY_TYPE, id: input.versionId as UUID },
      before: { status: input.from },
      after: { status: input.to, ...(input.hashSha256 ? { hashSha256: input.hashSha256 } : {}) },
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.approvedBy ? { approvedBy: input.approvedBy } : {}),
      ...(input.metadata ? { metadata: input.metadata } : {}),
    });
    await this.deps.events.publish(tctx, coreDocumentVersionStatusChanged, {
      documentId: input.document.id as UUID,
      versionId: input.versionId as UUID,
      documentType: input.document.type,
      module: input.document.module,
      from: input.from,
      to: input.to,
      ...(input.hashSha256 ? { hashSha256: input.hashSha256 } : {}),
    });
  }

  /**
   * Met à jour l'entrée de recherche du document (`search_entries`, M0 §5.2) : titre et numéro,
   * texte de la version courante (aucun texte pour `restricted_pii`), produits et DIN rattachés,
   * type, statut, confidentialité, permission exigée.
   */
  async reindex(tx: Tx, documentId: string): Promise<void> {
    const doc = await tx.document.findUniqueOrThrow({
      where: { id: documentId },
      include: { links: { where: { deletedAt: null } } },
    });
    const current = doc.currentVersionId
      ? await tx.documentVersion.findUnique({ where: { id: doc.currentVersionId } })
      : null;
    const content = (current?.frozenContent ?? current?.contentRef ?? undefined) as
      | Parameters<typeof plainText>[0]
      | undefined;
    const body =
      doc.confidentiality === 'restricted_pii' || current?.contentFormat !== 'tiptap_json'
        ? ''
        : plainText(content, (current?.mergeSnapshot ?? undefined) as MergeSnapshot | undefined);
    const productIds = doc.links
      .filter((l) => l.entityModule === 'm0' && l.entityType === 'product')
      .map((l) => l.entityId);
    const presentationIds = doc.links
      .filter((l) => l.entityModule === 'm0' && l.entityType === 'presentation')
      .map((l) => l.entityId);
    const presentations = presentationIds.length
      ? await tx.productPresentation.findMany({
          where: { id: { in: presentationIds } },
          select: { din: true, productId: true },
        })
      : [];
    const dins = [...new Set(presentations.map((p) => p.din).filter((d): d is string => !!d))];
    const allProducts = [...new Set([...productIds, ...presentations.map((p) => p.productId)])];
    const data = {
      title: `${doc.number} ${doc.title}`,
      body,
      language: doc.language,
      productIds: allProducts,
      dins,
      docType: doc.type,
      status: current?.status ?? null,
      confidentiality: doc.confidentiality,
      requiredPermission: DOCUMENT_READ_PERMISSION,
      occurredAt: doc.createdAt,
      urlPath: `/documents/${doc.id}`,
      deletedAt: doc.deletedAt,
    };
    await tx.searchEntry.upsert({
      where: {
        sourceModule_sourceType_sourceId: {
          sourceModule: 'm0',
          sourceType: DOCUMENT_ENTITY_TYPE,
          sourceId: doc.id,
        },
      },
      create: { sourceModule: 'm0', sourceType: DOCUMENT_ENTITY_TYPE, sourceId: doc.id, ...data },
      update: data,
    });
  }

  /**
   * Recherche plein texte des documents (index `search_entries`, configurations `biovigil_fr` et
   * `biovigil_en`), résultats filtrés par l'ACL de lecture.
   */
  async search(
    ctx: RequestContext,
    input: { q: string; language?: 'fr' | 'en'; limit?: number },
  ): Promise<DocumentSearchHit[]> {
    const q = input.q.trim();
    if (!q) return [];
    const config = input.language === 'en' ? 'biovigil_en' : 'biovigil_fr';
    const column = input.language === 'en' ? 'tsv_en' : 'tsv_fr';
    const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
    const rows = await this.prisma.$queryRawUnsafe<{ source_id: string; rank: number }[]>(
      `SELECT source_id::text AS source_id, ts_rank(${column}, q)::float8 AS rank
         FROM search_entries, websearch_to_tsquery('${config}'::regconfig, $1) AS q
        WHERE source_module = 'm0' AND source_type = $2 AND deleted_at IS NULL AND ${column} @@ q
        ORDER BY rank DESC, source_id DESC
        LIMIT $3`,
      q,
      DOCUMENT_ENTITY_TYPE,
      limit * 2,
    );
    const hits: DocumentSearchHit[] = [];
    for (const r of rows) {
      const doc = await this.findDocument(r.source_id);
      if (!doc) continue;
      const ok = await this.deps.authz.can(ctx, DOCUMENT_READ_PERMISSION, {
        entity: { module: 'm0', type: DOCUMENT_ENTITY_TYPE, id: doc.id as UUID },
        attributes: documentAttributes(doc, { view: 'metadata' }),
      });
      if (ok)
        hits.push({
          documentId: doc.id as UUID,
          number: doc.number,
          title: doc.title,
          rank: r.rank,
        });
      if (hits.length >= limit) break;
    }
    return hits;
  }

  /** Signatures d'une version, lues dans la transaction (contrôles du cycle de vie). */
  async signaturesInTx(tx: Tx, versionId: string) {
    const rows = await tx.signature.findMany({
      where: { documentVersionId: versionId },
      orderBy: [{ signedAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(signatureView);
  }
}

/** Formats de rendition d'un fichier téléversé (énumération `RenditionFormat`). */
export type UploadedRenditionFormat = 'xml' | 'pdf' | 'docx' | 'zip';
/** Générateur inscrit pour la rendition « original » d'un téléversement (inventaire). */
export const UPLOAD_RENDITION_GENERATOR = 'upload-original@1';

/** Format de la rendition « original » d'après le type MIME (`undefined` : aucun rendu). */
export function renditionFormatOfMime(mime: string): UploadedRenditionFormat | undefined {
  const m = mime.toLowerCase().split(';')[0]?.trim() ?? '';
  if (m === 'application/xml' || m === 'text/xml' || m.endsWith('+xml')) return 'xml';
  if (m === 'application/pdf') return 'pdf';
  if (m === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    return 'docx';
  if (m === 'application/zip') return 'zip';
  return undefined;
}
