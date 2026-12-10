/**
 * Simulacre de `ObjectStore` (M0 §7.1.12) : stockage objet en mémoire avec empreinte SHA-256,
 * **verrou WORM simulé** (écrasement et suppression refusés avant `retainUntil`), portée de
 * chiffrement (un objet dont la clé a été détruite n'est plus lisible) et URL signée de durée
 * ≤ 300 s, dont l'émission est auditée (`export`).
 *
 * @packageDocumentation
 */
import { createHmac } from 'node:crypto';
import {
  BiovigilError,
  SIGNED_URL_MAX_TTL_SECONDS,
  isoInstantSchema,
  type AttachFileInput,
  type AttachedFile,
  type AuditService,
  type EntityRef,
  type IsoInstant,
  type ObjectStore,
  type PutObjectInput,
  type RequestContext,
  type StoredFile,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import type { FakeClock } from '../core/clock.js';
import { uuidv7 } from '../core/ids.js';
import { sha256Hex } from '../core/jcs.js';
import type { InMemoryTransactions } from '../core/transactions.js';
import type { FakePiiCrypto } from '../pii/fake-pii-crypto.js';

const URL_KEY = 'biovigil-testing-signed-url-key-not-a-secret';

/** Objet stocké. */
export interface StoredObject {
  fileId: UUID;
  bytes: Uint8Array;
  mime: string;
  filename: string;
  sha256: string;
  createdAt: IsoInstant;
  retainUntil?: IsoInstant;
  encryptionScope?: EntityRef;
  /** Versions remplacées (historique, jamais effacé). */
  previousVersions: { sha256: string; replacedAt: IsoInstant }[];
}

/** Pièce jointe (`attachments`) du simulacre. */
export interface StoredAttachment {
  attachmentId: UUID;
  owner: EntityRef;
  fileId: UUID;
  mime: string;
  sha256: string;
  piiFlag: boolean;
  createdBy: UUID;
}

/** Dépendances du simulacre de stockage. */
export interface InMemoryObjectStoreDeps {
  clock: FakeClock;
  transactions: InMemoryTransactions;
  audit: () => AuditService;
  pii: FakePiiCrypto;
}

async function readAll(input: Uint8Array | ReadableStream): Promise<Uint8Array> {
  if (input instanceof Uint8Array) return new Uint8Array(input);
  const reader = (input as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function streamOf(bytes: Uint8Array): ReadableStream {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(bytes));
      controller.close();
    },
  });
}

/** Simulacre du stockage objet. */
export class InMemoryObjectStore implements ObjectStore {
  private readonly objects = new Map<UUID, StoredObject>();
  private readonly attachmentRows = new Map<UUID, StoredAttachment>();

  constructor(private readonly deps: InMemoryObjectStoreDeps) {}

  async put(_ctx: RequestContext, input: PutObjectInput): Promise<StoredFile> {
    if (!input.mime || !input.filename) {
      throw new BiovigilError('VALIDATION', 'errors.storage.missing_metadata');
    }
    if (input.worm) {
      isoInstantSchema.parse(input.worm.retainUntil);
      if (input.worm.retainUntil <= this.deps.clock.nowIso()) {
        throw new BiovigilError('VALIDATION', 'errors.storage.retain_until_past');
      }
    }
    if (input.encryptionScope && this.deps.pii.isShredded(input.encryptionScope)) {
      throw new BiovigilError('INVALID_STATE', 'errors.pii.key_shredded');
    }
    const bytes = await readAll(input.bytes);
    const fileId = uuidv7(this.deps.clock.now());
    const sha256 = sha256Hex(bytes);
    this.objects.set(fileId, {
      fileId,
      bytes,
      mime: input.mime,
      filename: input.filename,
      sha256,
      createdAt: this.deps.clock.nowIso(),
      ...(input.worm ? { retainUntil: input.worm.retainUntil } : {}),
      ...(input.encryptionScope ? { encryptionScope: input.encryptionScope } : {}),
      previousVersions: [],
    });
    return { fileId, sha256 };
  }

  private readable(fileId: UUID): StoredObject {
    const obj = this.objects.get(fileId);
    if (!obj) throw new BiovigilError('NOT_FOUND', 'errors.storage.not_found', { fileId });
    if (obj.encryptionScope && this.deps.pii.isShredded(obj.encryptionScope)) {
      throw new BiovigilError('INVALID_STATE', 'errors.pii.key_shredded', { fileId });
    }
    return obj;
  }

  async get(
    _ctx: RequestContext,
    fileId: UUID,
  ): Promise<{ stream: ReadableStream; mime: string; sha256: string }> {
    const obj = this.readable(fileId);
    // Contrôle d'intégrité à la lecture.
    if (sha256Hex(obj.bytes) !== obj.sha256) {
      throw new BiovigilError('HASH_MISMATCH', 'errors.storage.hash_mismatch', { fileId });
    }
    return { stream: streamOf(obj.bytes), mime: obj.mime, sha256: obj.sha256 };
  }

  private sign(fileId: UUID, expires: string): string {
    return createHmac('sha256', URL_KEY).update(`${fileId}|${expires}`).digest('hex').slice(0, 32);
  }

  async signedDownloadUrl(
    ctx: RequestContext,
    fileId: UUID,
    ttlSeconds = SIGNED_URL_MAX_TTL_SECONDS,
  ): Promise<string> {
    if (
      !Number.isInteger(ttlSeconds) ||
      ttlSeconds < 1 ||
      ttlSeconds > SIGNED_URL_MAX_TTL_SECONDS
    ) {
      throw new BiovigilError('VALIDATION', 'errors.storage.ttl', {
        max: SIGNED_URL_MAX_TTL_SECONDS,
      });
    }
    this.readable(fileId);
    const expires = new Date(this.deps.clock.now().getTime() + ttlSeconds * 1000).toISOString();
    await this.deps.transactions.run(ctx, (tctx) =>
      this.deps.audit().record(tctx, {
        action: 'export',
        entity: { module: 'm0', type: 'stored_file', id: fileId },
        metadata: { channel: 'signed_url', ttlSeconds },
      }),
    );
    return `memory://objects/${fileId}?expires=${encodeURIComponent(expires)}&sig=${this.sign(fileId, expires)}`;
  }

  async attach(ctx: TxRequestContext, input: AttachFileInput): Promise<AttachedFile> {
    const obj = this.objects.get(input.fileId);
    if (!obj) {
      throw new BiovigilError('NOT_FOUND', 'errors.storage.not_found', { fileId: input.fileId });
    }
    const attachmentId = uuidv7(this.deps.clock.now());
    const row: StoredAttachment = {
      attachmentId,
      owner: input.owner,
      fileId: obj.fileId,
      mime: obj.mime,
      sha256: obj.sha256,
      piiFlag: input.piiFlag ?? false,
      createdBy: ctx.actor.id,
    };
    this.attachmentRows.set(attachmentId, row);
    this.deps.transactions.onRollback(ctx.tx, () => this.attachmentRows.delete(attachmentId));
    await this.deps.audit().record(ctx, {
      action: 'create',
      entity: { module: 'm0', type: 'attachment', id: attachmentId },
      after: { fileId: obj.fileId, mime: obj.mime, sha256: obj.sha256 },
      metadata: {
        owner: { module: input.owner.module, type: input.owner.type, id: input.owner.id },
        piiFlag: row.piiFlag,
      },
    });
    return { attachmentId, fileId: obj.fileId, mime: obj.mime, sha256: obj.sha256 };
  }

  // ───────── Outils réservés aux tests (hors contrat) ─────────

  /** Pièce jointe créée par {@link InMemoryObjectStore.attach}. */
  attachment(attachmentId: UUID): StoredAttachment | undefined {
    return this.attachmentRows.get(attachmentId);
  }

  /** Résout une URL signée : refuse une signature invalide ou une URL expirée. */
  resolveSignedUrl(url: string): { fileId: UUID; bytes: Uint8Array } {
    const m = /^memory:\/\/objects\/([0-9a-f-]{36})\?expires=([^&]+)&sig=([0-9a-f]+)$/.exec(url);
    if (!m) throw new BiovigilError('VALIDATION', 'errors.storage.bad_url');
    const fileId = m[1] as UUID;
    const expires = decodeURIComponent(m[2] ?? '');
    if (this.sign(fileId, expires) !== m[3])
      throw new BiovigilError('FORBIDDEN', 'errors.storage.bad_signature');
    if (this.deps.clock.nowIso() > expires)
      throw new BiovigilError('FORBIDDEN', 'errors.storage.url_expired');
    return { fileId, bytes: new Uint8Array(this.readable(fileId).bytes) };
  }

  /** Remplace le contenu d'un objet : refusé (`RETENTION_HOLD`) avant `retainUntil` (WORM). */
  async overwrite(_ctx: RequestContext, fileId: UUID, bytes: Uint8Array): Promise<StoredFile> {
    const obj = this.readable(fileId);
    this.assertNotRetained(obj);
    const sha256 = sha256Hex(bytes);
    obj.previousVersions.push({ sha256: obj.sha256, replacedAt: this.deps.clock.nowIso() });
    obj.bytes = new Uint8Array(bytes);
    obj.sha256 = sha256;
    return { fileId, sha256 };
  }

  /** Supprime un objet : refusé (`RETENTION_HOLD`) avant `retainUntil` (WORM). */
  async remove(_ctx: RequestContext, fileId: UUID): Promise<void> {
    const obj = this.readable(fileId);
    this.assertNotRetained(obj);
    this.objects.delete(fileId);
  }

  private assertNotRetained(obj: StoredObject): void {
    if (obj.retainUntil && this.deps.clock.nowIso() < obj.retainUntil) {
      throw new BiovigilError('RETENTION_HOLD', 'errors.storage.worm_locked', {
        fileId: obj.fileId,
        retainUntil: obj.retainUntil,
      });
    }
  }

  /** Métadonnées d'un objet. */
  head(fileId: UUID): Omit<StoredObject, 'bytes'> | undefined {
    const obj = this.objects.get(fileId);
    if (!obj) return undefined;
    const { bytes: _bytes, ...rest } = obj;
    return rest;
  }

  /** Corrompt les octets d'un objet sans mettre à jour l'empreinte (test d'intégrité). */
  corruptForTest(fileId: UUID): void {
    const obj = this.objects.get(fileId);
    if (!obj) throw new Error('objet inconnu');
    obj.bytes = new Uint8Array([...obj.bytes, 0]);
  }
}
