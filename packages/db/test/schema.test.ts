// Schéma core.prisma : validation Prisma, migration 0001_core sur base vierge, absence de dérive.
// REQ-M0-002 (traçabilité CI), REQ-M0-021 (intégrité du modèle d'audit).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  PKG_DIR,
  connect,
  createScratchDb,
  hasDatabase,
  migrateDeploy,
  prisma,
  type ScratchDb,
} from './helpers.js';

const schemaSource = readFileSync(path.join(PKG_DIR, 'schema', 'core.prisma'), 'utf8');

describe('core.prisma (statique)', () => {
  it('contient core.prisma et seulement des fichiers de modules préfixés m<n> ou ai (03 §8.1, IA-01 §5.2)', () => {
    const files = readdirSync(path.join(PKG_DIR, 'schema')).sort();
    expect(files).toContain('core.prisma');
    for (const f of files.filter((n) => n !== 'core.prisma')) {
      expect(f, f).toMatch(/^(m\d[\w-]*|ai)\.prisma$/);
    }
  });

  it('déclare 54 modèles et 42 énumérations (M0 §5.2 + NumberSequence)', () => {
    expect(schemaSource.match(/^model \w+ \{/gm)).toHaveLength(54);
    expect(schemaSource.match(/^enum \w+ \{/gm)).toHaveLength(42);
  });

  it('stocke tous les horodatages DateTime en timestamptz(6) ou date', () => {
    const dateTimeLines = schemaSource.split('\n').filter((l) => /^\s+\w+\s+DateTime\??\s/.test(l));
    expect(dateTimeLines.length).toBeGreaterThan(50);
    for (const line of dateTimeLines) {
      expect(line, line).toMatch(/@db\.(Timestamptz\(6\)|Date)/);
    }
  });

  it('applique les décisions de 04 §1 aux énumérations communes', () => {
    expect(schemaSource).toMatch(
      /enum SubmissionAuthority \{[^}]*HC_MHPD[^}]*HC_SHORTAGES[^}]*CAI[^}]*\}/,
    );
    const block = (name: string): string =>
      schemaSource.match(new RegExp(`enum ${name} \\{[^}]*\\}`))![0];
    expect(block('SubmissionAuthority')).not.toContain('HC_OSIP');
    expect(block('SubmissionChannel')).not.toContain('CESG_WEBTRADER');
    expect(block('SubmissionChannel')).toContain('CESG_USP');
    expect(schemaSource).toMatch(/enum SignatureMeaning \{[^}]*acknowledged[^}]*witnessed[^}]*\}/);
    expect(schemaSource).toMatch(/enum PartnerType \{[^}]*it_vendor[^}]*\}/);
    expect(schemaSource).toMatch(/enum RegulatoryRole \{[^}]*qhp[^}]*\}/);
    expect(schemaSource).toMatch(/enum SubmissionStatus \{/);
  });

  it('commence par 0001_core ; les migrations des lots suivent `<horodatage>_m<n>|ia_<lot>_<slug>`', () => {
    const dirs = readdirSync(path.join(PKG_DIR, 'migrations'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(dirs[0]).toBe('0001_core');
    for (const d of dirs.slice(1))
      expect(d, d).toMatch(/^\d{14}_(m\d_\d{2}[a-z]?|ia_(\d{2}|l\d))_[a-z0-9_]+$/);
    expect(dirs).toContain('20261129020000_m0_24_signed_version_immutable');
  });
});

describe.skipIf(!hasDatabase)('core.prisma (PostgreSQL)', () => {
  let db: ScratchDb;
  let shadow: ScratchDb;
  let client: pg.Client;

  beforeAll(async () => {
    db = await createScratchDb('schema');
    shadow = await createScratchDb('shadow');
  });

  afterAll(async () => {
    await client?.end();
    await db?.drop();
    await shadow?.drop();
  });

  it('prisma validate est vert', async () => {
    const { stdout } = await prisma(['validate'], db.url);
    expect(stdout).toMatch(/(is|are) valid/);
  });

  it('migrate deploy applique 0001_core sur une base vierge', async () => {
    const out = await migrateDeploy(db.url);
    expect(out).toMatch(/successfully applied|No pending migrations/);
    client = await connect(db.url);
    const { rows } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`,
    );
    // Tables de core.prisma seulement (les modules ajoutent les leurs par leurs migrations).
    const coreTables = [...schemaSource.matchAll(/@@map\("(\w+)"\)/g)].map((m) => m[1]!);
    expect(coreTables).toHaveLength(54);
    const present = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`,
    );
    const names = new Set(present.rows.map((r) => r.table_name));
    expect(coreTables.filter((t) => !names.has(t))).toEqual([]);
    expect(Number(rows[0]!.n)).toBeGreaterThanOrEqual(54);
    const ext = await client.query<{ extname: string }>(
      `SELECT extname FROM pg_extension ORDER BY extname`,
    );
    expect(ext.rows.map((r) => r.extname)).toEqual(
      expect.arrayContaining(['citext', 'pg_trgm', 'pgcrypto', 'unaccent']),
    );
  });

  it('un second migrate deploy ne fait rien', async () => {
    expect(await migrateDeploy(db.url)).toMatch(/No pending migrations/);
  });

  it('aucune dérive entre les migrations et le schéma déclaré (prisma migrate diff)', async () => {
    const { stdout } = await prisma(
      [
        'migrate',
        'diff',
        '--from-migrations',
        'migrations',
        '--to-schema-datamodel',
        'schema',
        '--shadow-database-url',
        shadow.url,
        '--script',
      ],
      db.url,
    );
    // Seules différences tolérées : les clés étrangères inter-modules « *_xfk » déclarées en SQL
    // par les migrations des modules (aucune relation Prisma vers core.prisma, 03 §8.1).
    const drift = stdout
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '' && !l.startsWith('--'))
      .filter((l) => !/^ALTER TABLE "\w+" DROP CONSTRAINT "\w+_xfk";$/.test(l));
    expect(drift).toEqual([]);
  });

  it('crée le rôle applicatif biovigil_app sans droit sur _prisma_migrations', async () => {
    const { rows } = await client.query<{ ok: boolean }>(
      `SELECT has_table_privilege('biovigil_app', '_prisma_migrations', 'SELECT') AS ok`,
    );
    expect(rows[0]!.ok).toBe(false);
    const ins = await client.query<{ ok: boolean }>(
      `SELECT has_table_privilege('biovigil_app', 'products', 'INSERT') AS ok`,
    );
    expect(ins.rows[0]!.ok).toBe(true);
  });

  it('recherche plein texte FR sans accents et EN (colonnes générées)', async () => {
    await client.query(
      `INSERT INTO search_entries (id, source_module, source_type, source_id, title, body, language,
         product_ids, dins, confidentiality, required_permission, url_path, updated_at)
       VALUES ('019acb00-0000-7000-9000-000000000001', 'm0', 'document', '019acb00-0000-7000-9000-000000000002',
         'Procédure de déclaration des réactions indésirables', 'Médicaments génériques synthétiques', 'fr',
         '{}', '{99000001}', 'internal', 'core.document.read', '/documents/x', now())`,
    );
    const fr = await client.query(
      `SELECT 1 FROM search_entries WHERE tsv_fr @@ plainto_tsquery('biovigil_fr', 'medicament reaction')`,
    );
    expect(fr.rowCount).toBe(1);
    const en = await client.query(
      `SELECT 1 FROM search_entries WHERE tsv_en @@ plainto_tsquery('biovigil_en', 'generiques')`,
    );
    expect(en.rowCount).toBe(1);
    const trgm = await client.query(
      `SELECT 1 FROM search_entries WHERE title % 'Procedure de declaration'`,
    );
    expect(trgm.rowCount).toBe(1);
    const din = await client.query(`SELECT 1 FROM search_entries WHERE dins @> ARRAY['99000001']`);
    expect(din.rowCount).toBe(1);
  });
});
