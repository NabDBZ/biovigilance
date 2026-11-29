/**
 * IQ automatisée de BioVigil (M7-11, spec §3.1 étape 5 ; REQ-M7-001, REQ-M7-010, REQ-M7-012,
 * REQ-M7-021).
 *
 * Contrôles post-déploiement dans l'environnement de validation, à partir de faits collectés :
 * informations système de l'API (`GET /api/v1/m0/system-info` : versions, migrations, empreinte
 * de configuration, région des données, dernier test de restauration), sorties de
 * l'infrastructure-as-code (empreintes des images, chiffrement, sauvegardes) et horloge. Chaque
 * contrôle compare un fait à l'attendu de la version candidate (`M7Release`) ; un seul échec rend
 * l'IQ non conforme (la version passe à `rejected`, §11). Fonctions pures, sans réseau.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';

/** Attendu de la version candidate. */
export interface IqExpected {
  version: string;
  commitSha: string;
  /** Empreintes des images (`nom → sha256:…`) de la version. */
  imageDigests: Record<string, string>;
  /** Migrations attendues (dernières en tête ou non : l'ensemble compte). */
  migrations: string[];
  /** Empreinte de configuration validée (facultative). */
  configHash?: string;
  /** Régions permises (Québec seulement, sauf EFVP + entente, `01_architecture.md` §8). */
  allowedRegions: string[];
  /** Écart d'horloge maximal (ms). */
  maxClockSkewMs: number;
  /** Âge maximal du dernier test de restauration (jours ; trimestriel = 90). */
  maxRestoreAgeDays: number;
}

/** Faits collectés dans l'environnement. */
export interface IqFacts {
  collectedAt: string;
  systemInfo: {
    application: { version: string; commitSha?: string };
    migrations: string[];
    configHash: string;
    dataRegion: string;
    lastRestoreTestAt?: string;
  };
  /** Empreintes des images déployées. */
  deployedImages: Record<string, string>;
  /** Régions de tous les services (base, stockage, sauvegardes, journaux). */
  serviceRegions: Record<string, string>;
  encryption: { databaseAtRest: boolean; objectStoreAtRest: boolean; tlsMinVersion: string };
  backups: { enabled: boolean; lastBackupAt?: string; geoRedundantRegion?: string };
  /** Écart mesuré entre l'horloge du serveur et la référence NTP (ms). */
  ntpOffsetMs: number;
}

/** Résultat d'un contrôle. */
export interface IqCheck {
  code: string;
  title: string;
  ok: boolean;
  expected: string;
  actual: string;
}

/** Rapport IQ. */
export interface IqReport {
  version: string;
  commitSha: string;
  collectedAt: string;
  passed: boolean;
  checks: IqCheck[];
  /** Empreinte SHA-256 du rapport (hors champ) : preuve jointe au VSR. */
  sha256: string;
}

const check = (
  code: string,
  title: string,
  ok: boolean,
  expected: string,
  actual: string,
): IqCheck => ({
  code,
  title,
  ok,
  expected,
  actual,
});

/** Exécute les contrôles de l'IQ. */
export function runIq(expected: IqExpected, facts: IqFacts): IqReport {
  const si = facts.systemInfo;
  const checks: IqCheck[] = [];
  checks.push(
    check(
      'IQ-01',
      'Version de l’application',
      si.application.version === expected.version,
      expected.version,
      si.application.version,
    ),
  );
  checks.push(
    check(
      'IQ-02',
      'Commit déployé',
      (si.application.commitSha ?? '') === expected.commitSha,
      expected.commitSha,
      si.application.commitSha ?? '—',
    ),
  );
  for (const [name, digest] of Object.entries(expected.imageDigests).sort()) {
    const actual = facts.deployedImages[name] ?? '—';
    checks.push(
      check(`IQ-03:${name}`, `Empreinte de l’image ${name}`, actual === digest, digest, actual),
    );
  }
  const missing = expected.migrations.filter((m) => !si.migrations.includes(m));
  const extra = si.migrations.filter((m) => !expected.migrations.includes(m));
  checks.push(
    check(
      'IQ-04',
      'Migrations appliquées (aucune manquante, aucune inattendue)',
      missing.length === 0 && extra.length === 0,
      `${expected.migrations.length} migration(s)`,
      missing.length || extra.length
        ? `manquantes : ${missing.join(', ') || '—'} ; inattendues : ${extra.join(', ') || '—'}`
        : `${si.migrations.length} migration(s)`,
    ),
  );
  if (expected.configHash) {
    checks.push(
      check(
        'IQ-05',
        'Empreinte de configuration',
        si.configHash === expected.configHash,
        expected.configHash,
        si.configHash,
      ),
    );
  }
  const regions = { api: si.dataRegion, ...facts.serviceRegions };
  const outside = Object.entries(regions).filter(([, r]) => !expected.allowedRegions.includes(r));
  checks.push(
    check(
      'IQ-06',
      'Région canadienne (Québec) de tous les services',
      outside.length === 0,
      expected.allowedRegions.join(' | '),
      outside.length ? outside.map(([s, r]) => `${s}=${r}`).join(', ') : 'conforme',
    ),
  );
  if (
    facts.backups.geoRedundantRegion &&
    !expected.allowedRegions.includes(facts.backups.geoRedundantRegion)
  ) {
    checks.push(
      check(
        'IQ-06b',
        'Région jumelée des sauvegardes (EFVP + entente si hors Québec)',
        false,
        expected.allowedRegions.join(' | '),
        facts.backups.geoRedundantRegion,
      ),
    );
  }
  const tlsOk = /^1\.[23]$/.test(facts.encryption.tlsMinVersion);
  checks.push(
    check(
      'IQ-07',
      'Chiffrement au repos (base, objets) et TLS ≥ 1.2',
      facts.encryption.databaseAtRest && facts.encryption.objectStoreAtRest && tlsOk,
      'base=oui ; objets=oui ; TLS ≥ 1.2',
      `base=${facts.encryption.databaseAtRest ? 'oui' : 'non'} ; objets=${facts.encryption.objectStoreAtRest ? 'oui' : 'non'} ; TLS ${facts.encryption.tlsMinVersion}`,
    ),
  );
  const now = Date.parse(facts.collectedAt);
  const lastBackup = facts.backups.lastBackupAt ? Date.parse(facts.backups.lastBackupAt) : NaN;
  checks.push(
    check(
      'IQ-08',
      'Sauvegardes actives (dernière sauvegarde < 24 h)',
      facts.backups.enabled && Number.isFinite(lastBackup) && now - lastBackup <= 86_400_000,
      'actives ; < 24 h',
      `${facts.backups.enabled ? 'actives' : 'inactives'} ; ${facts.backups.lastBackupAt ?? 'aucune'}`,
    ),
  );
  const restore = si.lastRestoreTestAt ? Date.parse(si.lastRestoreTestAt) : NaN;
  checks.push(
    check(
      'IQ-09',
      `Test de restauration de moins de ${expected.maxRestoreAgeDays} jours`,
      Number.isFinite(restore) && now - restore <= expected.maxRestoreAgeDays * 86_400_000,
      `≤ ${expected.maxRestoreAgeDays} j`,
      si.lastRestoreTestAt ?? 'aucun',
    ),
  );
  checks.push(
    check(
      'IQ-10',
      'Horloge synchronisée (NTP)',
      Math.abs(facts.ntpOffsetMs) <= expected.maxClockSkewMs,
      `|écart| ≤ ${expected.maxClockSkewMs} ms`,
      `${facts.ntpOffsetMs} ms`,
    ),
  );
  const body = {
    version: expected.version,
    commitSha: expected.commitSha,
    collectedAt: facts.collectedAt,
    passed: checks.every((c) => c.ok),
    checks,
  };
  return { ...body, sha256: createHash('sha256').update(JSON.stringify(body)).digest('hex') };
}

/** Rapport IQ en Markdown (source du PDF/A rendu par M0, gabarit « Rapport IQ automatisé »). */
export function toMarkdown(r: IqReport): string {
  const esc = (s: string) => s.replace(/\|/g, '\\|');
  return [
    `# Rapport IQ automatisé — BioVigil ${r.version}`,
    '',
    `- Commit : \`${r.commitSha}\``,
    `- Faits collectés le : ${r.collectedAt}`,
    `- Résultat : **${r.passed ? 'conforme' : 'non conforme'}**`,
    `- Empreinte du rapport (SHA-256) : \`${r.sha256}\``,
    '',
    '| Contrôle | Titre | Résultat | Attendu | Constaté |',
    '|---|---|---|---|---|',
    ...r.checks.map(
      (c) =>
        `| ${c.code} | ${esc(c.title)} | ${c.ok ? 'conforme' : '**écart**'} | ${esc(c.expected)} | ${esc(c.actual)} |`,
    ),
    '',
  ].join('\n');
}
