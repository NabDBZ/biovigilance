// M6-10 — séquence eCTD importée (REQ-M6-013, REQ-M6-018 à confirmer sous flag, REQ-M6-010).
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildZip } from '../src/assembler/index.js';
import {
  ECTD_CATALOGUE,
  extractZip,
  sequenceOf,
  validateEctdSequence,
} from '../src/validation/ectd/index.js';
import type { PackageTree } from '../src/validation/tree.js';

const enc = (s: string) => new TextEncoder().encode(s);
const index = enc('<synthetic-index/>');
const md5 = createHash('md5').update(index).digest('hex');
function seq(files: Record<string, Uint8Array>): PackageTree {
  return {
    topLevelFolder: 'e123456',
    files: Object.entries(files).map(([path, bytes]) => ({ path, size: bytes.length, bytes })),
  };
}
const valid = {
  'e123456/0003/index.xml': index,
  'e123456/0003/index-md5.txt': enc(`${md5}\n`),
  'e123456/0003/m1/ca/lettre.pdf': enc('%PDF'),
};
const r = (t: PackageTree, o: Partial<Parameters<typeof validateEctdSequence>[1]> = {}) =>
  validateEctdSequence(t, { dossierCode: 'e123456', expectedSequence: '0003', ...o }).map(
    (f) => `${f.ruleCode}:${f.severity}`,
  );

describe('séquence eCTD', () => {
  it('@REQ-M6-013 séquence conforme : aucun constat', () => {
    expect(sequenceOf(seq(valid))).toBe('0003');
    expect(r(seq(valid))).toEqual([]);
  });

  it('@REQ-M6-010 séquence inattendue ; @REQ-M6-013 hors dossier de premier niveau', () => {
    expect(r(seq(valid), { expectedSequence: '0004' })).toEqual(['BV-SEQ-01:error']);
    expect(r(seq({ ...valid, 'autre/0003/a.pdf': enc('x') }))).toContain('BV-ECTD-TLF:error');
    expect(r(seq({ 'e123456/0003/a.pdf': enc('x'), 'e123456/0004/b.pdf': enc('y') }))).toContain(
      'BV-SEQ-01:error',
    );
  });

  it('@REQ-M6-018 règles à confirmer : avertissements sans flag, erreurs avec flag', () => {
    const t = seq({ 'e123456/0003/a.pdf': enc('x') });
    expect(r(t)).toEqual(['ECTD-INDEX:warning', 'ECTD-MD5:warning', 'ECTD-M1CA:warning']);
    expect(r(t, { rulesConfirmed: true })).toEqual([
      'ECTD-INDEX:error',
      'ECTD-MD5:error',
      'ECTD-M1CA:error',
    ]);
    expect(r(seq({ ...valid, 'e123456/0003/index-md5.txt': enc('0'.repeat(32)) }))).toEqual([
      'ECTD-MD5:warning',
    ]);
    expect(ECTD_CATALOGUE.filter((c) => c.status === 'to_confirm').map((c) => c.code)).toEqual([
      'ECTD-INDEX',
      'ECTD-MD5',
      'ECTD-M1CA',
    ]);
  });

  it('lecture du ZIP de la séquence (stocké et deflate) ; chemin dangereux refusé', () => {
    const zip = buildZip(Object.entries(valid).map(([path, bytes]) => ({ path, bytes })));
    const files = extractZip(zip);
    expect(files.map((f) => f.path)).toEqual(Object.keys(valid).sort());
    expect(Buffer.from(files.find((f) => f.path.endsWith('index.xml'))!.bytes).toString()).toBe(
      '<synthetic-index/>',
    );
    expect(() => extractZip(buildZip([{ path: '../x', bytes: enc('x') }]))).toThrow();
    expect(() => extractZip(enc('pas un zip'))).toThrow();
  });
});
