/**
 * Outils de test de `@biovigil/security` (données synthétiques seulement).
 */
import { randomBytes } from 'node:crypto';
import type { BiovigilModuleManifest, EntityRef, UUID } from '@biovigil/contracts';
import { createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { BlindIndexer } from '../src/blind-index.js';
import { InMemoryDataKeyStore, type DataKeyStore } from '../src/data-key-store.js';
import { EnvelopeEncryption } from '../src/envelope.js';
import { LocalKeyProvider } from '../src/key-provider.js';
import { EnvelopePiiCrypto } from '../src/pii-crypto.js';

/** Valeur « canari » synthétique : ne doit jamais apparaître en clair. */
export const CANARY = 'CANARI-PII-0001';

/** Manifeste synthétique : type réglementé avec un chemin PII. */
export const syntheticManifest: BiovigilModuleManifest = {
  module: 'm1',
  contractsVersion: '^0.1.0',
  permissions: [],
  entityTypes: [
    {
      module: 'm1',
      type: 'synthetic_case',
      labelKey: 'entities.m1.synthetic_case',
      regulated: true,
      piiPaths: ['$.patient.initials', '$.patient.name'],
      retentionClass: 'PV_RECORDS_25Y',
      urlPath: (id) => `/m1/cases/${id}`,
      searchable: false,
    },
  ],
  deadlineRules: [],
  events: [],
};

export function scope(id?: string): EntityRef {
  return { module: 'm1', type: 'synthetic_case', id: (id ?? crypto.randomUUID()) as UUID };
}

export function localKeys(ids: string[] = ['kek-dev-1']): LocalKeyProvider {
  const keks = Object.fromEntries(ids.map((id) => [id, new Uint8Array(randomBytes(32))]));
  return new LocalKeyProvider(keks, ids[0]!);
}

export interface InMemorySecurity {
  core: InMemoryCore;
  keys: LocalKeyProvider;
  store: DataKeyStore;
  encryption: EnvelopeEncryption;
  pii: EnvelopePiiCrypto;
}

/** Chiffrement réel branché sur les simulacres de plateforme (audit, authz, transactions). */
export function inMemorySecurity(core = createInMemoryCore({ manifests: [syntheticManifest] })) {
  const keys = localKeys();
  const store = new InMemoryDataKeyStore();
  const encryption = new EnvelopeEncryption({ keys, store });
  const pii = new EnvelopePiiCrypto({
    encryption,
    blindIndex: new BlindIndexer(new Uint8Array(randomBytes(32))),
    authz: core.authz,
    audit: () => core.audit,
    transactions: { run: (ctx, fn) => core.transaction(ctx, fn) },
  });
  return { core, keys, store, encryption, pii } satisfies InMemorySecurity;
}
