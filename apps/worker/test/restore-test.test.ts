/**
 * M0-52 — sauvegarde et restauration sur PostgreSQL local : scripts `infra/backup`, test de
 * restauration automatisé, vérification de la chaîne et rapport `TPL-CORE-RESTORE-TEST`.
 * REQ-M0-044, REQ-M0-045. Données synthétiques seulement.
 */
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RULE_CODE_REGISTRY } from '@biovigil/contracts';
import {
  RESTORE_TEST_RULE,
  dropRestoredDatabase,
  renderRestoreReport,
  runRestoreTest,
  type RestoreTestReport,
} from '../src/m0-core/restore-test/index.js';
import { TEST_DATABASE_URL, createMigratedDb } from './helpers.js';

const run = promisify(execFile);
const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../infra/backup');
const hasDb = Boolean(TEST_DATABASE_URL);

describe.skipIf(!hasDb)('M0-52 — sauvegarde et restauration', () => {
  let db: { url: string; drop: () => Promise<void> };
  let root: string;
  let pass: string;
  const suffix = randomBytes(4).toString('hex');

  beforeAll(async () => {
    db = await createMigratedDb('restore');
    root = await mkdtemp(path.join(os.tmpdir(), 'biovigil-backup-'));
    pass = path.join(root, 'passphrase');
    await writeFile(pass, randomBytes(32).toString('hex'), { mode: 0o600 });
  });

  afterAll(async () => {
    await dropRestoredDatabase(TEST_DATABASE_URL!, `biovigil_restore_${suffix}`).catch(
      () => undefined,
    );
    await db?.drop();
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('@REQ-M0-044 @REQ-M0-045 test de restauration : sauvegarde chiffrée sur deux sites, restauration isolée, chaîne vérifiée, rapport', async () => {
    let satisfied: RestoreTestReport | undefined;
    const report = await runRestoreTest({
      sourceUrl: db.url,
      adminUrl: TEST_DATABASE_URL!,
      scriptsDir: SCRIPTS,
      primaryDir: path.join(root, 'site-a'),
      secondaryDir: path.join(root, 'site-b'),
      passphraseFile: pass,
      suffix,
      onSuccess: (r) => {
        satisfied = r;
      },
    });
    expect(report.passed).toBe(true);
    expect(report.mismatches).toEqual([]);
    expect(report.chain.ok).toBe(true);
    expect(report.secondSiteVerified).toBe(true);
    expect(report.tables).toBeGreaterThan(20);
    // Le succès satisfait la règle M7_RESTORE_TEST (90 j), inscrite au registre 04.
    expect(report.rule).toBe(RESTORE_TEST_RULE);
    expect(
      RULE_CODE_REGISTRY.some((r) => r.code === RESTORE_TEST_RULE && r.status === 'active'),
    ).toBe(true);
    expect(satisfied).toBe(report);
    expect(renderRestoreReport(report)).toContain('RÉUSSI');
    // Les deux sites portent l'archive chiffrée (jamais en clair) et son hachage.
    for (const site of ['site-a', 'site-b']) {
      const files = await readdir(path.join(root, site));
      expect(files.filter((f) => f.endsWith('.dump.enc'))).toHaveLength(1);
      expect(files.some((f) => f.endsWith('.sha256'))).toBe(true);
    }
  });

  it('@REQ-M0-045 une archive altérée ou une base cible hors périmètre est refusée', async () => {
    const dir = path.join(root, 'site-a');
    const archive = (await readdir(dir)).find((f) => f.endsWith('.dump.enc'))!;
    const env = {
      ...process.env,
      ADMIN_DATABASE_URL: TEST_DATABASE_URL!,
      BACKUP_PASSPHRASE_FILE: pass,
    };
    // Nom de base de production : refusé avant toute action.
    await expect(
      run('bash', [`${SCRIPTS}/restore.sh`, path.join(dir, archive), 'biovigil'], { env }),
    ).rejects.toMatchObject({ code: 2 });
    // Archive altérée : hachage invalide.
    const tampered = path.join(root, 'tampered');
    await run('cp', ['-r', dir, tampered]);
    await run('bash', ['-c', `printf 'x' >> "${tampered}/${archive}"`]);
    await expect(
      run(
        'bash',
        [`${SCRIPTS}/restore.sh`, path.join(tampered, archive), `biovigil_restore_${suffix}x`],
        { env },
      ),
    ).rejects.toMatchObject({ code: 3 });
  });
});
