/**
 * Stockage objet versionné avec verrou WORM (M0 §7.1.12 ; implémentation
 * `packages/documents/src/storage`), dans la région retenue (`01_architecture.md` §8).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  sha256HexSchema,
  uuidSchema,
  type EntityRef,
  type IsoInstant,
  type RequestContext,
  type UUID,
} from './common.js';

/** Durée maximale d'une URL de téléchargement signée, en secondes. */
export const SIGNED_URL_MAX_TTL_SECONDS = 300;

/** Fichier stocké. */
export const storedFileSchema = z.object({ fileId: uuidSchema, sha256: sha256HexSchema }).strict();
/** Fichier stocké. */
export type StoredFile = z.infer<typeof storedFileSchema>;

/** Entrée de `ObjectStore.put`. */
export interface PutObjectInput {
  bytes: Uint8Array | ReadableStream;
  mime: string;
  filename: string;
  /** Verrou d'objet (WORM) jusqu'à la date donnée. */
  worm?: { retainUntil: IsoInstant };
  /** Portée de chiffrement (clé de données de l'entité, effacement cryptographique). */
  encryptionScope?: EntityRef;
}

/** Stockage objet. */
export interface ObjectStore {
  put(ctx: RequestContext, input: PutObjectInput): Promise<StoredFile>;
  get(
    ctx: RequestContext,
    fileId: UUID,
  ): Promise<{ stream: ReadableStream; mime: string; sha256: string }>;
  /** L'accès est audité (`export`) ; `ttlSeconds` ≤ 300. */
  signedDownloadUrl(ctx: RequestContext, fileId: UUID, ttlSeconds?: number): Promise<string>;
}
