/**
 * Adaptateur compatible S3 (`@aws-sdk/client-s3`) : compartiment versionné, verrou d'objet en
 * **mode conformité** (`COMPLIANCE` : ni l'administrateur ni le compte racine ne peuvent
 * raccourcir le verrou ou supprimer la version avant `retainUntil`), contrôle SHA-256 côté
 * serveur (`x-amz-checksum-sha256`) et URL signées (SigV4) d'une version précise.
 *
 * Le compartiment doit être créé avec le verrou d'objet activé (le versionnement l'est alors
 * d'office) ; {@link S3ObjectBackend.assertWormReady} le vérifie au démarrage. Aucun appel ne
 * passe `BypassGovernanceRetention`.
 *
 * @packageDocumentation
 */
import {
  DeleteObjectCommand,
  GetBucketVersioningCommand,
  GetObjectCommand,
  GetObjectLockConfigurationCommand,
  HeadObjectCommand,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { BiovigilError } from '@biovigil/contracts';
import { sha256Base64, sha256Hex } from './bytes.js';
import type {
  BackendObjectHead,
  BackendObjectRef,
  BackendPutInput,
  ObjectBackend,
} from './backend.js';

/** Options de {@link S3ObjectBackend}. */
export interface S3ObjectBackendOptions {
  client: S3Client;
  bucket: string;
  /** Horloge (tests) ; défaut : horloge système. */
  now?: () => Date;
}

/** Erreur technique du stockage : code S3 seulement (jamais le corps de la réponse). */
export class ObjectStorageError extends Error {
  constructor(
    public readonly operation: string,
    public readonly storageCode: string,
  ) {
    super(`stockage objet : ${operation} a échoué (${storageCode})`);
    this.name = 'ObjectStorageError';
  }
}

const NOT_FOUND_CODES = new Set(['NoSuchKey', 'NoSuchVersion', 'NotFound', 'NoSuchBucket']);
const LOCKED_CODES = new Set(['AccessDenied', 'InvalidRequest', 'ObjectLocked']);

function errorCode(error: unknown): string {
  if (error && typeof error === 'object') {
    const e = error as { name?: unknown; Code?: unknown };
    if (typeof e.Code === 'string') return e.Code;
    if (typeof e.name === 'string') return e.name;
  }
  return 'Unknown';
}

/** Adaptateur S3 avec verrou d'objet en mode conformité. */
export class S3ObjectBackend implements ObjectBackend {
  readonly bucket: string;
  private readonly client: S3Client;
  private readonly now: () => Date;

  constructor(opts: S3ObjectBackendOptions) {
    this.client = opts.client;
    this.bucket = opts.bucket;
    this.now = opts.now ?? (() => new Date());
  }

  private notFound(ref: BackendObjectRef): BiovigilError {
    return new BiovigilError('NOT_FOUND', 'errors.storage.not_found', {
      key: ref.key,
      versionId: ref.versionId,
    });
  }

  async putObject(input: BackendPutInput): Promise<BackendObjectRef> {
    if (sha256Hex(input.bytes) !== input.sha256) {
      throw new BiovigilError('HASH_MISMATCH', 'errors.storage.hash_mismatch', { key: input.key });
    }
    let out;
    try {
      out = await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: input.key,
          Body: input.bytes,
          ContentLength: input.bytes.byteLength,
          ContentType: input.contentType,
          ChecksumSHA256: sha256Base64(input.bytes),
          ...(input.retainUntil
            ? {
                ObjectLockMode: 'COMPLIANCE' as const,
                ObjectLockRetainUntilDate: new Date(input.retainUntil),
              }
            : {}),
          ...(input.mustNotExist ? { IfNoneMatch: '*' } : {}),
          Metadata: { sha256: input.sha256 },
        }),
      );
    } catch (error) {
      const code = errorCode(error);
      if (code === 'PreconditionFailed' || code === 'ConditionalRequestConflict') {
        throw new BiovigilError('CONFLICT', 'errors.storage.key_exists', { key: input.key });
      }
      if (
        code === 'BadDigest' ||
        code === 'InvalidDigest' ||
        code === 'XAmzContentSHA256Mismatch'
      ) {
        throw new BiovigilError('HASH_MISMATCH', 'errors.storage.hash_mismatch', {
          key: input.key,
        });
      }
      throw new ObjectStorageError('putObject', code);
    }
    if (!out.VersionId) {
      // Sans identifiant de version, le compartiment n'est pas versionné : WORM impossible.
      throw new ObjectStorageError('putObject', 'VersioningNotEnabled');
    }
    if (out.ChecksumSHA256 && out.ChecksumSHA256 !== sha256Base64(input.bytes)) {
      throw new BiovigilError('HASH_MISMATCH', 'errors.storage.hash_mismatch', { key: input.key });
    }
    return { key: input.key, versionId: out.VersionId };
  }

  async getObject(ref: BackendObjectRef): Promise<Uint8Array> {
    try {
      const out = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: ref.key, VersionId: ref.versionId }),
      );
      if (!out.Body) throw this.notFound(ref);
      return await out.Body.transformToByteArray();
    } catch (error) {
      if (error instanceof BiovigilError) throw error;
      const code = errorCode(error);
      if (NOT_FOUND_CODES.has(code)) throw this.notFound(ref);
      throw new ObjectStorageError('getObject', code);
    }
  }

  async headObject(ref: BackendObjectRef): Promise<BackendObjectHead> {
    let out;
    try {
      out = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: ref.key, VersionId: ref.versionId }),
      );
    } catch (error) {
      const code = errorCode(error);
      if (NOT_FOUND_CODES.has(code)) throw this.notFound(ref);
      throw new ObjectStorageError('headObject', code);
    }
    return {
      key: ref.key,
      versionId: out.VersionId ?? ref.versionId,
      sizeBytes: Number(out.ContentLength ?? 0),
      contentType: out.ContentType ?? 'application/octet-stream',
      ...(out.ObjectLockRetainUntilDate
        ? { retainUntil: new Date(out.ObjectLockRetainUntilDate).toISOString() }
        : {}),
      ...(out.ObjectLockMode ? { lockMode: out.ObjectLockMode } : {}),
    };
  }

  async deleteObject(ref: BackendObjectRef): Promise<void> {
    // Contrôle préalable (message clair) ; le stockage refuse de toute façon en mode conformité.
    const head = await this.headObject(ref);
    if (head.retainUntil && new Date(head.retainUntil) > this.now()) {
      throw new BiovigilError('RETENTION_HOLD', 'errors.storage.worm_locked', {
        key: ref.key,
        retainUntil: head.retainUntil,
      });
    }
    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: ref.key, VersionId: ref.versionId }),
      );
    } catch (error) {
      const code = errorCode(error);
      if (LOCKED_CODES.has(code)) {
        throw new BiovigilError('RETENTION_HOLD', 'errors.storage.worm_locked', { key: ref.key });
      }
      if (NOT_FOUND_CODES.has(code)) throw this.notFound(ref);
      throw new ObjectStorageError('deleteObject', code);
    }
  }

  async presignGet(ref: BackendObjectRef, ttlSeconds: number): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: ref.key, VersionId: ref.versionId }),
      { expiresIn: ttlSeconds },
    );
  }

  async assertWormReady(): Promise<void> {
    const versioning = await this.client.send(
      new GetBucketVersioningCommand({ Bucket: this.bucket }),
    );
    if (versioning.Status !== 'Enabled') {
      throw new ObjectStorageError('assertWormReady', 'VersioningNotEnabled');
    }
    let lock;
    try {
      lock = await this.client.send(new GetObjectLockConfigurationCommand({ Bucket: this.bucket }));
    } catch (error) {
      throw new ObjectStorageError('assertWormReady', errorCode(error));
    }
    if (lock.ObjectLockConfiguration?.ObjectLockEnabled !== 'Enabled') {
      throw new ObjectStorageError('assertWormReady', 'ObjectLockNotEnabled');
    }
  }
}
