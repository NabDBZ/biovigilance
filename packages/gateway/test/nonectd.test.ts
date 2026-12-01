// M6-08 — règles non-eCTD v5.3 (REQ-M6-017) sur des paquets de référence invalides et valides.
import { describe, expect, it } from 'vitest';
import { MB, NONECTD_V5_3_CATALOGUE, validateNonEctd } from '../src/validation/nonectd/index.js';
import type { PackageTree } from '../src/validation/tree.js';

const tree = (files: [string, number][], folders?: string[]): PackageTree => ({
  topLevelFolder: 'p123456',
  files: files.map(([path, size]) => ({ path, size })),
  ...(folders ? { folders } : {}),
});
const at = (t: PackageTree, o = {}) =>
  validateNonEctd(t, o).map((f) => `${f.ruleCode}:${f.severity}`);

describe('non-eCTD v5.3', () => {
  it('@REQ-M6-017 paquet de référence valide : aucun constat', () => {
    expect(
      at(
        tree([
          ['p123456/lettre.pdf', 1000],
          ['p123456/rt-p123456.xml', 200],
        ]),
      ),
    ).toEqual([]);
  });

  it('@REQ-M6-017 PDF de 210 Mo et nom de 70 caractères : A03b et C05 en erreur', () => {
    const long = `${'a'.repeat(66)}.pdf`;
    const r = at(
      tree([
        ['p123456/rapport.pdf', 210 * MB],
        [`p123456/${long}`, 10],
      ]),
    );
    expect(r).toEqual(expect.arrayContaining(['NONECTD-A03b:error', 'NONECTD-C05:error']));
  });

  it('@REQ-M6-017 A03 : 150 à 200 Mo en avertissement, 200 Mo exactement toléré', () => {
    expect(at(tree([['p123456/a.pdf', 150 * MB]]))).toEqual(['NONECTD-A03a:warning']);
    expect(at(tree([['p123456/a.pdf', 200 * MB]]))).toEqual(['NONECTD-A03a:warning']);
    expect(at(tree([['p123456/a.pdf', 200 * MB + 1]]))).toEqual(['NONECTD-A03b:error']);
    expect(at(tree([['p123456/a.pdf', 150 * MB - 1]]))).toEqual([]);
  });

  it('@REQ-M6-017 C05 : dossier de séquence interdit, chemin > 200', () => {
    expect(at(tree([['p123456/0000/a.pdf', 1]]))).toEqual(['NONECTD-C05:error']);
    const deep = `p123456/${'d/'.repeat(100)}a.pdf`;
    expect(at(tree([[deep, 1]]))).toEqual(['NONECTD-C05:error']);
  });

  it('@REQ-M6-017 A01 dossier vide ; A08 majuscules, extension à confirmer puis refusée ; I10 deux RT', () => {
    expect(at(tree([['p123456/a.pdf', 1]], ['p123456/vide', 'p123456']))).toEqual([
      'NONECTD-A01:error',
    ]);
    expect(at(tree([['p123456/a.PDF', 1]]))).toEqual(['NONECTD-A08:error']);
    expect(at(tree([['p123456/sans-extension', 1]]))).toEqual(['NONECTD-A08:error']);
    expect(at(tree([['p123456/a.docx', 1]]))).toEqual(['NONECTD-A08:warning']);
    expect(at(tree([['p123456/a.docx', 1]]), { extensionsConfirmed: true })).toEqual([
      'NONECTD-A08:error',
    ]);
    expect(
      at(tree([['p123456/a.docx', 1]]), { extensionsConfirmed: true, allowedExtensions: ['docx'] }),
    ).toEqual([]);
    expect(
      at(
        tree([
          ['p123456/rt-a.xml', 1],
          ['p123456/rt-b.xml', 1],
        ]),
      ),
    ).toEqual(['NONECTD-I10:error']);
  });

  it('catalogue versionné : chaque règle cite sa source', () => {
    expect(NONECTD_V5_3_CATALOGUE.every((r) => r.source.includes('v5.3'))).toBe(true);
  });
});
