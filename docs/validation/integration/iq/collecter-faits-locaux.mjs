/**
 * Collecte les faits de l'environnement LOCAL de développement et exécute l'IQ (`tools/iq`).
 *
 * Seuls les faits réellement mesurables sont collectés (version, commit, migrations appliquées,
 * région déclarée). Les faits d'infrastructure (chiffrement au repos, sauvegardes, restauration,
 * NTP, images) ne sont pas mesurables hors de l'environnement de validation : ils sont déclarés
 * ABSENTS, donc les contrôles correspondants échouent. Le résultat « non conforme » est attendu et
 * honnête ; il ne peut pas être présenté comme une IQ d'environnement de validation.
 *
 * Usage : node collecter-faits-locaux.mjs <dossier-de-sortie>   (DATABASE_URL, DATA_REGION)
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(new URL('../../../../', import.meta.url).pathname);
const out = resolve(process.argv[2] ?? '.');
const dbUrl = process.env.DATABASE_URL ?? 'postgresql://biovigil:biovigil@localhost:5432/biovigil';
const version = '1.0.0-rc.1';

const sh = (cmd, args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8' }).trim();
const commitSha = sh('git', ['rev-parse', 'HEAD']);
const repoMigrations = readdirSync(join(root, 'packages/db/migrations'))
  .filter((d) => /^\d/.test(d))
  .sort();
const applied = execFileSync(
  'psql',
  [dbUrl, '-At', '-c', 'select migration_name from _prisma_migrations where finished_at is not null'],
  { encoding: 'utf8' },
)
  .split('\n')
  .filter(Boolean)
  .sort();
const configHash = createHash('sha256')
  .update(readFileSync(join(root, 'packages/config/src/index.ts')))
  .digest('hex');

const expected = {
  version,
  commitSha,
  imageDigests: {},
  migrations: repoMigrations,
  configHash,
  allowedRegions: ['canadaeast', 'canadacentral'],
  maxClockSkewMs: 1000,
  maxRestoreAgeDays: 90,
};
const facts = {
  collectedAt: new Date().toISOString(),
  systemInfo: {
    application: { version, commitSha },
    migrations: applied,
    configHash,
    dataRegion: process.env.DATA_REGION ?? 'canada-east-dev',
  },
  deployedImages: {},
  serviceRegions: { database: process.env.DATA_REGION ?? 'canada-east-dev' },
  // Non mesurables en local : déclarés absents.
  encryption: { databaseAtRest: false, objectStoreAtRest: false, tlsMinVersion: 'none' },
  backups: { enabled: false },
  ntpOffsetMs: 2_147_483_647,
};

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'attendu.json'), JSON.stringify(expected, null, 2) + '\n');
writeFileSync(join(out, 'faits.json'), JSON.stringify(facts, null, 2) + '\n');
const { runIq, toMarkdown } = await import(
  pathToFileURL(join(root, 'tools/iq/dist/index.js')).href
);
const report = runIq(expected, facts);
writeFileSync(join(out, 'iq-report.json'), JSON.stringify(report, null, 2) + '\n');
writeFileSync(join(out, 'iq-report.md'), toMarkdown(report));
for (const c of report.checks) console.log(`${c.ok ? 'OK  ' : 'ÉCART'} ${c.code} ${c.title}`);
console.log(`IQ locale : ${report.passed ? 'conforme' : 'non conforme (attendu hors validation)'}`);
