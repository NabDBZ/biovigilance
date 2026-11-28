/**
 * Chiffrement des objets par la clé de données de leur entité (`EncryptionKey`, M0 §5.2 :
 * effacement cryptographique, REQ-M0-061). L'implémentation relève de `packages/security`
 * (lot M0-16) ; tant qu'elle n'est pas fournie, un `put` avec `encryptionScope` est **refusé**
 * (valeur prudente : jamais de PII stockée en clair par erreur).
 *
 * @packageDocumentation
 */
import type { EntityRef, UUID } from '@biovigil/contracts';

/** Chiffrement d'enveloppe des objets stockés. */
export interface ObjectEncryption {
  /** Chiffre avec la clé de données de `scope` (créée au besoin) ; retourne son identifiant. */
  encrypt(
    scope: EntityRef,
    plaintext: Uint8Array,
  ): Promise<{ ciphertext: Uint8Array; encryptionKeyId: UUID }>;
  /**
   * Déchiffre ; lève `INVALID_STATE` (`errors.pii.key_shredded`) si la clé a été détruite
   * (effacement cryptographique).
   */
  decrypt(encryptionKeyId: UUID, ciphertext: Uint8Array): Promise<Uint8Array>;
}
