/**
 * Chiffrement en enveloppe des PII (M0 §5.1 ; REQ-M0-010, REQ-M0-060, REQ-M0-061).
 *
 * - une clé de données (DEK, AES-256) par enregistrement (`EntityRef`), créée au premier
 *   chiffrement et stockée **enveloppée** par la clé maîtresse (KEK) du {@link KeyProvider} ;
 * - chaque valeur est chiffrée en AES-256-GCM avec la DEK ; les données associées lient le texte
 *   chiffré à la portée et à la clé (un texte chiffré recopié ailleurs ne se déchiffre pas) ;
 * - la destruction de la DEK rend la valeur définitivement illisible (effacement
 *   cryptographique) ;
 * - la rotation de la KEK réenveloppe les DEK sans toucher aux textes chiffrés.
 *
 * Format d'un texte chiffré (v1) : `0x01 ‖ identifiant de la DEK (16 octets) ‖ iv (12) ‖
 * chiffré ‖ étiquette (16)`.
 *
 * @packageDocumentation
 */
import { BiovigilError, type EntityRef, type UUID } from '@biovigil/contracts';
import { aesGcmDecrypt, aesGcmEncrypt, DecryptionError, generateAesKey, zeroize } from './aead.js';
import type { DataKeyRecord, DataKeyStore } from './data-key-store.js';
import { uuidv7 } from './ids.js';
import type { KeyProvider } from './key-provider.js';
import type { SqlClient } from './sql.js';

/** Version du format de texte chiffré. */
export const CIPHERTEXT_VERSION = 0x01;
const HEADER_BYTES = 1 + 16;

function uuidToBytes(id: string): Buffer {
  return Buffer.from(id.replace(/-/g, ''), 'hex');
}

function bytesToUuid(b: Uint8Array): UUID {
  const h = Buffer.from(b).toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as UUID;
}

function aad(scope: EntityRef, keyId: string): Buffer {
  return Buffer.from(`biovigil:pii:v1:${scope.module}/${scope.type}/${scope.id}/${keyId}`, 'utf8');
}

/** Dépendances du chiffrement en enveloppe. */
export interface EnvelopeEncryptionDeps {
  keys: KeyProvider;
  store: DataKeyStore;
}

/** Résultat d'une rotation de KEK. */
export interface KekRotationResult {
  toKekId: string;
  rewrapped: number;
}

/** Chiffrement en enveloppe par clé de données propre à chaque enregistrement. */
export class EnvelopeEncryption {
  constructor(private readonly deps: EnvelopeEncryptionDeps) {}

  private shredded(scope: EntityRef): BiovigilError {
    return new BiovigilError('INVALID_STATE', 'errors.pii.key_shredded', { entityId: scope.id });
  }

  /** Clé de données de la portée (créée si `create` et absente), désenveloppée. */
  private async dataKey(
    scope: EntityRef,
    db: SqlClient | undefined,
    create: boolean,
  ): Promise<{ record: DataKeyRecord; key: Uint8Array }> {
    let record = await this.deps.store.findByScope(scope, db);
    if (!record) {
      if (!create) throw new BiovigilError('INVALID_STATE', 'errors.pii.key_missing');
      const dek = generateAesKey();
      try {
        const wrapped = await this.deps.keys.wrap(dek);
        record = await this.deps.store.insertIfAbsent(
          { id: uuidv7(), scope, wrappedKey: wrapped.wrappedKey, kekId: wrapped.kekId },
          db,
        );
      } finally {
        zeroize(dek);
      }
    }
    if (record.destroyedAt) throw this.shredded(scope);
    const key = await this.deps.keys.unwrap({
      wrappedKey: record.wrappedKey,
      kekId: record.kekId,
    });
    return { record, key };
  }

  /** Identifiant (sans PII) de la clé de données d'une portée, créée au besoin. */
  async keyId(scope: EntityRef, db?: SqlClient): Promise<UUID> {
    const { record, key } = await this.dataKey(scope, db, true);
    zeroize(key);
    return record.id;
  }

  /** Vrai si la clé de la portée a été détruite. */
  async isShredded(scope: EntityRef, db?: SqlClient): Promise<boolean> {
    return Boolean((await this.deps.store.findByScope(scope, db))?.destroyedAt);
  }

  /** Chiffre une valeur pour la portée (la DEK est créée au premier appel). */
  async encrypt(
    scope: EntityRef,
    plaintext: string | Uint8Array,
    db?: SqlClient,
  ): Promise<Uint8Array> {
    const { record, key } = await this.dataKey(scope, db, true);
    try {
      const plain = typeof plaintext === 'string' ? Buffer.from(plaintext, 'utf8') : plaintext;
      const sealed = aesGcmEncrypt(key, plain, aad(scope, record.id));
      return new Uint8Array(
        Buffer.concat([Buffer.from([CIPHERTEXT_VERSION]), uuidToBytes(record.id), sealed]),
      );
    } finally {
      zeroize(key);
    }
  }

  /** Identifiant de la DEK porté par un texte chiffré. */
  keyIdOf(ciphertext: Uint8Array): UUID {
    if (ciphertext.length <= HEADER_BYTES || ciphertext[0] !== CIPHERTEXT_VERSION) {
      throw new BiovigilError('VALIDATION', 'errors.pii.bad_ciphertext');
    }
    return bytesToUuid(ciphertext.subarray(1, HEADER_BYTES));
  }

  /** Déchiffre une valeur (sans contrôle d'accès ni audit : réservé aux services de plateforme). */
  async decrypt(scope: EntityRef, ciphertext: Uint8Array, db?: SqlClient): Promise<Uint8Array> {
    const keyId = this.keyIdOf(ciphertext);
    const { record, key } = await this.dataKey(scope, db, false);
    try {
      if (record.id !== keyId) throw new BiovigilError('VALIDATION', 'errors.pii.bad_ciphertext');
      return aesGcmDecrypt(key, ciphertext.subarray(HEADER_BYTES), aad(scope, keyId));
    } catch (e) {
      if (e instanceof DecryptionError) {
        throw new BiovigilError('VALIDATION', 'errors.pii.bad_ciphertext');
      }
      throw e;
    } finally {
      zeroize(key);
    }
  }

  /** Déchiffre une valeur texte. */
  async decryptText(scope: EntityRef, ciphertext: Uint8Array, db?: SqlClient): Promise<string> {
    return Buffer.from(await this.decrypt(scope, ciphertext, db)).toString('utf8');
  }

  /**
   * Effacement cryptographique : détruit l'enveloppe de la DEK. Irréversible. Retourne `false` si
   * la clé était déjà détruite ou n'existait pas (aucune PII chiffrée pour cette portée).
   */
  shred(scope: EntityRef, disposalId: UUID, db?: SqlClient): Promise<boolean> {
    return this.deps.store.destroy(scope, disposalId, db);
  }

  /**
   * Rotation de la KEK : réenveloppe toutes les DEK actives qui ne le sont pas déjà par la KEK
   * cible (KEK active par défaut). Les textes chiffrés ne changent pas.
   */
  async rotateKek(
    fromKekIds: readonly string[],
    opts: { toKekId?: string; batchSize?: number; db?: SqlClient } = {},
  ): Promise<KekRotationResult> {
    const toKekId = opts.toKekId ?? this.deps.keys.currentKekId();
    const batch = opts.batchSize ?? 200;
    let rewrapped = 0;
    for (const from of fromKekIds) {
      if (from === toKekId) continue;
      for (;;) {
        const records = await this.deps.store.listByKek(from, batch, opts.db);
        if (records.length === 0) break;
        for (const r of records) {
          const dek = await this.deps.keys.unwrap({ wrappedKey: r.wrappedKey, kekId: r.kekId });
          try {
            const wrapped = await this.deps.keys.wrap(dek, toKekId);
            if (await this.deps.store.rewrap(r.id, { kekId: from }, wrapped, opts.db)) rewrapped++;
          } finally {
            zeroize(dek);
          }
        }
      }
    }
    return { toKekId, rewrapped };
  }
}
