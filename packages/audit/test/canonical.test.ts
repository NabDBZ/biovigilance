import { describe, expect, it } from 'vitest';
import { computeAuditHash as mockHash } from '@biovigil/testing';
import { canonicalize, computeAuditHash, sha256Hex } from '../src/record/canonical.js';

describe('Forme canonique JCS (RFC 8785) et SHA-256', () => {
  it('trie les clés par unités UTF-16, sans espace, nombres ECMAScript', () => {
    expect(canonicalize({ b: 1, a: [true, null, 'x'], c: { z: 1e21, y: -0, x: 0.1 + 0.2 } })).toBe(
      '{"a":[true,null,"x"],"b":1,"c":{"x":0.30000000000000004,"y":0,"z":1e+21}}',
    );
    // Exemple de tri RFC 8785 §3.2.3 (unités UTF-16 : U+20AC < U+D83D U+DE00 < U+FB33).
    const euro = String.fromCharCode(0x20ac);
    const smile = String.fromCharCode(0xd83d, 0xde00);
    const dalet = String.fromCharCode(0xfb33);
    expect(canonicalize({ [dalet]: 1, [euro]: 2, [smile]: 3, '1': 4, a: 5 })).toBe(
      `{"1":4,"a":5,"${euro}":2,"${smile}":3,"${dalet}":1}`,
    );
    expect(canonicalize({ u: undefined as never, s: 'é\n"' })).toBe('{"s":"é\\n\\""}');
    expect(canonicalize(undefined)).toBe('null');
    expect(() => canonicalize(Number.NaN)).toThrow(TypeError);
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('REQ-M0-022 : même hachage que le simulacre de @biovigil/testing (même contrat)', () => {
    const e = {
      seq: 42n,
      at: '2026-11-28T12:00:00.123Z',
      actorType: 'user' as const,
      actorId: '0190b000-0000-7000-8000-000000000001',
      onBehalfOfId: null,
      action: 'update' as const,
      module: 'm0' as const,
      entityType: 'presentation',
      entityId: '0190b000-0000-7000-8000-000000000002',
      before: { marketedOn: '2027-01-01' },
      after: { marketedOn: '2027-02-01', patient: { $enc: 'AAAA', kid: 'k' } },
      changedPaths: ['marketedOn'],
      reason: 'Correction synthétique',
      approvedBy: null,
      correlationId: 'corr-1',
      prevHash: 'a'.repeat(64),
    };
    const h = computeAuditHash(e);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(mockHash(e as never));
    expect(computeAuditHash({ ...e, reason: 'autre' })).not.toBe(h);
    expect(computeAuditHash({ ...e, prevHash: 'b'.repeat(64) })).not.toBe(h);
  });

  it('REQ-M0-022 : forme 2 (0.3.0) — metadata hachées, même hachage que le simulacre', () => {
    const e = {
      seq: 7n,
      at: '2026-11-29T12:00:00.000Z',
      actorType: 'system' as const,
      actorId: '0190b000-0000-7000-8000-000000000001',
      onBehalfOfId: null,
      action: 'verify_chain' as const,
      module: 'm0' as const,
      entityType: 'audit_chain',
      entityId: '0190b000-0000-7000-8000-000000000003',
      before: null,
      after: null,
      changedPaths: [],
      reason: null,
      approvedBy: null,
      correlationId: 'corr-2',
      prevHash: 'c'.repeat(64),
      schemaVersion: 2,
      metadata: { fromSeq: '1', toSeq: '6', ok: true },
    };
    const h = computeAuditHash(e);
    expect(h).toBe(mockHash(e as never));
    // Une métadonnée modifiée, retirée, ou un retour à la forme 1 change le hachage.
    expect(computeAuditHash({ ...e, metadata: { ...e.metadata, ok: false } })).not.toBe(h);
    expect(computeAuditHash({ ...e, metadata: null })).not.toBe(h);
    expect(computeAuditHash({ ...e, schemaVersion: 1 })).not.toBe(h);
    // Forme 1 : les métadonnées ne sont pas couvertes (elles étaient sous `after.$metadata`).
    expect(computeAuditHash({ ...e, schemaVersion: 1, metadata: { x: 1 } })).toBe(
      computeAuditHash({ ...e, schemaVersion: 1, metadata: null }),
    );
  });
});
