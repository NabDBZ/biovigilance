/**
 * Moteur d'exécution commun des connecteurs de M5 (spec §11.2, lot M5-07) : récupération,
 * sauvegarde brute hachée, normalisation, comparaison à l'état précédent, 3 essais avec recul
 * exponentiel (30 s, 2 min, 10 min ; attente injectable), **tout ou rien** (un échec ne livre
 * aucune observation partielle), mode manuel (téléversement). Le résultat est appliqué par l'API
 * de M5 (`IngestionService.applyRun` : `M5IngestionRun`, `SearchRecord`, observations,
 * correspondance et alertes) ; aucune écriture en base ici.
 *
 * Désactivation par défaut (QO-57) : une source dont `enabled` n'est pas vrai n'est jamais
 * exécutée par le calendrier (`skipped_disabled`).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type {
  ChangeSet,
  ConnectorContext,
  Observation,
  RawItem,
  SearchRecordDraft,
  SourceConnector,
} from './types.js';

/** Changement détecté pour une observation. */
export interface ObservedChange<N> {
  observation: Observation<N>;
  change: ChangeSet;
}

/** Résultat d'une exécution. */
export interface RunResult<N = unknown> {
  status: 'success' | 'failed' | 'skipped_unchanged' | 'skipped_disabled' | 'manual';
  connectorKey: string;
  connectorVersion: string;
  trigger: 'schedule' | 'manual' | 'upload' | 'backfill';
  attempts: number;
  rawObjects: { objectKey: string; sha256: string }[];
  changes: ObservedChange<N>[];
  itemsFetched: number;
  itemsNew: number;
  itemsChanged: number;
  searchRecord?: SearchRecordDraft;
  /**
   * État après l'exécution (clé d'observation → normalisé), conservé comme curseur de
   * l'exécution (`M5IngestionRun.cursor`) pour la comparaison suivante.
   */
  state?: Record<string, N>;
  /** Message sans PII. */
  error?: string;
  licenceAttribution?: string;
}

/** Options du moteur. */
export interface RunnerOptions<N> {
  /** État précédent (clé d'observation → normalisé). */
  previous: (key: string) => N | undefined;
  enabled: boolean;
  trigger?: RunResult['trigger'];
  /** Attente entre essais (injectable pour les tests). */
  sleep?: (ms: number) => Promise<void>;
  backoffMs?: readonly number[];
  /** Fichier téléversé (mode dégradé). */
  upload?: { file: Uint8Array; filename: string };
  /**
   * Clés de l'état précédent : si le connecteur livre une liste complète (`snapshot`), chaque clé
   * absente de l'exécution donne un changement `removed` (ex. disparition d'une entrée GSUR).
   */
  previousKeys?: () => Iterable<string>;
}

/** SHA-256 hexadécimal. */
export function sha256(data: Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Empreinte canonique d'un objet normalisé (idempotence par `contentHash`). */
export function contentHash(value: unknown): string {
  const canon = (v: unknown): string => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
    if (v instanceof Date) return JSON.stringify(v.toISOString());
    if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  };
  return sha256(canon(value));
}

/** Comparaison générique champ par champ. */
export function diffFields(
  prev: Record<string, unknown> | undefined,
  next: Record<string, unknown>,
): ChangeSet {
  if (!prev) return { kind: 'new' };
  const fields: { field: string; old?: unknown; new?: unknown }[] = [];
  for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    if (JSON.stringify(prev[k]) !== JSON.stringify(next[k]))
      fields.push({ field: k, old: prev[k], new: next[k] });
  }
  return fields.length ? { kind: 'changed', fields } : { kind: 'unchanged' };
}

const DEFAULT_BACKOFF = [30_000, 120_000, 600_000] as const;

/** Exécute un connecteur (3 essais ; tout ou rien). */
export async function runConnector<R, N>(
  connector: SourceConnector<R, N>,
  ctx: ConnectorContext,
  options: RunnerOptions<N>,
): Promise<RunResult<N>> {
  const base = {
    connectorKey: connector.key,
    connectorVersion: connector.version,
    trigger: options.upload ? ('upload' as const) : (options.trigger ?? 'schedule'),
    ...(connector.licence.attribution ? { licenceAttribution: connector.licence.attribution } : {}),
  };
  const empty = { rawObjects: [], changes: [], itemsFetched: 0, itemsNew: 0, itemsChanged: 0 };
  if (!options.enabled && !options.upload && options.trigger !== 'manual') {
    return { ...base, ...empty, status: 'skipped_disabled', attempts: 0 };
  }
  const backoff = options.backoffMs ?? DEFAULT_BACKOFF;
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let lastError = '';
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (!options.upload && connector.hasChanged && !(await connector.hasChanged(ctx))) {
        return { ...base, ...empty, status: 'skipped_unchanged', attempts: attempt };
      }
      const items: RawItem<R>[] = [];
      const source = options.upload
        ? connector.parseManualUpload?.(options.upload.file, options.upload.filename)
        : connector.fetch(ctx);
      if (!source) throw new Error('mode manuel non pris en charge');
      for await (const it of source) items.push(it);
      const changes: ObservedChange<N>[] = [];
      const seen = new Set<string>();
      const state: Record<string, N> = {};
      for (const it of items) {
        for (const obs of connector.normalize(it)) {
          seen.add(`${obs.table}:${obs.key}`);
          state[obs.key] = obs.normalized;
          changes.push({
            observation: obs,
            change: connector.diff(options.previous(obs.key), obs.normalized),
          });
        }
      }
      if (connector.snapshot && options.previousKeys) {
        for (const key of options.previousKeys()) {
          const prev = options.previous(key);
          if (prev === undefined || seen.has(`${connector.snapshot}:${key}`)) continue;
          changes.push({
            observation: {
              table: connector.snapshot,
              key,
              normalized: prev,
              contentHash: contentHash(prev),
            },
            change: { kind: 'removed' },
          });
        }
      }
      const rawObjects = [
        ...new Map(
          items.map((i) => [i.objectKey, { objectKey: i.objectKey, sha256: i.sha256 }]),
        ).values(),
      ];
      const summary = {
        itemsFetched: items.length,
        itemsNew: changes.filter((c) => c.change.kind === 'new').length,
        itemsChanged: changes.filter(
          (c) => c.change.kind === 'changed' || c.change.kind === 'removed',
        ).length,
      };
      return {
        ...base,
        status: options.upload ? 'manual' : 'success',
        attempts: attempt,
        rawObjects,
        changes,
        ...summary,
        searchRecord: connector.toSearchRecord(ctx, summary),
        state,
      };
    } catch (e) {
      lastError = e instanceof Error ? e.message.slice(0, 300) : 'erreur inconnue';
      if (attempt < 3) await sleep(backoff[attempt - 1] ?? 600_000);
    }
  }
  return { ...base, ...empty, status: 'failed', attempts: 3, error: lastError };
}
