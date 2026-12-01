/**
 * Test de restauration automatisé (lot M0-52 ; REQ-M0-044, REQ-M0-045, REQ-M0-046).
 *
 * Sauvegarde la base source (`infra/backup/backup.sh`), la restaure dans une base **isolée**
 * (`infra/backup/restore.sh`), compare le nombre de lignes de chaque table, vérifie la chaîne
 * d'audit de la base restaurée et produit le rapport `TPL-CORE-RESTORE-TEST` (RPO et RTO mesurés).
 * Le succès satisfait la règle `M7_RESTORE_TEST` (90 j ; propriété de M7, qui reçoit le rapport
 * par `onSuccess`). Aucune donnée n'est copiée hors de la machine.
 *
 * @packageDocumentation
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import pg from 'pg';
import { AuditChainVerifier } from '@biovigil/audit';
import type { ChainVerificationResult } from '@biovigil/contracts';
import type { SqlClient } from '@biovigil/security';

const run = promisify(execFile);

/** Règle d'échéance satisfaite par un test réussi (registre 04 §2 ; C-03). */
export const RESTORE_TEST_RULE = 'M7_RESTORE_TEST';
/** Gabarit du rapport. */
export const RESTORE_TEST_TEMPLATE = 'TPL-CORE-RESTORE-TEST';

/** Paramètres du test. */
export interface RestoreTestOptions {
  /** Base source (lecture seule). */
  sourceUrl: string;
  /** Connexion pouvant créer la base isolée. */
  adminUrl: string;
  /** Dossier des scripts (`infra/backup`). */
  scriptsDir: string;
  primaryDir: string;
  secondaryDir: string;
  passphraseFile: string;
  /** Suffixe unique de la base isolée. */
  suffix: string;
  /** Horloge injectable (tests). */
  now?: () => Date;
  /** Appelé en cas de succès seulement (M7 : échéance `M7_RESTORE_TEST` respectée). */
  onSuccess?: (report: RestoreTestReport) => Promise<void> | void;
}

/** Écart de comptage d'une table. */
export interface CountMismatch {
  table: string;
  source: number;
  restored: number;
}

/** Rapport `TPL-CORE-RESTORE-TEST`. */
export interface RestoreTestReport {
  template: typeof RESTORE_TEST_TEMPLATE;
  rule: typeof RESTORE_TEST_RULE;
  startedAt: string;
  finishedAt: string;
  archive: string;
  archiveSha256: string;
  restoredDatabase: string;
  /** RPO mesuré : écart entre le dernier événement d'audit de la source et celui de la base restaurée. */
  rpoSeconds: number;
  /** RTO mesuré : durée du déchiffrement et de la restauration. */
  rtoSeconds: number;
  tables: number;
  rows: number;
  mismatches: CountMismatch[];
  chain: ChainVerificationResult;
  secondSiteVerified: boolean;
  passed: boolean;
}

function sqlClient(client: pg.Client): SqlClient {
  return {
    $queryRawUnsafe: async <T>(query: string, ...values: unknown[]) =>
      (await client.query(query, values)).rows as T,
    $executeRawUnsafe: async (query: string, ...values: unknown[]) =>
      (await client.query(query, values)).rowCount ?? 0,
  };
}

async function counts(client: pg.Client): Promise<Map<string, number>> {
  const { rows } = await client.query<{ table_schema: string; table_name: string }>(
    `SELECT table_schema, table_name FROM information_schema.tables
      WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')
      ORDER BY 1, 2`,
  );
  const out = new Map<string, number>();
  for (const t of rows) {
    const name = `"${t.table_schema}"."${t.table_name}"`;
    out.set(
      `${t.table_schema}.${t.table_name}`,
      Number((await client.query<{ n: string }>(`SELECT count(*) AS n FROM ${name}`)).rows[0]?.n),
    );
  }
  return out;
}

async function lastAudit(client: pg.Client): Promise<number> {
  const { rows } = await client.query<{ t: string | null }>(
    'SELECT extract(epoch FROM max(at))::text AS t FROM audit_events',
  );
  return rows[0]?.t ? Number(rows[0].t) : 0;
}

/** Exécute le test de restauration complet et retourne le rapport. */
export async function runRestoreTest(opts: RestoreTestOptions): Promise<RestoreTestReport> {
  const now = opts.now ?? (() => new Date());
  const startedAt = now();
  const env = {
    ...process.env,
    DATABASE_URL: opts.sourceUrl,
    ADMIN_DATABASE_URL: opts.adminUrl,
    BACKUP_DIR_PRIMARY: opts.primaryDir,
    BACKUP_DIR_SECONDARY: opts.secondaryDir,
    BACKUP_PASSPHRASE_FILE: opts.passphraseFile,
  };
  const archive = (await run('bash', [`${opts.scriptsDir}/backup.sh`], { env })).stdout.trim();
  const sha = (await run('sha256sum', [archive])).stdout.split(' ')[0] ?? '';
  const restoreStart = Date.now();
  const database = `biovigil_restore_${opts.suffix}`;
  const restoredUrl = (
    await run('bash', [`${opts.scriptsDir}/restore.sh`, archive, database], { env })
  ).stdout
    .trim()
    .split('\n')
    .pop();
  if (!restoredUrl) throw new Error('restore.sh : URL de la base restaurée absente');
  const rtoSeconds = (Date.now() - restoreStart) / 1000;

  const source = new pg.Client({ connectionString: opts.sourceUrl });
  const restored = new pg.Client({ connectionString: restoredUrl });
  await Promise.all([source.connect(), restored.connect()]);
  try {
    const a = await counts(source);
    const b = await counts(restored);
    const mismatches: CountMismatch[] = [];
    let rows = 0;
    for (const [table, n] of a) {
      rows += n;
      const r = b.get(table) ?? -1;
      if (r !== n) mismatches.push({ table, source: n, restored: r });
    }
    const chain = await new AuditChainVerifier({ db: sqlClient(restored) }).verify();
    const rpoSeconds = Math.max(0, (await lastAudit(source)) - (await lastAudit(restored)));
    const secondSite = await run(
      'sha256sum',
      ['--check', '--status', `${archive.split('/').pop()}.sha256`],
      {
        cwd: opts.secondaryDir,
      },
    ).then(
      () => true,
      () => false,
    );
    const report: RestoreTestReport = {
      template: RESTORE_TEST_TEMPLATE,
      rule: RESTORE_TEST_RULE,
      startedAt: startedAt.toISOString(),
      finishedAt: now().toISOString(),
      archive: archive.split('/').pop() ?? archive,
      archiveSha256: sha,
      restoredDatabase: database,
      rpoSeconds,
      rtoSeconds,
      tables: a.size,
      rows,
      mismatches,
      chain,
      secondSiteVerified: secondSite,
      passed: mismatches.length === 0 && chain.ok && secondSite,
    };
    if (report.passed) await opts.onSuccess?.(report);
    return report;
  } finally {
    await Promise.all([source.end(), restored.end()]);
  }
}

/** Supprime la base isolée (nettoyage après revue du rapport). */
export async function dropRestoredDatabase(adminUrl: string, database: string): Promise<void> {
  if (!/^biovigil_restore_[a-z0-9_]+$/.test(database)) throw new Error('base non restaurée');
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
  } finally {
    await admin.end();
  }
}

/** Rapport lisible (Markdown) pour signature par l'AQ (`authored`, `reviewed`). */
export function renderRestoreReport(r: RestoreTestReport): string {
  return [
    `# ${r.template} — Rapport de test de restauration`,
    '',
    `- Règle satisfaite : ${r.rule}`,
    `- Début / fin : ${r.startedAt} / ${r.finishedAt}`,
    `- Archive : ${r.archive} (SHA-256 ${r.archiveSha256})`,
    `- Base isolée : ${r.restoredDatabase}`,
    `- RPO mesuré : ${r.rpoSeconds} s ; RTO mesuré : ${r.rtoSeconds.toFixed(1)} s`,
    `- Tables comparées : ${r.tables} ; lignes : ${r.rows} ; écarts : ${r.mismatches.length}`,
    `- Chaîne d'audit restaurée : ${r.chain.ok ? 'intègre' : `ROMPUE au seq ${r.chain.firstBrokenSeq}`} (${r.chain.checkedFrom} à ${r.chain.checkedTo})`,
    `- Second site vérifié : ${r.secondSiteVerified ? 'oui' : 'non'}`,
    `- Résultat : ${r.passed ? 'RÉUSSI' : 'ÉCHEC'}`,
    '',
  ].join('\n');
}
