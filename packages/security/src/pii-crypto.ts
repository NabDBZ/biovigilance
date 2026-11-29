/**
 * Implémentation de `PiiCrypto` (M0 §7.1.12) : chiffrement en enveloppe, déchiffrement contrôlé
 * et audité (`view_pii`), masquage par défaut, index aveugles et effacement cryptographique.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  PII_DECRYPT_PURPOSES,
  type AuditService,
  type AuthzService,
  type EntityRef,
  type PiiCrypto,
  type PiiDecryptPurpose,
  type PiiMaskKind,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import type { BlindIndexer } from './blind-index.js';
import type { EnvelopeEncryption } from './envelope.js';
import { maskPii } from './mask.js';
import { isSqlClient, type SqlClient } from './sql.js';

/** Client SQL de la transaction, ou `undefined` (transaction simulée, stockage en mémoire). */
const txOf = (tx: unknown): SqlClient | undefined => (isSqlClient(tx) ? tx : undefined);
import type { TransactionRunner } from './transactions.js';

/** Dépendances de {@link EnvelopePiiCrypto}. */
export interface EnvelopePiiCryptoDeps {
  encryption: EnvelopeEncryption;
  blindIndex: BlindIndexer;
  authz: AuthzService;
  /** Résolution tardive : l'audit dépend lui-même du chiffrement des PII. */
  audit: () => AuditService;
  transactions: TransactionRunner;
}

/** `PiiCrypto` par chiffrement en enveloppe. */
export class EnvelopePiiCrypto implements PiiCrypto {
  constructor(private readonly deps: EnvelopePiiCryptoDeps) {}

  encrypt(scope: EntityRef, plaintext: string): Promise<Uint8Array> {
    return this.deps.encryption.encrypt(scope, plaintext);
  }

  async decrypt(
    ctx: RequestContext,
    scope: EntityRef,
    ciphertext: Uint8Array,
    purpose: PiiDecryptPurpose,
  ): Promise<string> {
    if (!(PII_DECRYPT_PURPOSES as readonly string[]).includes(purpose)) {
      throw new BiovigilError('VALIDATION', 'errors.pii.bad_purpose');
    }
    // Le démasquage à l'écran exige `core.pii.unmask` (M0 §4.1) ; les autres finalités sont
    // contrôlées par l'endpoint appelant (permission d'export ou de génération E2B).
    if (purpose === 'display_unmasked') {
      await this.deps.authz.assert(ctx, 'core.pii.unmask', { entity: scope });
    }
    return this.deps.transactions.run(ctx, async (tctx) => {
      const plain = await this.deps.encryption.decryptText(scope, ciphertext, txOf(tctx.tx));
      // Dans la même transaction : pas de valeur rendue sans trace `view_pii`.
      await this.deps.audit().record(tctx, {
        action: 'view_pii',
        entity: scope,
        metadata: { purpose },
      });
      return plain;
    });
  }

  mask(value: string, kind: PiiMaskKind): string {
    return maskPii(value, kind);
  }

  blindIndex(value: string, field: string): string {
    return this.deps.blindIndex.compute(value, field);
  }

  async shred(ctx: RequestContext, scope: EntityRef, disposalId: UUID): Promise<void> {
    await this.deps.authz.assert(ctx, 'core.disposal.approve', { entity: scope });
    await this.deps.transactions.run(ctx, async (tctx) => {
      await this.deps.audit().record(tctx, {
        action: 'dispose',
        entity: scope,
        reason: `Effacement cryptographique (destruction ${disposalId})`,
        metadata: { disposalId, method: 'crypto_shred' },
      });
      await this.deps.encryption.shred(scope, disposalId, txOf(tctx.tx));
    });
  }
}
