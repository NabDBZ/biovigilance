/**
 * AES-256-GCM (chiffrement authentifié) : primitive commune à l'enveloppement des clés de
 * données par la clé maîtresse et au chiffrement des valeurs PII (M0 §5.1).
 *
 * Format : `iv (12 octets) ‖ texte chiffré ‖ étiquette (16 octets)`. Les données associées
 * (AAD) lient le texte chiffré à son contexte (portée, identifiant de clé) : un texte chiffré
 * déplacé vers un autre enregistrement ne se déchiffre pas.
 *
 * @packageDocumentation
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** Taille d'une clé AES-256, en octets. */
export const AES_KEY_BYTES = 32;
/** Taille du vecteur d'initialisation GCM recommandée (NIST SP 800-38D). */
export const GCM_IV_BYTES = 12;
/** Taille de l'étiquette d'authentification GCM. */
export const GCM_TAG_BYTES = 16;

/** Erreur de déchiffrement (message sans aucune donnée). */
export class DecryptionError extends Error {
  constructor() {
    super('DECRYPTION_FAILED');
    this.name = 'DecryptionError';
  }
}

function assertKey(key: Uint8Array): void {
  if (key.length !== AES_KEY_BYTES) throw new RangeError('clé AES-256 de 32 octets attendue');
}

/** Chiffre `plaintext` avec AES-256-GCM ; un IV aléatoire est tiré à chaque appel. */
export function aesGcmEncrypt(key: Uint8Array, plaintext: Uint8Array, aad: Uint8Array): Uint8Array {
  assertKey(key);
  const iv = randomBytes(GCM_IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: GCM_TAG_BYTES });
  cipher.setAAD(aad);
  const body = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return new Uint8Array(Buffer.concat([iv, body, cipher.getAuthTag()]));
}

/** Déchiffre un texte produit par {@link aesGcmEncrypt} ; lève {@link DecryptionError} sinon. */
export function aesGcmDecrypt(key: Uint8Array, sealed: Uint8Array, aad: Uint8Array): Uint8Array {
  assertKey(key);
  if (sealed.length < GCM_IV_BYTES + GCM_TAG_BYTES) throw new DecryptionError();
  const buf = Buffer.from(sealed.buffer, sealed.byteOffset, sealed.byteLength);
  const iv = buf.subarray(0, GCM_IV_BYTES);
  const tag = buf.subarray(buf.length - GCM_TAG_BYTES);
  const body = buf.subarray(GCM_IV_BYTES, buf.length - GCM_TAG_BYTES);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: GCM_TAG_BYTES });
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    return new Uint8Array(Buffer.concat([decipher.update(body), decipher.final()]));
  } catch {
    throw new DecryptionError();
  }
}

/** Tire une nouvelle clé AES-256 aléatoire. */
export function generateAesKey(): Uint8Array {
  return new Uint8Array(randomBytes(AES_KEY_BYTES));
}

/** Efface une clé en mémoire (meilleur effort). */
export function zeroize(key: Uint8Array): void {
  key.fill(0);
}
