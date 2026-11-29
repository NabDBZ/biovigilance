/**
 * Fournisseur de clé maîtresse (KEK) : enveloppe et désenveloppe les clés de données (DEK).
 *
 * En production, la KEK reste dans un HSM ou dans Azure Key Vault (Canada Est,
 * `01_architecture.md` §8) : l'adaptateur correspondant implémente {@link KeyProvider} sans
 * jamais exposer la KEK. {@link LocalKeyProvider} est l'implémentation de développement et de
 * test : KEK en mémoire, chargées depuis l'environnement par `@biovigil/config`, interdites en
 * production.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { ConfigError, loadConfig } from '@biovigil/config';
import { AES_KEY_BYTES, aesGcmDecrypt, aesGcmEncrypt } from './aead.js';

/** Clé de données enveloppée par une KEK. */
export interface WrappedKey {
  wrappedKey: Uint8Array;
  kekId: string;
}

/** Fournisseur de KEK (coffre de clés, HSM ou implémentation locale de développement). */
export interface KeyProvider {
  /** Identifiant de la KEK active (utilisée pour les nouveaux enveloppements). */
  currentKekId(): string;
  /** Enveloppe une DEK avec la KEK active (ou celle demandée). */
  wrap(dek: Uint8Array, kekId?: string): Promise<WrappedKey>;
  /** Désenveloppe une DEK ; lève une erreur si la KEK est inconnue ou si l'enveloppe est altérée. */
  unwrap(wrapped: WrappedKey): Promise<Uint8Array>;
}

const KEK_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;
const WRAP_AAD_PREFIX = 'biovigil:kek-wrap:v1:';

/** Fournisseur local (développement et tests) : KEK AES-256 en mémoire, AES-256-GCM. */
export class LocalKeyProvider implements KeyProvider {
  private readonly keks = new Map<string, Uint8Array>();
  private current: string;

  /**
   * @param keks KEK par identifiant (32 octets chacune)
   * @param currentKekId KEK active ; doit figurer dans `keks`
   */
  constructor(keks: Record<string, Uint8Array>, currentKekId: string) {
    for (const [id, key] of Object.entries(keks)) this.addKek(id, key);
    if (!this.keks.has(currentKekId)) throw new RangeError('KEK active inconnue');
    this.current = currentKekId;
  }

  /** Ajoute une KEK (rotation : ajouter la nouvelle, la rendre active, puis réenvelopper). */
  addKek(kekId: string, key: Uint8Array): void {
    if (!KEK_ID_PATTERN.test(kekId)) throw new RangeError('identifiant de KEK invalide');
    if (key.length !== AES_KEY_BYTES) throw new RangeError('KEK de 32 octets attendue');
    this.keks.set(kekId, new Uint8Array(key));
  }

  /** Rend active une KEK déjà ajoutée. */
  setCurrent(kekId: string): void {
    if (!this.keks.has(kekId)) throw new RangeError('KEK inconnue');
    this.current = kekId;
  }

  /** Retire une KEK (après réenveloppement de toutes les DEK). */
  removeKek(kekId: string): void {
    if (kekId === this.current) throw new RangeError('impossible de retirer la KEK active');
    this.keks.get(kekId)?.fill(0);
    this.keks.delete(kekId);
  }

  currentKekId(): string {
    return this.current;
  }

  private kek(kekId: string): Uint8Array {
    const k = this.keks.get(kekId);
    if (!k) throw new RangeError('KEK inconnue');
    return k;
  }

  async wrap(dek: Uint8Array, kekId: string = this.current): Promise<WrappedKey> {
    const aad = Buffer.from(WRAP_AAD_PREFIX + kekId, 'utf8');
    return { wrappedKey: aesGcmEncrypt(this.kek(kekId), dek, aad), kekId };
  }

  async unwrap(wrapped: WrappedKey): Promise<Uint8Array> {
    const aad = Buffer.from(WRAP_AAD_PREFIX + wrapped.kekId, 'utf8');
    return aesGcmDecrypt(this.kek(wrapped.kekId), wrapped.wrappedKey, aad);
  }
}

/**
 * Variables d'environnement du fournisseur local :
 * - `PII_LOCAL_KEKS` : liste `id:base64,id2:base64` (32 octets chacune) ;
 * - `PII_LOCAL_KEK_CURRENT` : identifiant de la KEK active ;
 * - `PII_BLIND_INDEX_KEY` : clé HMAC des index aveugles (base64, ≥ 32 octets).
 */
export const localKeyEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'validation', 'production']).default('development'),
  PII_LOCAL_KEKS: z.string().min(1),
  PII_LOCAL_KEK_CURRENT: z.string().regex(KEK_ID_PATTERN),
  PII_BLIND_INDEX_KEY: z.string().min(1),
});

/** Configuration locale chargée. */
export interface LocalSecurityConfig {
  keyProvider: LocalKeyProvider;
  blindIndexKey: Uint8Array;
}

/**
 * Charge le fournisseur local depuis l'environnement. Interdit en production (la KEK doit rester
 * dans le coffre de clés). Les messages d'erreur ne citent que les noms des variables.
 */
export function localSecurityFromEnv(
  env: Record<string, string | undefined> = process.env,
): LocalSecurityConfig {
  const cfg = loadConfig(localKeyEnvSchema, env);
  if (cfg.NODE_ENV === 'production') {
    throw new ConfigError(['PII_LOCAL_KEKS (fournisseur local interdit en production)']);
  }
  const keks: Record<string, Uint8Array> = {};
  for (const entry of cfg.PII_LOCAL_KEKS.split(',')) {
    const [id, b64] = entry.split(':');
    const key = b64 ? Buffer.from(b64, 'base64') : Buffer.alloc(0);
    if (!id || !KEK_ID_PATTERN.test(id) || key.length !== AES_KEY_BYTES) {
      throw new ConfigError(['PII_LOCAL_KEKS']);
    }
    keks[id] = new Uint8Array(key);
  }
  if (!keks[cfg.PII_LOCAL_KEK_CURRENT]) throw new ConfigError(['PII_LOCAL_KEK_CURRENT']);
  const blindIndexKey = Buffer.from(cfg.PII_BLIND_INDEX_KEY, 'base64');
  if (blindIndexKey.length < 32) throw new ConfigError(['PII_BLIND_INDEX_KEY']);
  return {
    keyProvider: new LocalKeyProvider(keks, cfg.PII_LOCAL_KEK_CURRENT),
    blindIndexKey: new Uint8Array(blindIndexKey),
  };
}
