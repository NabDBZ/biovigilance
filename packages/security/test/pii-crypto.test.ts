import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { MASKED_VALUE, PII_MASK_KINDS, type RoleCode, type UUID } from '@biovigil/contracts';
import { SEED_IDS } from '@biovigil/testing';
import {
  describePiiCryptoContract,
  type PlatformContractFixture,
} from '@biovigil/testing/contract-tests/platform';
import { BlindIndexer, normalizeForBlindIndex } from '../src/blind-index.js';
import { maskPii, PII_MASKS } from '../src/mask.js';
import { EnvelopePiiJsonSealer, isPiiEnvelope } from '../src/pii-json.js';
import { CANARY, inMemorySecurity, scope } from './helpers.js';

function fixture(): PlatformContractFixture {
  const { core, pii } = inMemorySecurity();
  return {
    audit: core.audit,
    events: core.events,
    authz: core.authz,
    storage: core.storage,
    pii,
    transferGuard: core.transferGuard,
    settings: core.settings,
    referentials: core.referentials,
    context: (roles: RoleCode[]) => core.context({ actor: { roles } }),
    transaction: (ctx, fn) => core.transaction(ctx, fn),
    deliverEvents: () => core.flush(),
    regulatedEntity: { module: 'm1', type: 'synthetic_case', piiPath: 'patient.initials' },
    tamperAudit: async (seq) => core.audit.tamperForTest(seq, { reason: 'altération' }),
    organizations: { inQuebec: SEED_IDS.orgBiomed, outsideQuebec: SEED_IDS.orgPartnerIndia },
    authorizeTransfer: async (ctx, input) => {
      await core.transferGuard.authorize(ctx, input);
    },
    overwriteObject: (ctx, fileId, bytes) => core.storage.overwrite(ctx, fileId, bytes),
    now: () => core.clock.now(),
    advanceClock: (ms) => {
      core.clock.advance(ms);
    },
    knownDin: '99000001',
  };
}

// Suite de contrat de plateforme de `PiiCrypto` (M0-07) sur l'implémentation réelle.
describePiiCryptoContract('EnvelopePiiCrypto', fixture);

describe('EnvelopePiiCrypto', () => {
  it('REQ-M0-060 : le démasquage est audité `view_pii` avec sa finalité, dans la même transaction', async () => {
    const { core, pii } = inMemorySecurity();
    const s = scope();
    const cipher = await pii.encrypt(s, CANARY);
    const ctx = core.context({ actor: { roles: ['pv_head'] } });
    expect(await pii.decrypt(ctx, s, cipher, 'export')).toBe(CANARY);
    const stored = core.audit.all().filter((e) => e.entityId === s.id);
    expect(stored).toHaveLength(1);
    expect(stored[0]!.action).toBe('view_pii');
    expect(stored[0]!.metadata).toEqual({ purpose: 'export' });
    expect(
      JSON.stringify(core.audit.all(), (_k, v: unknown) => (typeof v === 'bigint' ? String(v) : v)),
    ).not.toContain(CANARY);
    await expect(pii.decrypt(ctx, s, cipher, 'autre' as never)).rejects.toThrow('VALIDATION');
  });

  it('REQ-M0-061 : `shred` exige l’approbation de destruction et audite `dispose`', async () => {
    const { core, pii, encryption } = inMemorySecurity();
    const s = scope();
    await pii.encrypt(s, CANARY);
    const disposalId = '0190b000-0000-7000-8000-0000000000aa' as UUID;
    await expect(
      pii.shred(core.context({ actor: { roles: ['pv_specialist'] } }), s, disposalId),
    ).rejects.toThrow('FORBIDDEN');
    expect(await encryption.isShredded(s)).toBe(false);
    await pii.shred(core.context({ actor: { roles: ['qa'] } }), s, disposalId);
    expect(await encryption.isShredded(s)).toBe(true);
    const dispose = core.audit.all().find((e) => e.entityId === s.id && e.action === 'dispose');
    expect(dispose?.metadata).toEqual({ disposalId, method: 'crypto_shred' });
  });

  it('REQ-M0-063 : masque de longueur fixe, indépendant de la valeur', () => {
    for (const kind of PII_MASK_KINDS) {
      expect(maskPii(CANARY, kind)).toBe(PII_MASKS[kind]);
      expect(maskPii('x', kind)).toBe(PII_MASKS[kind]);
    }
    expect(() => maskPii(CANARY, 'ssn' as never)).toThrow('VALIDATION');
  });

  it('REQ-M0-062 : index aveugle déterministe, normalisé, propre au champ et à la clé', () => {
    const key = new Uint8Array(randomBytes(32));
    const bi = new BlindIndexer(key);
    const a = bi.compute('Éloïse  Synthétique', 'patient.name');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(bi.compute(' ELOISE synthetique', 'patient.name')).toBe(a);
    expect(bi.compute('Éloïse Synthétique', 'reporter.name')).not.toBe(a);
    expect(
      new BlindIndexer(new Uint8Array(randomBytes(32))).compute('Éloïse', 'patient.name'),
    ).not.toBe(bi.compute('Éloïse', 'patient.name'));
    expect(normalizeForBlindIndex('  À  b ')).toBe('a b');
    expect(() => new BlindIndexer(new Uint8Array(8))).toThrow(RangeError);
    expect(() => bi.compute('x', 'champ invalide !')).toThrow(RangeError);
  });

  it('enveloppes JSON `{$enc, kid}` aux chemins PII, sans texte clair', async () => {
    const { encryption } = inMemorySecurity();
    const sealer = new EnvelopePiiJsonSealer(encryption);
    const s = scope();
    const doc = { status: 'draft', patient: { initials: CANARY, age: 42 }, list: [1] };
    const sealed = (await sealer.seal(s, doc, ['$.patient.initials', 'absent.path'])) as {
      patient: { initials: unknown; age: number };
      status: string;
    };
    expect(JSON.stringify(sealed)).not.toContain(CANARY);
    expect(isPiiEnvelope(sealed.patient.initials)).toBe(true);
    expect(sealed.patient.age).toBe(42);
    expect(doc.patient.initials).toBe(CANARY); // copie : l'original n'est pas modifié
    // Idempotent : une enveloppe n'est pas rechiffrée.
    expect(await sealer.seal(s, sealed as never, ['$.patient.initials'])).toEqual(sealed);
    expect(await sealer.open(s, sealed.patient.initials as { $enc: string; kid: string })).toBe(
      CANARY,
    );
    expect(await sealer.seal(s, null, ['a'])).toBeNull();
    expect(await sealer.seal(s, doc, [])).toBe(doc);
    expect(MASKED_VALUE).toBe('«masqué»');
  });
});
