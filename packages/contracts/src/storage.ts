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
  type TxRequestContext,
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

/** Entrée de `ObjectStore.attach` : rattache un fichier téléversé à un enregistrement. */
export interface AttachFileInput {
  /** Enregistrement propriétaire (module, type, identifiant). */
  owner: EntityRef;
  /** Fichier téléversé (`POST /api/v1/m0/files`). */
  fileId: UUID;
  /** Le fichier contient des données personnelles (défaut : non). */
  piiFlag?: boolean;
}

/** Pièce jointe créée (`attachments`). */
export interface AttachedFile {
  attachmentId: UUID;
  fileId: UUID;
  mime: string;
  sha256: string;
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
  /**
   * Crée la pièce jointe (`Attachment`, M0 A8) d'un fichier téléversé pour un enregistrement, dans
   * la transaction de l'appelant, avec audit (`create`, entité `m0/attachment`). Fichier inconnu
   * ou détruit : `NOT_FOUND`. Ajout facultatif (demande de contrat 2026-12-10-m4-recall-shortage).
   */
  attach?(ctx: TxRequestContext, input: AttachFileInput): Promise<AttachedFile>;
}
