/**
 * Implémentation de `ObjectStore` (M0 §7.1.12) : octets dans le stockage objet (adaptateur
 * {@link ObjectBackend}), référence unique en base (`file_objects`, M0 §5.2 A8).
 *
 * - **Intégrité** : SHA-256 calculé à l'écriture, transmis au stockage (qui le contrôle) et
 *   enregistré dans `file_objects.sha256` ; recalculé à **chaque lecture** (`HASH_MISMATCH` si
 *   le contenu diffère) — REQ-M0-040.
 * - **WORM** : `worm.retainUntil` pose un verrou d'objet en mode conformité ; la date est
 *   recopiée dans `file_objects.worm_retain_until`. Une clé de fichier ne reçoit qu'une seule
 *   version (écriture conditionnelle) — REQ-M0-022.
 * - **Chiffrement** : `encryptionScope` chiffre l'objet par la clé de données de l'entité
 *   (effacement cryptographique) ; refusé tant qu'aucun {@link ObjectEncryption} n'est fourni.
 * - **URL signées** : durée ≤ 300 s, émission auditée (`export`) ; refusées pour un objet
 *   chiffré (les octets stockés sont illisibles sans la clé : téléchargement par l'API).
 * - **Destruction contrôlée** ({@link PrismaObjectStore.purge}) : refusée avant `retainUntil`
 *   (`RETENTION_HOLD`) ; la ligne `file_objects` reste (fiche résiduelle, `purged_at`).
 *
 * Aucun nom de fichier n'est persisté (`file_objects` n'a pas de colonne `filename` et un nom
 * peut contenir une PII) : la clé d'objet est `<préfixe>/<aaaa>/<mm>/<fileId>`.
 *
 * @packageDocumentation
 */
import { randomBytes } from 'node:crypto';
import type { PrismaClient, Prisma } from '@prisma/client';
import {
  BiovigilError,
  SIGNED_URL_MAX_TTL_SECONDS,
  isoInstantSchema,
  m0Api,
  type AttachFileInput,
  type AttachedFile,
  type AuditService,
  type IsoInstant,
  type ObjectStore,
  type PutObjectInput,
  type RequestContext,
  type StoredFile,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { readAllBounded, sha256Hex, streamOf } from './bytes.js';
import type { BackendObjectRef, ObjectBackend } from './backend.js';
import type { ObjectEncryption } from './encryption.js';

/** Type d'entité d'audit d'un fichier stocké (module `m0`). */
export const STORED_FILE_ENTITY_TYPE = 'stored_file';
/** Type d'entité d'audit d'une pièce jointe (module `m0`). */
export const ATTACHMENT_ENTITY_TYPE = 'attachment';

/** Format MIME accepté (`type/sous-type`, paramètres permis). */
const MIME_PATTERN =
  /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}(?:;.*)?$/i;

/** Options de {@link PrismaObjectStore}. */
export interface PrismaObjectStoreOptions {
  prisma: PrismaClient;
  backend: ObjectBackend;
  audit: AuditService;
  /** Chiffrement par clé de données ; sans lui, `encryptionScope` est refusé. */
  encryption?: ObjectEncryption;
  /** Taille maximale d'un objet, en octets (défaut : `MAX_UPLOAD_BYTES`, 200 Mo). */
  maxBytes?: number;
  /** Préfixe des clés d'objet (défaut `files`). */
  keyPrefix?: string;
  /** Horloge (tests) ; défaut : horloge système. */
  now?: () => Date;
}

/** Résultat de {@link PrismaObjectStore.signedDownload}. */
export interface SignedDownload {
  url: string;
  expiresAt: IsoInstant;
}

/** Ligne `file_objects` lue par le service. */
export type FileObjectRow = Prisma.FileObjectGetPayload<{
  select: {
    id: true;
    bucket: true;
    objectKey: true;
    objectVersionId: true;
    sizeBytes: true;
    mime: true;
    sha256: true;
    wormRetainUntil: true;
    encryptionKeyId: true;
    uploadedBy: true;
    createdAt: true;
    purgedAt: true;
  };
}>;

/** UUID v7 (48 bits d'horodatage en millisecondes, puis aléa). */
export function uuidv7(at: Date = new Date()): UUID {
  const bytes = randomBytes(16);
  let ms = BigInt(at.getTime());
  for (let i = 5; i >= 0; i--) {
    bytes[i] = Number(ms & 0xffn);
    ms >>= 8n;
  }
  bytes.writeUInt8((bytes.readUInt8(6) & 0x0f) | 0x70, 6);
  bytes.writeUInt8((bytes.readUInt8(8) & 0x3f) | 0x80, 8);
  const h = bytes.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as UUID;
}

/** Client Prisma d'une transaction (le `TxClient` des contrats est opaque). */
export function prismaTx(tx: TxClient): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}

/** Stockage objet adossé à `file_objects`. */
export class PrismaObjectStore implements ObjectStore {
  private readonly prisma: PrismaClient;
  private readonly backend: ObjectBackend;
  private readonly audit: AuditService;
  private readonly encryption: ObjectEncryption | undefined;
  private readonly maxBytes: number;
  private readonly keyPrefix: string;
  private readonly now: () => Date;

  constructor(opts: PrismaObjectStoreOptions) {
    this.prisma = opts.prisma;
    this.backend = opts.backend;
    this.audit = opts.audit;
    this.encryption = opts.encryption;
    this.maxBytes = opts.maxBytes ?? m0Api.MAX_UPLOAD_BYTES;
    this.keyPrefix = (opts.keyPrefix ?? 'files').replace(/\/+$/, '');
    this.now = opts.now ?? (() => new Date());
  }

  /** Vérifie la configuration WORM du compartiment (à appeler au démarrage). */
  async init(): Promise<void> {
    await this.backend.assertWormReady();
  }

  private db(ctx: RequestContext): Prisma.TransactionClient | PrismaClient {
    return ctx.tx ? prismaTx(ctx.tx) : this.prisma;
  }

  async put(ctx: RequestContext, input: PutObjectInput): Promise<StoredFile> {
    if (!MIME_PATTERN.test(input.mime)) {
      throw new BiovigilError('VALIDATION', 'errors.storage.bad_mime');
    }
    if (
      typeof input.filename !== 'string' ||
      input.filename.length < 1 ||
      input.filename.length > 255
    ) {
      throw new BiovigilError('VALIDATION', 'errors.storage.bad_filename');
    }
    let retainUntil: Date | undefined;
    if (input.worm) {
      const parsed = isoInstantSchema.safeParse(input.worm.retainUntil);
      if (!parsed.success) throw new BiovigilError('VALIDATION', 'errors.storage.retain_until');
      retainUntil = new Date(parsed.data);
      if (retainUntil <= this.now()) {
        throw new BiovigilError('VALIDATION', 'errors.storage.retain_until_past');
      }
    }
    if (input.encryptionScope && !this.encryption) {
      throw new BiovigilError('INVALID_STATE', 'errors.storage.encryption_unavailable');
    }

    const plaintext = await readAllBounded(input.bytes, this.maxBytes);
    const sha256 = sha256Hex(plaintext);
    let stored = plaintext;
    let encryptionKeyId: UUID | null = null;
    if (input.encryptionScope && this.encryption) {
      const enc = await this.encryption.encrypt(input.encryptionScope, plaintext);
      stored = enc.ciphertext;
      encryptionKeyId = enc.encryptionKeyId;
    }

    const at = this.now();
    const fileId = uuidv7(at);
    const yyyy = String(at.getUTCFullYear());
    const mm = String(at.getUTCMonth() + 1).padStart(2, '0');
    const key = `${this.keyPrefix}/${yyyy}/${mm}/${fileId}`;
    const ref = await this.backend.putObject({
      key,
      bytes: stored,
      contentType: encryptionKeyId ? 'application/octet-stream' : input.mime,
      sha256: sha256Hex(stored),
      mustNotExist: true,
      ...(retainUntil ? { retainUntil: retainUntil.toISOString() } : {}),
    });

    await this.db(ctx).fileObject.create({
      data: {
        id: fileId,
        bucket: this.backend.bucket,
        objectKey: ref.key,
        objectVersionId: ref.versionId,
        sizeBytes: BigInt(plaintext.byteLength),
        mime: input.mime,
        sha256,
        wormRetainUntil: retainUntil ?? null,
        encryptionKeyId,
        uploadedBy: ctx.actor.id,
      },
    });
    return { fileId, sha256 };
  }

  /**
   * Pièce jointe (`attachments`, M0 A8) d'un fichier téléversé pour un enregistrement : ligne
   * créée dans la transaction de l'appelant (type MIME et empreinte recopiés de `file_objects`),
   * auditée (`create`, entité `m0/attachment`, propriétaire en métadonnées). Fichier inconnu ou
   * détruit : `NOT_FOUND`. Jamais de suppression physique (suppression logique `deleted_at`).
   */
  async attach(ctx: TxRequestContext, input: AttachFileInput): Promise<AttachedFile> {
    if (!ctx.tx) throw new BiovigilError('INVALID_STATE', 'errors.storage.transaction_required');
    const db = prismaTx(ctx.tx);
    const file = await this.find(input.fileId, ctx);
    if (!file || file.purgedAt) {
      throw new BiovigilError('NOT_FOUND', 'errors.storage.not_found', { fileId: input.fileId });
    }
    const attachmentId = uuidv7(this.now());
    await db.attachment.create({
      data: {
        id: attachmentId,
        ownerModule: input.owner.module,
        ownerType: input.owner.type,
        ownerId: input.owner.id,
        fileId: file.id,
        mime: file.mime,
        hash: file.sha256,
        piiFlag: input.piiFlag ?? false,
        createdBy: ctx.actor.id,
      },
    });
    await this.audit.record(ctx, {
      action: 'create',
      entity: { module: 'm0', type: ATTACHMENT_ENTITY_TYPE, id: attachmentId },
      after: { fileId: file.id, mime: file.mime, sha256: file.sha256 },
      metadata: {
        owner: { module: input.owner.module, type: input.owner.type, id: input.owner.id },
        piiFlag: input.piiFlag ?? false,
      },
    });
    return { attachmentId, fileId: file.id as UUID, mime: file.mime, sha256: file.sha256 };
  }

  /** Ligne `file_objects` (sans contrôle d'accès : réservé aux services M0). */
  async find(fileId: UUID, ctx?: RequestContext): Promise<FileObjectRow | null> {
    if (!isUuid(fileId)) return null;
    return (ctx ? this.db(ctx) : this.prisma).fileObject.findUnique({ where: { id: fileId } });
  }

  /** Ligne `file_objects` d'une version d'objet (téléchargement par URL signée locale). */
  async findByRef(ref: BackendObjectRef): Promise<FileObjectRow | null> {
    return this.prisma.fileObject.findFirst({
      where: {
        bucket: this.backend.bucket,
        objectKey: ref.key,
        objectVersionId: ref.versionId,
        purgedAt: null,
      },
    });
  }

  /** Adaptateur sous-jacent. */
  get objectBackend(): ObjectBackend {
    return this.backend;
  }

  private async readable(
    ctx: RequestContext,
    fileId: UUID,
  ): Promise<{ row: FileObjectRow; ref: BackendObjectRef }> {
    const row = await this.find(fileId, ctx);
    if (!row || row.purgedAt) {
      throw new BiovigilError('NOT_FOUND', 'errors.storage.not_found', { fileId });
    }
    if (row.bucket !== this.backend.bucket || !row.objectVersionId) {
      throw new BiovigilError('INVALID_STATE', 'errors.storage.foreign_bucket', { fileId });
    }
    return { row, ref: { key: row.objectKey, versionId: row.objectVersionId } };
  }

  async get(
    ctx: RequestContext,
    fileId: UUID,
  ): Promise<{ stream: ReadableStream; mime: string; sha256: string }> {
    const { row, ref } = await this.readable(ctx, fileId);
    let bytes = await this.backend.getObject(ref);
    if (row.encryptionKeyId) {
      if (!this.encryption) {
        throw new BiovigilError('INVALID_STATE', 'errors.storage.encryption_unavailable', {
          fileId,
        });
      }
      bytes = await this.encryption.decrypt(row.encryptionKeyId as UUID, bytes);
    }
    // Contrôle d'intégrité à la lecture (REQ-M0-040).
    if (sha256Hex(bytes) !== row.sha256) {
      throw new BiovigilError('HASH_MISMATCH', 'errors.storage.hash_mismatch', { fileId });
    }
    return { stream: streamOf(bytes), mime: row.mime, sha256: row.sha256 };
  }

  async signedDownloadUrl(ctx: RequestContext, fileId: UUID, ttlSeconds?: number): Promise<string> {
    return (await this.signedDownload(ctx, fileId, ttlSeconds)).url;
  }

  /** URL signée et son expiration (réponse de `GET /files/{id}/download-url`). */
  async signedDownload(
    ctx: RequestContext,
    fileId: UUID,
    ttlSeconds: number = SIGNED_URL_MAX_TTL_SECONDS,
  ): Promise<SignedDownload> {
    if (
      !Number.isInteger(ttlSeconds) ||
      ttlSeconds < 1 ||
      ttlSeconds > SIGNED_URL_MAX_TTL_SECONDS
    ) {
      throw new BiovigilError('VALIDATION', 'errors.storage.ttl', {
        max: SIGNED_URL_MAX_TTL_SECONDS,
      });
    }
    const { row, ref } = await this.readable(ctx, fileId);
    if (row.encryptionKeyId) {
      throw new BiovigilError('INVALID_STATE', 'errors.storage.encrypted_no_direct_url', {
        fileId,
      });
    }
    const expiresAt = new Date(this.now().getTime() + ttlSeconds * 1000).toISOString();
    await this.inTransaction(ctx, (tctx) =>
      this.audit.record(tctx, {
        action: 'export',
        entity: { module: 'm0', type: STORED_FILE_ENTITY_TYPE, id: fileId },
        metadata: { channel: 'signed_url', ttlSeconds, sha256: row.sha256 },
      }),
    );
    const url = await this.backend.presignGet(ref, ttlSeconds);
    return { url, expiresAt };
  }

  /**
   * Destruction contrôlée d'un objet (exécution d'une destruction approuvée, M0 §3.1) :
   * refusée avant la fin du verrou WORM (`RETENTION_HOLD`) ; la ligne `file_objects` est
   * conservée avec `purged_at` (fiche résiduelle). Audit `dispose` avec motif.
   */
  async purge(ctx: TxRequestContext, fileId: UUID, reason: string): Promise<void> {
    if (!ctx.tx) throw new BiovigilError('INVALID_STATE', 'errors.storage.transaction_required');
    if (!reason || reason.trim().length === 0) {
      throw new BiovigilError('REASON_REQUIRED', 'errors.storage.reason_required');
    }
    const { row, ref } = await this.readable(ctx, fileId);
    if (row.wormRetainUntil && row.wormRetainUntil > this.now()) {
      throw new BiovigilError('RETENTION_HOLD', 'errors.storage.worm_locked', {
        fileId,
        retainUntil: row.wormRetainUntil.toISOString(),
      });
    }
    await this.backend.deleteObject(ref);
    const purgedAt = this.now();
    await prismaTx(ctx.tx).fileObject.update({ where: { id: fileId }, data: { purgedAt } });
    await this.audit.record(ctx, {
      action: 'dispose',
      entity: { module: 'm0', type: STORED_FILE_ENTITY_TYPE, id: fileId },
      reason,
      metadata: { sha256: row.sha256, purgedAt: purgedAt.toISOString() },
    });
  }

  private async inTransaction<T>(
    ctx: RequestContext,
    fn: (ctx: TxRequestContext) => Promise<T>,
  ): Promise<T> {
    if (ctx.tx) return fn({ ...ctx, tx: ctx.tx });
    return this.prisma.$transaction((tx) => fn({ ...ctx, tx: tx as unknown as TxClient }));
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}
