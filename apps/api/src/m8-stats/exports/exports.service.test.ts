// REQ-M8-002 REQ-M8-001 REQ-M8-010 : exports CSV, XLSX et PDF/A (petits nombres, audit, empreinte).
import { inflateRawSync } from 'node:zlib';
import { m8ExportResultSchema } from '@biovigil/contracts/m8';
import { describe, expect, it } from 'vitest';
import { createM8TestBed } from '../test-support/setup.js';
import { safeText, toCsv, toXlsx } from './formats.js';

const F = {
  from: '2027-01-01',
  to: '2027-02-28',
  asOf: '2027-03-01T05:00:00.000Z',
  granularity: 'month',
};
const req = (over: Record<string, unknown> = {}) => ({
  metrics: ['KPI-M8-002'],
  filters: F,
  format: 'csv',
  audience: 'external',
  locale: 'fr',
  ...over,
});
const text = (b: Uint8Array) => new TextDecoder().decode(b);

/** Lit les fichiers d'un ZIP produit par `zip` (entrées « deflate »). */
function unzip(zipBytes: Uint8Array): Record<string, string> {
  const b = Buffer.from(zipBytes);
  const out: Record<string, string> = {};
  let off = 0;
  while (b.readUInt32LE(off) === 0x04034b50) {
    const comp = b.readUInt32LE(off + 18);
    const nameLen = b.readUInt16LE(off + 26);
    const name = b.subarray(off + 30, off + 30 + nameLen).toString('utf8');
    const data = b.subarray(off + 30 + nameLen, off + 30 + nameLen + comp);
    out[name] = inflateRawSync(data).toString('utf8');
    off += 30 + nameLen + comp;
  }
  return out;
}

describe('REQ-M8-002 export externe : petits nombres masqués', () => {
  it('cellule sous le seuil « < 5 » et cellule complémentaire de la ventilation masquée', async () => {
    const t = createM8TestBed();
    const ra = t.as('regulatory_affairs');
    const r = await t.exports.create(ra, req());
    expect(m8ExportResultSchema.safeParse(r).success).toBe(true);
    expect(r.smallCellApplied).toBe(true);
    const file = await t.exports.download(ra, { id: r.exportId });
    const csv = text(file.bytes);
    const lines = csv.replace('﻿', '').trim().split('\r\n');
    const col = (l: string) => l.split(',');
    const serious = lines.filter((l) => col(l)[3] === 'serious');
    const nonSerious = lines.filter((l) => col(l)[3] === 'non_serious');
    // 3 cas graves en janvier : « < 5 » ; la cellule non grave du même mois est aussi masquée.
    expect(col(serious[0]!)[7]).toBe('< 5');
    expect(col(nonSerious[0]!)[7]).toBe('< 5');
    expect(csv).not.toMatch(/,3,/);
    expect(file.mime).toContain('text/csv');
  });

  it('une audience interne n’est pas masquée par défaut (valeurs exactes)', async () => {
    const t = createM8TestBed();
    const qa = t.as('qa');
    const r = await t.exports.create(qa, req({ audience: 'internal' }));
    expect(r.smallCellApplied).toBe(false);
    const csv = text((await t.exports.download(qa, { id: r.exportId })).bytes);
    expect(csv).toContain('KPI-M8-002');
    expect(csv).toContain(',serious,2027-01,2027-01-01,2027-01-31,3,');
  });

  it('permissions : externe réservé aux rôles autorisés ; direction jamais en interne', async () => {
    const t = createM8TestBed();
    await expect(t.exports.create(t.as('pv_specialist'), req())).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(
      t.exports.create(t.as('executive_reader'), req({ audience: 'internal' })),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      t.exports.create(t.as('employee'), req({ audience: 'internal' })),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('indicateur inconnu et requête invalide refusés', async () => {
    const t = createM8TestBed();
    const qa = t.as('qa');
    await expect(
      t.exports.create(qa, req({ metrics: ['KPI-M8-999'], audience: 'internal' })),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      t.exports.create(qa, req({ metrics: [], audience: 'internal' })),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});

describe('REQ-M8-010 export audité, conservé et revérifié', () => {
  it('audit de la création et du téléchargement, événement, empreinte', async () => {
    const t = createM8TestBed();
    const qa = t.as('qa');
    const r = await t.exports.create(
      qa,
      req({ audience: 'internal', format: 'xlsx', metrics: ['KPI-M8-001', 'KPI-M8-050'] }),
    );
    const file = await t.exports.download(qa, { id: r.exportId });
    expect(file.mime).toContain('spreadsheetml');
    const parts = unzip(file.bytes);
    expect(Object.keys(parts)).toContain('xl/worksheets/sheet1.xml');
    expect(parts['xl/worksheets/sheet1.xml']).toContain('KPI-M8-001');
    expect(t.core.events.published('stats.export.generated')).toHaveLength(1);
    const history = await t.core.audit.history(qa, {
      module: 'm8',
      type: 'export',
      id: r.exportId as never,
    });
    expect(history.map((h) => h.action)).toEqual(['export', 'export']);
    expect(history[1]!.metadata).toMatchObject({ access: 'download' });
    await expect(
      t.exports.download(t.as('pv_specialist'), { id: r.exportId }),
    ).resolves.toBeDefined();
    await expect(
      t.exports.download(qa, { id: '01900000-0000-7000-8000-000000000001' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('PDF/A par le service d’export de M0 (document généré)', async () => {
    const t = createM8TestBed();
    const qa = t.as('qa');
    const r = await t.exports.create(qa, req({ audience: 'internal', format: 'pdfa' }));
    expect(r.format).toBe('pdfa');
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('REQ-M8-001 : le fichier ne contient que des valeurs d’indicateurs', async () => {
    const t = createM8TestBed();
    const qa = t.as('qa');
    const r = await t.exports.create(
      qa,
      req({ audience: 'internal', metrics: ['KPI-M8-001', 'KPI-M8-004'] }),
    );
    const csv = text((await t.exports.download(qa, { id: r.exportId })).bytes);
    expect(csv).not.toMatch(/@|patient|SYNTH-PRES/i);
  });
});

describe('formats', () => {
  it('CSV : guillemets, virgules, retours et injection de formule neutralisée', () => {
    const bytes = toCsv({
      headers: ['a', '=b'],
      rows: [
        ['x,y', '=SUM(A1)'],
        ['"q"', '@cmd'],
        [1.5, null],
      ],
    });
    const s = text(bytes).replace('﻿', '');
    expect(s).toBe(`a,'=b\r\n"x,y",'=SUM(A1)\r\n"""q""",'@cmd\r\n1.5,\r\n`);
    expect(safeText('-1+2')).toBe("'-1+2");
    expect(safeText('normal')).toBe('normal');
  });

  it('XLSX : classeur valide avec nombres natifs, chaînes protégées et échappement XML', () => {
    const parts = unzip(toXlsx({ headers: ['v'], rows: [[3], ['a<b&c'], ['=1+1'], [true]] }));
    const sheet = parts['xl/worksheets/sheet1.xml']!;
    expect(sheet).toContain('<c r="A2"><v>3</v></c>');
    expect(sheet).toContain('a&lt;b&amp;c');
    expect(sheet).toContain('&apos;=1+1'.replace('&apos;', "'"));
    expect(sheet).toContain('t="b"');
    expect(parts['[Content_Types].xml']).toContain('worksheet+xml');
  });
});
