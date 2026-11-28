/**
 * Adaptateur bas niveau du stockage objet (`01_architecture.md` §2 : « adaptateur
 * `ObjectStore` : compatible S3 ou stockage Blob immuable »). Deux implémentations :
 * {@link S3ObjectBackend} (versionnement, Object Lock en mode conformité, URL signées) et
 * {@link LocalFsObjectBackend} (développement : WORM simulé). Une implémentation Azure Blob
 * immuable pourra s'y ajouter selon la réponse à M0 Q-01.
 *
 * Invariants communs :
 * - un objet est **versionné** : `put` crée toujours une nouvelle version et ne remplace jamais
 *   le contenu d'une version existante ;
 * - une version sous verrou (`retainUntil` futur) ne peut être ni supprimée ni écrasée
 *   (`RETENTION_HOLD`) ; le verrou ne peut être ni raccourci ni retiré (mode conformité) ;
 * - l'empreinte SHA-256 est transmise au stockage, qui la vérifie à l'écriture.
 *
 * @packageDocumentation
 */
import type { IsoInstant } from '@biovigil/contracts';

/** Entrée de {@link ObjectBackend.putObject}. */
export interface BackendPutInput {
  key: string;
  bytes: Uint8Array;
  contentType: string;
  /** SHA-256 hexadécimal des octets transmis (contrôlé par le stockage). */
  sha256: string;
  /** Verrou d'objet en mode conformité jusqu'à cette date (UTC). */
  retainUntil?: IsoInstant;
  /**
   * Écriture conditionnelle : refuse (`CONFLICT`) si la clé existe déjà (S3 : `If-None-Match: *`).
   * `ObjectStore` l'utilise toujours : une clé de fichier ne reçoit qu'une seule version.
   */
  mustNotExist?: boolean;
}

/** Référence à une version d'objet. */
export interface BackendObjectRef {
  key: string;
  /** Identifiant de version attribué par le stockage. */
  versionId: string;
}

/** Métadonnées d'une version d'objet. */
export interface BackendObjectHead extends BackendObjectRef {
  sizeBytes: number;
  contentType: string;
  retainUntil?: IsoInstant;
  /** Mode du verrou ; seul `COMPLIANCE` est accepté pour une version sous verrou. */
  lockMode?: 'COMPLIANCE' | 'GOVERNANCE';
}

/** Adaptateur bas niveau du stockage objet. */
export interface ObjectBackend {
  /** Nom du compartiment (colonne `file_objects.bucket`). */
  readonly bucket: string;
  /** Écrit une nouvelle version ; ne remplace jamais une version existante. */
  putObject(input: BackendPutInput): Promise<BackendObjectRef>;
  /** Lit les octets d'une version. `NOT_FOUND` si elle n'existe pas. */
  getObject(ref: BackendObjectRef): Promise<Uint8Array>;
  /** Métadonnées d'une version. `NOT_FOUND` si elle n'existe pas. */
  headObject(ref: BackendObjectRef): Promise<BackendObjectHead>;
  /** Supprime une version : `RETENTION_HOLD` avant la fin du verrou. */
  deleteObject(ref: BackendObjectRef): Promise<void>;
  /** URL de téléchargement signée de la version, valable `ttlSeconds`. */
  presignGet(ref: BackendObjectRef, ttlSeconds: number): Promise<string>;
  /**
   * Vérifie la configuration du compartiment au démarrage (versionnement actif, verrou d'objet
   * activé) ; lève une erreur sinon.
   */
  assertWormReady(): Promise<void>;
}
