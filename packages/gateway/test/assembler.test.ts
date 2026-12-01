// Archives déterministes du paquet (sous-ensemble M6-07, pour M6-15) : même entrée = même
// condensé ; dossier de premier niveau ; chemins ≤ 200 et noms ≤ 64 (REQ-M6-013, REQ-M6-017).
import { gunzipSync, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  buildTarGz,
  buildZip,
  checkPaths,
  crc32,
  digests,
  listZip,
} from '../src/assembler/index.js';

const enc = (s: string) => new TextEncoder().encode(s);
const entries = [
  { path: 'p123456/lettre.pdf', bytes: enc('%PDF-1.7 SYNTH lettre') },
  { path: 'p123456/a/rapport.pdf', bytes: enc('%PDF-1.7 SYNTH rapport '.repeat(50)) },
];

describe('assembleur (archives déterministes)', () => {
  it('@REQ-M6-013 ZIP : déterministe, entrées triées, CRC et contenu exacts', () => {
    const a = buildZip(entries);
    const b = buildZip([...entries].reverse());
    expect(digests(a).sha256).toBe(digests(b).sha256);
    const list = listZip(a);
    expect(list.map((e) => e.path)).toEqual(['p123456/a/rapport.pdf', 'p123456/lettre.pdf']);
    expect(list[0]!.crc32).toBe(crc32(entries[1]!.bytes));
    // Première entrée : compressée (deflate) et restituée à l'identique.
    const nameLen = a.readUInt16LE(26);
    const size = a.readUInt32LE(18);
    const data = a.subarray(30 + nameLen, 30 + nameLen + size);
    expect(inflateRawSync(data).equals(Buffer.from(entries[1]!.bytes))).toBe(true);
    expect(crc32(enc('123456789'))).toBe(0xcbf43926);
  });

  it('tar.gz : déterministe, répertoires explicites, noms ustar', () => {
    const a = buildTarGz(entries);
    expect(digests(a).sha256).toBe(digests(buildTarGz([...entries].reverse())).sha256);
    const tar = gunzipSync(a);
    const names: string[] = [];
    for (let p = 0; p + 512 <= tar.length; ) {
      const name = tar
        .subarray(p, p + 100)
        .toString('utf8')
        .replace(/\0.*$/s, '');
      if (!name) break;
      names.push(name);
      const size = parseInt(tar.subarray(p + 124, p + 135).toString('ascii'), 8);
      p += 512 + Math.ceil(size / 512) * 512;
    }
    expect(names).toEqual([
      'p123456/',
      'p123456/a/',
      'p123456/a/rapport.pdf',
      'p123456/lettre.pdf',
    ]);
  });

  it('@REQ-M6-017 contrôles C05 : chemin > 200, nom > 64 (non-eCTD), dossier de premier niveau', () => {
    const long = [
      { path: `p123456/${'n'.repeat(70)}.pdf`, bytes: enc('x') },
      { path: `p123456/${'d/'.repeat(100)}x.pdf`, bytes: enc('x') },
      { path: 'autre/x.pdf', bytes: enc('x') },
    ];
    const f = checkPaths(long, 'p123456', 'non_ectd');
    expect(f.map((x) => [x.ruleCode, x.messageKey])).toEqual([
      ['NONECTD-C05', 'm6.findings.file_name_too_long'],
      ['NONECTD-C05', 'm6.findings.path_too_long'],
      ['BV-TLF-01', 'm6.findings.top_level_folder'],
    ]);
    expect(checkPaths(long.slice(0, 1), 'p123456', 'ectd')).toEqual([]);
  });
});
