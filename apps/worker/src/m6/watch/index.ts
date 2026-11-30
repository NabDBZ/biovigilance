/**
 * Veille hebdomadaire des versions des modèles REP (lot M6-27 ; `M6_REP_VERSION_WATCH`).
 *
 * **Aucune lecture réseau par défaut** : sans le flag `m6.rep_watch.fetch_enabled` approuvé et sans
 * adresse configurée (aucune adresse préréglée), la tâche crée seulement la tâche de vérification
 * manuelle. La lecture passe par l'interface {@link RepPageFetcher} (doublure d'essai disponible).
 * Chaque lundi (heure de l'Est), une seule lecture : versions extraites de la page, envoyées à
 * l'API ({@link M6RepWatchPort.observe}) qui compare à la dernière version consignée et crée
 * l'alerte en cas de changement. Échec de lecture ou page illisible : tâche manuelle.
 *
 * Le format exact de la page des versions est à confirmer (QO M6) : {@link parseRepVersions}
 * cherche `CO`, `RT` ou `PI` suivi d'un numéro de version, et ne déduit rien d'autre.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { M6PeriodicJob } from '../scheduler.js';

/** Modèles REP suivis. */
export type RepTemplate = 'co' | 'rt' | 'pi';

/** Versions extraites d'une page. */
export interface ParsedRepVersions {
  versions: Partial<Record<RepTemplate, string>>;
  sha256: string;
}

const PATTERN = /\b(CO|RT|PI)\b[^<>\n]{0,120}?\b(?:version|v\.?)\s*([0-9]+(?:\.[0-9]+){0,2})\b/gi;

/** Extrait les versions des modèles CO, RT et PI d'une page (texte ou HTML). */
export function parseRepVersions(html: string): ParsedRepVersions {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const versions: ParsedRepVersions['versions'] = {};
  for (const m of text.matchAll(PATTERN)) {
    const template = (m[1] as string).toLowerCase() as RepTemplate;
    versions[template] ??= m[2] as string;
  }
  return { versions, sha256: createHash('sha256').update(text).digest('hex') };
}

/** Lecteur de la page des versions. */
export interface RepPageFetcher {
  fetch(url: string): Promise<{ status: number; body: string }>;
}

/** Lecteur HTTP (production, seulement derrière le flag et une adresse configurée). */
export class HttpRepPageFetcher implements RepPageFetcher {
  async fetch(url: string): Promise<{ status: number; body: string }> {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30_000) });
    return { status: res.status, body: await res.text() };
  }
}

/** Port vers l'API de M6 (`RepWatchService`). */
export interface M6RepWatchPort {
  observe(input: {
    template: RepTemplate;
    version: string;
    sourceSha256: string;
  }): Promise<{ recorded: boolean; changed: boolean }>;
  /** Tâche de vérification manuelle (`fetch_disabled`, `fetch_failed`, `unparsed`). */
  manualTask(reason: 'fetch_disabled' | 'fetch_failed' | 'unparsed'): Promise<void>;
}

/** Résultat d'une passe de veille. */
export interface RepWatchOutcome {
  changed: RepTemplate[];
  manual?: 'fetch_disabled' | 'fetch_failed' | 'unparsed';
}

/** Options de la veille. */
export interface RepWatchOptions {
  port: M6RepWatchPort;
  fetcher?: RepPageFetcher;
  /** Adresse de la page (aucune par défaut). */
  url?: string;
  /** Flag `m6.rep_watch.fetch_enabled` approuvé ? */
  fetchEnabled: () => Promise<boolean>;
}

/** Une passe de veille (sans condition de jour). */
export async function runRepWatch(opts: RepWatchOptions): Promise<RepWatchOutcome> {
  if (!opts.url || !opts.fetcher || !(await opts.fetchEnabled())) {
    await opts.port.manualTask('fetch_disabled');
    return { changed: [], manual: 'fetch_disabled' };
  }
  let body: string;
  try {
    const res = await opts.fetcher.fetch(opts.url);
    if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
    body = res.body;
  } catch {
    await opts.port.manualTask('fetch_failed');
    return { changed: [], manual: 'fetch_failed' };
  }
  const parsed = parseRepVersions(body);
  const entries = Object.entries(parsed.versions) as [RepTemplate, string][];
  if (entries.length === 0) {
    await opts.port.manualTask('unparsed');
    return { changed: [], manual: 'unparsed' };
  }
  const changed: RepTemplate[] = [];
  for (const [template, version] of entries) {
    const r = await opts.port.observe({ template, version, sourceSha256: parsed.sha256 });
    if (r.changed) changed.push(template);
  }
  return { changed };
}

/** Jour de la semaine (1 = lundi) en heure de l'Est. */
export function torontoWeekday(d: Date): number {
  const w = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Toronto',
    weekday: 'short',
  }).format(d);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(w);
}

/** Tâche périodique : une lecture chaque lundi (heure de l'Est), vérifiée toutes les heures. */
export function repWatchJob(
  opts: RepWatchOptions,
  now: () => Date = () => new Date(),
  everyMs: number = 60 * 60 * 1000,
): M6PeriodicJob {
  let lastRunDay: string | undefined;
  return {
    name: 'm6-rep-version-watch',
    everyMs,
    async run() {
      const d = now();
      const day = d.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
      if (torontoWeekday(d) !== 1 || lastRunDay === day) return undefined;
      lastRunDay = day;
      return runRepWatch(opts);
    },
  };
}
