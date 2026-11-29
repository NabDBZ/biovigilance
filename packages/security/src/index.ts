/**
 * `@biovigil/security` — protection des renseignements personnels (M0-16 ; M0 §5.1, §7.1.12 ;
 * Loi 25 ; REQ-M0-010, REQ-M0-060 à REQ-M0-063).
 *
 * ```ts
 * const { keyProvider, blindIndexKey } = localSecurityFromEnv(); // dev seulement
 * const encryption = new EnvelopeEncryption({ keys: keyProvider, store: new SqlDataKeyStore(prisma) });
 * const pii = new EnvelopePiiCrypto({ encryption, blindIndex: new BlindIndexer(blindIndexKey), authz, audit: () => audit, transactions: prismaTransactionRunner(prisma) });
 * ```
 *
 * @packageDocumentation
 */
export * from './aead.js';
export * from './key-provider.js';
export * from './sql.js';
export * from './ids.js';
export * from './data-key-store.js';
export * from './envelope.js';
export * from './mask.js';
export * from './blind-index.js';
export * from './json-paths.js';
export * from './pii-json.js';
export * from './transactions.js';
export * from './pii-crypto.js';
export * from './prisma-extension.js';
export * from './log.js';
