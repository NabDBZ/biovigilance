// M6-07 — arborescence, nommage et déterminisme du paquet (REQ-M6-013, REQ-M6-017 C05, A08).
import { describe, expect, it } from 'vitest';
import { buildTarGz, digests } from '../src/assembler/index.js';
import {
  normalizeFileName,
  planPackageTree,
  transactionRoot,
  treeManifest,
} from '../src/assembler/tree.js';

const enc = (s: string) => new TextEncoder().encode(s);
const inputs = [
  { sourceId: 'a', name: 'Lettre d’accompagnement', mime: 'application/pdf', bytes: enc('%PDF a') },
  { sourceId: 'b', name: 'Lettre d’accompagnement', mime: 'application/pdf', bytes: enc('%PDF b') },
  { sourceId: 'rt', name: 'rt-p123456.xml', mime: 'application/xml', bytes: enc('<x/>') },
];

describe('arborescence du paquet', () => {
  it('@REQ-M6-013 dossier de premier niveau ; séquence seulement en eCTD', () => {
    expect(transactionRoot('p123456', 'non_ectd')).toBe('p123456');
    expect(transactionRoot('e123456', 'ectd', '0003')).toBe('e123456/0003');
    expect(() => transactionRoot('e123456', 'ectd')).toThrow();
  });

  it('@REQ-M6-017 noms normalisés en minuscules et uniques', () => {
    expect(normalizeFileName('Rapport FINAL.PDF', 'application/pdf')).toBe('rapport-final.pdf');
    expect(normalizeFileName('Été', 'application/pdf')).toBe('ete.pdf');
    const tree = planPackageTree('p123456', 'non_ectd', undefined, inputs);
    expect(tree.map((e) => e.path)).toEqual([
      'p123456/lettre-d-accompagnement-2.pdf',
      'p123456/lettre-d-accompagnement.pdf',
      'p123456/rt-p123456.xml',
    ]);
    expect(
      planPackageTree('e1', 'ectd', '0000', [{ ...inputs[0]!, folder: 'm1/../ca' }])[0]!.path,
    ).toBe('e1/0000/m1/ca/lettre-d-accompagnement.pdf');
  });

  it('@REQ-M6-037 déterministe : même entrée = même manifeste = même archive', () => {
    const a = planPackageTree('p123456', 'non_ectd', undefined, inputs);
    const b = planPackageTree('p123456', 'non_ectd', undefined, inputs);
    expect(treeManifest(a)).toEqual(treeManifest(b));
    expect(digests(buildTarGz(a)).sha256).toBe(digests(buildTarGz(b)).sha256);
    expect(treeManifest(a)[0]).toMatchObject({
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      md5: expect.stringMatching(/^[0-9a-f]{32}$/),
    });
  });
});
