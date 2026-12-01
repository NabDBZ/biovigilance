/**
 * Simulacre de `PiiCrypto` (M0 §5.1, §7.1.12) : chiffrement **factice mais réversible** par clé
 * de données propre à chaque entité (effacement cryptographique possible), masquage prudent et
 * index aveugle HMAC-SHA-256 avec une clé de test fixe.
 *
 * Ce chiffrement n'offre aucune sécurité : il garantit seulement qu'aucun texte clair n'apparaît
 * dans les octets chiffrés (tests « canari »). Ne jamais l'utiliser hors des tests.
 *
 * @packageDocumentation
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';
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
import type { InMemoryTransactions } from '../core/transactions.js';

const MAGIC = 'bvfake1';

/** Clé HMAC factice des index aveugles (jamais une clé réelle). */
export const FAKE_BLIND_INDEX_KEY = 'biovigil-testing-blind-index-key-not-a-secret';

/** Valeurs masquées (longueur indépendante de la valeur d'origine). */
export const MASKS: Readonly<Record<PiiMaskKind, string>> = {
  name: '•••••',
  initials: '••',
  dob: '••••-••-••',
  contact: '•••@•••',
};

/** Enveloppe d'une PII dans un JSON (piste d'audit) : `{"$enc": …, "kid": …}`. */
export interface PiiEnvelope {
  $enc: string;
  kid: string;
}

/** Dépendances tardives (l'audit et le chiffrement dépendent l'un de l'autre). */
export interface FakePiiCryptoDeps {
  audit: () => AuditService;
  authz: () => AuthzService;
  transactions: InMemoryTransactions;
}

function scopeKey(scope: EntityRef): string {
  return `${scope.module}:${scope.type}:${scope.id}`;
}

/** Normalisation d'une valeur avant l'index aveugle (casse, accents, espaces). */
export function normalizeForBlindIndex(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

function keystream(key: Buffer, length: number): Buffer {
  const out = Buffer.alloc(length);
  for (let block = 0; block * 32 < length; block++) {
    const h = createHash('sha256').update(key).update(String(block)).digest();
    h.copy(out, block * 32, 0, Math.min(32, length - block * 32));
  }
  return out;
}

/** Simulacre de `PiiCrypto`. */
export class FakePiiCrypto implements PiiCrypto {
  private readonly keys = new Map<string, { kid: string; key: Buffer }>();
  private readonly shredded = new Set<string>();

  constructor(private readonly deps: FakePiiCryptoDeps) {}

  /** Identifiant (sans PII) de la clé de données d'une entité. */
  keyId(scope: EntityRef): string {
    return this.dataKey(scope).kid;
  }

  /** Vrai si la clé de données de l'entité a été détruite. */
  isShredded(scope: EntityRef): boolean {
    return this.shredded.has(scopeKey(scope));
  }

  private dataKey(scope: EntityRef) {
    const k = scopeKey(scope);
    if (this.shredded.has(k)) {
      throw new BiovigilError('INVALID_STATE', 'errors.pii.key_shredded', { entityId: scope.id });
    }
    let entry = this.keys.get(k);
    if (!entry) {
      entry = {
        kid: `dek-${createHash('sha256').update(k).digest('hex').slice(0, 16)}`,
        key: randomBytes(32),
      };
      this.keys.set(k, entry);
    }
    return entry;
  }

  async encrypt(scope: EntityRef, plaintext: string): Promise<Uint8Array> {
    const { kid, key } = this.dataKey(scope);
    const plain = Buffer.from(plaintext, 'utf8');
    const ks = keystream(key, plain.length);
    const body = Buffer.alloc(plain.length);
    for (let i = 0; i < plain.length; i++) body.writeUInt8(plain.readUInt8(i) ^ ks.readUInt8(i), i);
    return new Uint8Array(Buffer.from(`${MAGIC}:${kid}:${body.toString('base64')}`, 'utf8'));
  }

  /** Déchiffre sans contrôle ni audit (usage interne des simulacres). */
  decryptUnchecked(scope: EntityRef, ciphertext: Uint8Array): string {
    const text = Buffer.from(ciphertext).toString('utf8');
    const [magic, kid, b64] = text.split(':');
    const { kid: expected, key } = this.dataKey(scope);
    if (magic !== MAGIC || kid !== expected || b64 === undefined) {
      throw new BiovigilError('VALIDATION', 'errors.pii.bad_ciphertext', { entityId: scope.id });
    }
    const body = Buffer.from(b64, 'base64');
    const ks = keystream(key, body.length);
    const plain = Buffer.alloc(body.length);
    for (let i = 0; i < body.length; i++) plain.writeUInt8(body.readUInt8(i) ^ ks.readUInt8(i), i);
    return plain.toString('utf8');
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
    // Le démasquage à l'écran exige `core.pii.unmask` (M0 §4.1).
    if (purpose === 'display_unmasked') {
      await this.deps.authz().assert(ctx, 'core.pii.unmask', { entity: scope });
    }
    const plain = this.decryptUnchecked(scope, ciphertext);
    await this.deps.transactions.run(ctx, (tctx) =>
      this.deps.audit().record(tctx, { action: 'view_pii', entity: scope, metadata: { purpose } }),
    );
    return plain;
  }

  mask(_value: string, kind: PiiMaskKind): string {
    const m = MASKS[kind];
    if (m === undefined) throw new BiovigilError('VALIDATION', 'errors.pii.bad_mask_kind');
    return m;
  }

  blindIndex(value: string, field: string): string {
    return createHmac('sha256', `${FAKE_BLIND_INDEX_KEY}:${field}`)
      .update(normalizeForBlindIndex(value))
      .digest('hex');
  }

  async shred(ctx: RequestContext, scope: EntityRef, disposalId: UUID): Promise<void> {
    await this.deps.authz().assert(ctx, 'core.disposal.approve', { entity: scope });
    await this.deps.transactions.run(ctx, async (tctx) => {
      await this.deps.audit().record(tctx, {
        action: 'dispose',
        entity: scope,
        reason: `Effacement cryptographique (destruction ${disposalId})`,
        metadata: { disposalId, method: 'crypto_shred' },
      });
      const k = scopeKey(scope);
      await this.deps.transactions.afterCommit(tctx.tx, () => {
        this.keys.delete(k);
        this.shredded.add(k);
      });
    });
  }

  /** Enveloppe JSON d'une valeur PII (texte JSON chiffré). */
  async envelope(scope: EntityRef, value: unknown): Promise<PiiEnvelope> {
    const bytes = await this.encrypt(scope, JSON.stringify(value));
    return { $enc: Buffer.from(bytes).toString('base64'), kid: this.keyId(scope) };
  }

  /** Ouvre une enveloppe (usage interne des simulacres). */
  openEnvelope(scope: EntityRef, env: PiiEnvelope): unknown {
    return JSON.parse(this.decryptUnchecked(scope, Buffer.from(env.$enc, 'base64')));
  }
}
