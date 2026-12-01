// M1-13 : chargeur des fichiers ASCII MSSO (jeu SYNTHETIC — NOT MedDRA), import versionné,
// recherche LLT → PT → SOC en FR et en EN, hiérarchie, codage avec version. REQ-M1-020, REQ-M1-021.
import type { TxRequestContext, UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { createMeddraTestBed } from '../test-support/meddra.js';
import { MSSO_LAYOUTS, formatAsciiFile, parseAsciiFile } from './ascii-format.js';
import {
  buildVersionData,
  parseLanguageSet,
  fileSha256Hex,
  verifyChecksums,
} from './distribution.js';
import {
  SYNTH_MEDDRA_CODES as C,
  syntheticMeddraFiles,
  syntheticMeddraZip,
} from './fixtures/synthetic.js';
import { meddraVersionEntityId } from './meddra.service.js';
import { InMemoryMeddraStore, normalizeTerm } from './store.js';
import { readZip, writeZip } from './zip.js';

const SIG = '019acb00-0000-7000-9000-0000000f0001' as UUID;

async function activate(t: ReturnType<typeof createMeddraTestBed>, version: string) {
  await t.core.transactions.run(t.as('pv_head'), (tctx: TxRequestContext) =>
    t.meddraStore.activate(tctx, version, SIG, '2026-10-01T12:00:00.000Z' as never),
  );
}

describe('M1-13 format ASCII MSSO', () => {
  it('analyse une ligne `$` (séparateur final facultatif, CRLF) et refuse un nombre de champs erroné', () => {
    expect(parseAsciiFile('19999701$19999001\r\n\n', MSSO_LAYOUTS.hltPt)).toHaveLength(1);
    expect(() =>
      parseAsciiFile('19999701$19999001$\n19999701$19999001$19999002$\n', MSSO_LAYOUTS.hltPt),
    ).toThrow(
      expect.objectContaining({
        code: 'VALIDATION',
        details: expect.objectContaining({ line: 2 }),
      }),
    );
    expect(parseAsciiFile('19999701$19999001\n', MSSO_LAYOUTS.hltPt)).toEqual([
      { hlt_code: '19999701', pt_code: '19999001' },
    ]);
    const text = formatAsciiFile(MSSO_LAYOUTS.hltPt, [
      { hlt_code: '19999701', pt_code: '19999001' },
    ]);
    expect(text).toBe('19999701$19999001$\n');
  });

  it('jeu synthétique : codes 19999xxx uniquement, libellés SYNTH, aucune donnée MedDRA réelle', () => {
    for (const v of ['29.1', '30.0'] as const) {
      for (const lang of ['en', 'fr'] as const) {
        for (const [name, bytes] of syntheticMeddraFiles(v, lang)) {
          const text = new TextDecoder().decode(bytes);
          for (const code of text.match(/\d{8}/g) ?? []) expect(code, name).toMatch(/^19999\d{3}$/);
          if (name === 'llt.asc' || name === 'pt.asc') {
            for (const line of text.trim().split('\n'))
              expect(line.split('$')[1]).toMatch(/^synth /i);
          }
        }
      }
    }
  });

  it('construit la hiérarchie multiaxiale et le chemin primaire ; fusionne EN et FR', () => {
    const en = parseLanguageSet('en', syntheticMeddraFiles('29.1', 'en'), '29.1');
    const fr = parseLanguageSet('fr', syntheticMeddraFiles('29.1', 'fr'), '29.1');
    const { data, report } = buildVersionData('29.1', en, fr);
    expect(report.counts).toEqual({
      llt: 11,
      lltNonCurrent: 1,
      pt: 5,
      hlt: 4,
      hlgt: 4,
      soc: 3,
      hierarchyPaths: 6,
    });
    expect(report.languages).toEqual(['en', 'fr']);
    expect(report.files).toHaveLength(18);
    const headache = data.hierarchy.filter((h) => h.ptCode === C.ptHeadache);
    expect(headache).toHaveLength(2);
    expect(headache.find((h) => h.primary)?.socCode).toBe(C.socNervous);
    expect(data.llts.find((l) => l.code === C.lltHeadPain)).toMatchObject({
      nameEn: 'SYNTH Head pain',
      nameFr: 'Synth mal de tête',
      current: true,
    });
  });

  it('refuse une version incohérente avec meddra_release.asc, un LLT orphelin, un FR aux codes inconnus', () => {
    expect(() => parseLanguageSet('en', syntheticMeddraFiles('29.1', 'en'), '30.0')).toThrow(
      expect.objectContaining({ i18nKey: 'm1.errors.meddra_release_mismatch' }),
    );
    const files = syntheticMeddraFiles('29.1', 'en');
    const llt = new TextDecoder().decode(files.get('llt.asc'));
    files.set(
      'llt.asc',
      new TextEncoder().encode(`${llt}19999199$SYNTH Orphan$19999099$$$$$$$Y$$\n`),
    );
    expect(() => buildVersionData('29.1', parseLanguageSet('en', files, '29.1'))).toThrow(
      expect.objectContaining({ i18nKey: 'm1.errors.meddra_llt_orphan' }),
    );
    const frFiles = syntheticMeddraFiles('30.0', 'fr');
    frFiles.delete('meddra_release.asc');
    expect(() =>
      buildVersionData(
        '29.1',
        parseLanguageSet('en', syntheticMeddraFiles('29.1', 'en'), '29.1'),
        parseLanguageSet('fr', frFiles, '29.1'),
      ),
    ).toThrow(expect.objectContaining({ code: 'VALIDATION' }));
    const missing = syntheticMeddraFiles('29.1', 'en');
    missing.delete('soc.asc');
    expect(() => parseLanguageSet('en', missing, '29.1')).toThrow(
      expect.objectContaining({ i18nKey: 'm1.errors.meddra_file_missing' }),
    );
  });

  it('contrôle des sommes : SHA-256 calculée par fichier, somme attendue différente refusée', () => {
    const files = syntheticMeddraFiles('29.1', 'en');
    const set = parseLanguageSet('en', files, '29.1');
    const llt = set.checksums.find((c) => c.file === 'llt.asc');
    expect(llt?.sha256).toBe(fileSha256Hex(files.get('llt.asc') as Uint8Array));
    expect(() => verifyChecksums(set.checksums, { 'en/llt.asc': llt?.sha256 ?? '' })).not.toThrow();
    expect(() => verifyChecksums(set.checksums, { 'en/llt.asc': '0'.repeat(64) })).toThrow(
      expect.objectContaining({ i18nKey: 'm1.errors.meddra_checksum_mismatch' }),
    );
  });

  it('ZIP : aller-retour, deflate et contrôle CRC', async () => {
    const { deflateRawSync } = await import('node:zlib');
    const zip = syntheticMeddraZip('29.1', 'en');
    const files = readZip(zip);
    expect([...files.keys()].sort()).toContain('llt.asc');
    const corrupted = new Uint8Array(zip);
    const at = Buffer.from(zip).indexOf('19999001');
    corrupted[at] = 0x38;
    expect(() => readZip(corrupted)).toThrow(
      expect.objectContaining({ i18nKey: 'm1.errors.meddra_zip_crc' }),
    );
    // Entrée « deflate » (méthode 8) fabriquée à partir d'une entrée « stored ».
    const data = new TextEncoder().encode('19999701$19999001$\n'.repeat(50));
    const stored = Buffer.from(writeZip(new Map([['hlt_pt.asc', data]])));
    const comp = deflateRawSync(data);
    const nameLen = 'hlt_pt.asc'.length;
    const local = Buffer.concat([stored.subarray(0, 30 + nameLen), comp]);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(comp.length, 18);
    const central = Buffer.from(stored.subarray(30 + nameLen + data.length, stored.length - 22));
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(comp.length, 20);
    const end = Buffer.from(stored.subarray(stored.length - 22));
    end.writeUInt32LE(central.length, 12);
    end.writeUInt32LE(local.length, 16);
    const deflated = readZip(new Uint8Array(Buffer.concat([local, central, end])));
    expect(new TextDecoder().decode(deflated.get('hlt_pt.asc'))).toBe(
      new TextDecoder().decode(data),
    );
    expect(() => readZip(new Uint8Array(10))).toThrow(
      expect.objectContaining({ i18nKey: 'm1.errors.meddra_zip_invalid' }),
    );
  });
});

describe('M1-13 import versionné et recherche', () => {
  it('admin_system charge une version (ZIP EN + FR) : non active, auditée, sommes enregistrées', async () => {
    const t = createMeddraTestBed();
    const { version, report } = await t.loadSynthetic('29.1');
    expect(version).toMatchObject({ version: '29.1', languages: ['en', 'fr'], active: false });
    expect(version.filesSha256).toHaveLength(18);
    expect(report.warnings).toEqual([]);
    const ev = t.core.audit.all().find((e) => e.entityId === meddraVersionEntityId('29.1'));
    expect(ev).toMatchObject({ action: 'create', entityType: 'meddra_version' });
    // Une version déjà chargée est refusée ; l'ancienne active reste active (M1-14).
    await expect(t.loadSynthetic('29.1')).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(t.meddra.activeVersion()).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('seul admin_system charge ; pv_specialist lit ; un employé ne lit pas', async () => {
    const t = createMeddraTestBed();
    await expect(
      t.meddra.loadVersion(t.as('pv_specialist'), {
        version: '29.1',
        releasedAt: '2026-09-01',
        fileIds: t.uploadSynthetic('29.1'),
        languages: ['en', 'fr'],
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await t.loadSynthetic('29.1');
    await expect(
      t.meddra.search(t.as('employee'), { q: 'synth', version: '29.1' }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(await t.meddra.listVersions(t.as('pv_specialist'))).toHaveLength(1);
  });

  it('un chargement en échec ne laisse aucune trace (annulation de la transaction)', async () => {
    const t = createMeddraTestBed();
    t.meddra.addLoadListener({
      onVersionLoaded: async () => {
        throw new Error('SYNTH échec');
      },
    });
    await expect(t.loadSynthetic('29.1')).rejects.toThrow('SYNTH échec');
    expect(await t.meddraStore.listVersions()).toEqual([]);
  });

  it('recherche LLT → PT → SOC primaire en anglais et en français (casse et accents ignorés)', async () => {
    const t = createMeddraTestBed();
    await t.loadSynthetic('29.1');
    await activate(t, '29.1');
    const ctx = t.as('pv_specialist');
    const [hit] = await t.meddra.search(ctx, { q: 'head pain' });
    expect(hit).toEqual({
      version: '29.1',
      lltCode: C.lltHeadPain,
      lltName: 'SYNTH Head pain',
      current: true,
      ptCode: C.ptHeadache,
      ptName: 'SYNTH Headache',
      primarySocCode: C.socNervous,
      primarySocName: 'SYNTH Nervous system disorders (SOC)',
    });
    const fr = await t.meddra.search(ctx, { q: 'CEPHALEE', lang: 'fr' });
    expect(fr[0]).toMatchObject({
      lltCode: C.ptHeadache,
      lltName: 'Synth céphalée',
      ptName: 'Synth céphalée',
    });
    const somn = await t.meddra.search(ctx, { q: 'somnolence', lang: 'fr' });
    expect(somn.map((h) => h.lltCode)).toEqual([
      C.ptDrowsiness,
      C.lltFeelingDrowsy,
      C.lltOldDrowsy,
    ]);
    expect(somn.at(-1)?.current).toBe(false);
    expect(await t.meddra.search(ctx, { q: String(C.lltHepatitis) })).toHaveLength(1);
    expect(await t.meddra.search(ctx, { q: 'zzz inexistant' })).toEqual([]);
    expect(await t.meddra.search(ctx, { q: 'synth', limit: 3 })).toHaveLength(3);
    await expect(t.meddra.search(ctx, { q: 'synth', version: '30.0' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('hiérarchie multiaxiale (chemin primaire en premier) et codage avec version enregistrée', async () => {
    const t = createMeddraTestBed();
    await t.loadSynthetic('29.1');
    await activate(t, '29.1');
    const h = await t.meddra.hierarchy(t.as('medical_reviewer'), C.lltHeadPain, { lang: 'fr' });
    expect(h.paths).toHaveLength(2);
    expect(h.paths[0]).toMatchObject({ primary: true, soc: { code: C.socNervous } });
    expect(h.paths[0]?.hlt.name).toBe('Synth céphalées NCA (HLT)');
    expect(await t.meddra.code(C.lltSleepiness)).toEqual({
      meddraVersion: '29.1',
      lltCode: C.lltSleepiness,
      ptCode: C.ptDrowsiness,
      primarySocCode: C.socNervous,
      current: true,
    });
    await expect(t.meddra.code(C.lltOldDrowsy)).rejects.toMatchObject({
      details: { lltCode: C.lltOldDrowsy, version: '29.1' },
    });
    expect((await t.meddra.code(C.lltOldDrowsy, { allowNonCurrent: true })).current).toBe(false);
    await expect(t.meddra.code(19999999)).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('normalisation des termes', () => {
    expect(normalizeTerm('  Synth  Céphalée-NCA ')).toBe('synth cephalee nca');
  });
});

describe('M1-13 performance de la recherche', () => {
  it('recherche en moins de 300 ms sur 90 000 LLT synthétiques', async () => {
    const store = new InMemoryMeddraStore();
    const llts = Array.from({ length: 90_000 }, (_, i) => ({
      code: 19000000 + i,
      nameEn: `SYNTH term ${i} ${['alpha', 'beta', 'gamma', 'delta'][i % 4]} disorder`,
      nameFr: `Synth terme ${i} ${['alpha', 'bêta', 'gamma', 'delta'][i % 4]} trouble`,
      ptCode: 19999001,
      current: i % 10 !== 0,
    }));
    const tctx = { tx: {} } as TxRequestContext;
    await store.insertVersion(
      tctx,
      {
        version: '29.1',
        languages: ['en', 'fr'],
        releasedAt: '2026-09-01' as never,
        loadedAt: '2026-09-02T00:00:00.000Z' as never,
        filesSha256: [],
        active: false,
      },
      {
        llts,
        pts: [{ code: 19999001, nameEn: 'SYNTH Drowsiness', primarySoc: 19999901 }],
        hierarchy: [],
        termNames: [{ level: 'soc', code: 19999901, nameEn: 'SYNTH SOC' }],
      },
    );
    for (const [q, lang] of [
      ['beta disorder', 'en'],
      ['beta trouble', 'fr'],
      ['term 4242', 'en'],
    ] as const) {
      const start = performance.now();
      const hits = await store.searchLlts('29.1', q, lang, 20);
      expect(performance.now() - start).toBeLessThan(300);
      expect(hits.length).toBeGreaterThan(0);
    }
  });
});
