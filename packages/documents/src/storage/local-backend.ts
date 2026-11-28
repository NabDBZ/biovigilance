/**
 * Adaptateur « système de fichiers local » pour le développement et les tests : il **simule**
 * le versionnement et le verrou d'objet en mode conformité.
 *
 * - Chaque version est un fichier `<racine>/<bucket>/<clé>/<versionId>.bin` écrit en exclusif
 *   (`wx`) puis rendu lecture seule (`0o444`), accompagné de ses métadonnées `<versionId>.json`.
 * - Suppression d'une version **refusée** avant `retainUntil` (`RETENTION_HOLD`).
 * - Écrasement refusé : une nouvelle version d'une clé dont la version courante est sous verrou
 *   est refusée (`RETENTION_HOLD`). S3 accepterait une nouvelle version et conserverait la
 *   version verrouillée intacte : la simulation est plus stricte, jamais plus permissive.
 * - Le verrou ne peut pas être raccourci (aucune opération ne le permet).
 * - URL signées : HMAC-SHA-256 (clé de configuration), vérifiées par {@link verifySignedUrl}.
 *
 * Interdit en production (voir `storage/config.ts`) : la protection ne tient qu'aux droits du
 * système de fichiers.
 *
 * @packageDocumentation
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { chmod, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BiovigilError, type IsoInstant } from '@biovigil/contracts';
import { sha256Hex } from './bytes.js';
import type {
  BackendObjectHead,
  BackendObjectRef,
  BackendPutInput,
  ObjectBackend,
} from './backend.js';

/** Options de {@link LocalFsObjectBackend}. */
export interface LocalFsObjectBackendOptions {
  /** Répertoire racine (créé au besoin). */
  root: string;
  bucket: string;
  /** Clé HMAC des URL signées (≥ 32 caractères, fournie par la configuration). */
  signingKey: string;
  /** Base des URL signées, ex. `http://localhost:3001/api/v1/m0/files/local`. */
  publicBaseUrl: string;
  /** Horloge (tests) ; défaut : horloge système. */
  now?: () => Date;
}

interface VersionMeta {
  versionId: string;
  sizeBytes: number;
  contentType: string;
  sha256: string;
  createdAt: IsoInstant;
  retainUntil?: IsoInstant;
  lockMode?: 'COMPLIANCE';
  /** Ordre d'écriture (version courante = la plus grande). */
  seq: number;
}

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,511}$/;
const VERSION_PATTERN = /^[0-9a-f-]{36}$/;

/** Adaptateur local avec WORM simulé. */
export class LocalFsObjectBackend implements ObjectBackend {
  readonly bucket: string;
  private readonly root: string;
  private readonly signingKey: string;
  private readonly publicBaseUrl: string;
  private readonly now: () => Date;

  constructor(opts: LocalFsObjectBackendOptions) {
    if (opts.signingKey.length < 32) {
      throw new Error('stockage local : clé de signature des URL trop courte (32 caractères min.)');
    }
    this.root = path.resolve(opts.root);
    this.bucket = opts.bucket;
    this.signingKey = opts.signingKey;
    this.publicBaseUrl = opts.publicBaseUrl.replace(/\/+$/, '');
    this.now = opts.now ?? (() => new Date());
  }

  private keyDir(key: string): string {
    if (!KEY_PATTERN.test(key) || key.split('/').some((p) => p === '..' || p === '.' || p === '')) {
      throw new BiovigilError('VALIDATION', 'errors.storage.bad_key');
    }
    const dir = path.resolve(this.root, this.bucket, key);
    if (!dir.startsWith(path.resolve(this.root, this.bucket) + path.sep)) {
      throw new BiovigilError('VALIDATION', 'errors.storage.bad_key');
    }
    return dir;
  }

  private versionPaths(ref: BackendObjectRef): { bin: string; meta: string } {
    if (!VERSION_PATTERN.test(ref.versionId)) {
      throw new BiovigilError('NOT_FOUND', 'errors.storage.not_found', { key: ref.key });
    }
    const dir = this.keyDir(ref.key);
    return {
      bin: path.join(dir, `${ref.versionId}.bin`),
      meta: path.join(dir, `${ref.versionId}.json`),
    };
  }

  private async readMeta(ref: BackendObjectRef): Promise<VersionMeta> {
    const { meta } = this.versionPaths(ref);
    try {
      return JSON.parse(await readFile(meta, 'utf8')) as VersionMeta;
    } catch {
      throw new BiovigilError('NOT_FOUND', 'errors.storage.not_found', {
        key: ref.key,
        versionId: ref.versionId,
      });
    }
  }

  private async versions(key: string): Promise<VersionMeta[]> {
    const dir = this.keyDir(key);
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      return [];
    }
    const metas = await Promise.all(
      names
        .filter((n) => n.endsWith('.json'))
        .map((n) => this.readMeta({ key, versionId: n.slice(0, -'.json'.length) })),
    );
    return metas.sort((a, b) => a.seq - b.seq);
  }

  private isLocked(meta: { retainUntil?: IsoInstant }): boolean {
    return meta.retainUntil !== undefined && new Date(meta.retainUntil) > this.now();
  }

  async putObject(input: BackendPutInput): Promise<BackendObjectRef> {
    if (sha256Hex(input.bytes) !== input.sha256) {
      throw new BiovigilError('HASH_MISMATCH', 'errors.storage.hash_mismatch', { key: input.key });
    }
    const dir = this.keyDir(input.key);
    const existing = await this.versions(input.key);
    const current = existing.at(-1);
    if (current && input.mustNotExist) {
      throw new BiovigilError('CONFLICT', 'errors.storage.key_exists', { key: input.key });
    }
    if (current && this.isLocked(current)) {
      throw new BiovigilError('RETENTION_HOLD', 'errors.storage.worm_locked', {
        key: input.key,
        retainUntil: current.retainUntil ?? null,
      });
    }
    await mkdir(dir, { recursive: true });
    const versionId = randomUUID();
    const ref = { key: input.key, versionId };
    const { bin, meta } = this.versionPaths(ref);
    const record: VersionMeta = {
      versionId,
      sizeBytes: input.bytes.byteLength,
      contentType: input.contentType,
      sha256: input.sha256,
      createdAt: this.now().toISOString(),
      ...(input.retainUntil ? { retainUntil: input.retainUntil, lockMode: 'COMPLIANCE' } : {}),
      seq: (current?.seq ?? 0) + 1,
    };
    await writeFile(bin, input.bytes, { flag: 'wx', mode: 0o444 });
    await writeFile(meta, JSON.stringify(record), { flag: 'wx', mode: 0o444 });
    await chmod(bin, 0o444);
    await chmod(meta, 0o444);
    return ref;
  }

  async getObject(ref: BackendObjectRef): Promise<Uint8Array> {
    await this.readMeta(ref);
    const { bin } = this.versionPaths(ref);
    try {
      return new Uint8Array(await readFile(bin));
    } catch {
      throw new BiovigilError('NOT_FOUND', 'errors.storage.not_found', {
        key: ref.key,
        versionId: ref.versionId,
      });
    }
  }

  async headObject(ref: BackendObjectRef): Promise<BackendObjectHead> {
    const meta = await this.readMeta(ref);
    return {
      key: ref.key,
      versionId: meta.versionId,
      sizeBytes: meta.sizeBytes,
      contentType: meta.contentType,
      ...(meta.retainUntil ? { retainUntil: meta.retainUntil } : {}),
      ...(meta.lockMode ? { lockMode: meta.lockMode } : {}),
    };
  }

  async deleteObject(ref: BackendObjectRef): Promise<void> {
    const meta = await this.readMeta(ref);
    if (this.isLocked(meta)) {
      throw new BiovigilError('RETENTION_HOLD', 'errors.storage.worm_locked', {
        key: ref.key,
        retainUntil: meta.retainUntil ?? null,
      });
    }
    const { bin, meta: metaPath } = this.versionPaths(ref);
    await rm(bin, { force: true });
    await rm(metaPath, { force: true });
  }

  private sign(ref: BackendObjectRef, expires: string): string {
    return createHmac('sha256', this.signingKey)
      .update(`${this.bucket}\n${ref.key}\n${ref.versionId}\n${expires}`)
      .digest('hex');
  }

  async presignGet(ref: BackendObjectRef, ttlSeconds: number): Promise<string> {
    await this.readMeta(ref);
    const expires = new Date(this.now().getTime() + ttlSeconds * 1000).toISOString();
    const q = new URLSearchParams({
      key: ref.key,
      versionId: ref.versionId,
      expires,
      sig: this.sign(ref, expires),
    });
    return `${this.publicBaseUrl}/${encodeURIComponent(this.bucket)}?${q.toString()}`;
  }

  /**
   * Vérifie une URL signée émise par {@link presignGet} : signature (comparaison à temps
   * constant), compartiment et expiration. Retourne la version désignée.
   */
  verifySignedUrl(url: string): BackendObjectRef {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new BiovigilError('VALIDATION', 'errors.storage.bad_url');
    }
    const key = parsed.searchParams.get('key') ?? '';
    const versionId = parsed.searchParams.get('versionId') ?? '';
    const expires = parsed.searchParams.get('expires') ?? '';
    const sig = parsed.searchParams.get('sig') ?? '';
    const bucket = decodeURIComponent(parsed.pathname.split('/').at(-1) ?? '');
    const expected = Buffer.from(this.sign({ key, versionId }, expires), 'hex');
    const given = Buffer.from(sig, 'hex');
    if (
      bucket !== this.bucket ||
      given.length !== expected.length ||
      !timingSafeEqual(given, expected)
    ) {
      throw new BiovigilError('FORBIDDEN', 'errors.storage.bad_signature');
    }
    if (Number.isNaN(Date.parse(expires)) || new Date(expires) <= this.now()) {
      throw new BiovigilError('FORBIDDEN', 'errors.storage.url_expired');
    }
    return { key, versionId };
  }

  async assertWormReady(): Promise<void> {
    await mkdir(path.join(this.root, this.bucket), { recursive: true });
  }
}
