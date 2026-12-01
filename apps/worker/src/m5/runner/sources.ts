/**
 * Lecture des sources de M5 par le travailleur (lot M5-07) : configuration (`M5Source`) et état
 * de la dernière exécution réussie (`M5IngestionRun.cursor`). **Lecture seule** : toute écriture
 * passe par l'API de M5 (commande `apply_run`, audit et transaction côté API).
 *
 * Stockage brut ({@link RawStore}) : chaque réponse est hachée et versée au stockage objet sous
 * `m5/raw/<source>/<exécution>/<nom>` ; sans stockage configuré, l'exécution échoue (aucune
 * observation sans preuve).
 *
 * @packageDocumentation
 */
import { sha256 } from './runner.js';

/** Configuration d'une source vue par le travailleur. */
export interface WorkerSource {
  id: string;
  code: string;
  connectorKey: string;
  enabled: boolean;
  pollCron: string;
  config: Record<string, unknown>;
}

/** Dépôt (lecture seule) des sources. */
export interface M5SourceRepository {
  get(code: string): Promise<WorkerSource | undefined>;
  listEnabled(): Promise<WorkerSource[]>;
  /** État des observations de la dernière exécution réussie (`cursor.state`). */
  lastState(sourceId: string): Promise<Record<string, unknown>>;
}

/** Délégués Prisma utilisés (sous-ensemble). */
export interface M5SourcePrisma {
  m5Source: {
    findUnique(args: { where: { code: string } }): Promise<unknown>;
    findMany(args: { where: { enabled: boolean } }): Promise<unknown[]>;
  };
  m5IngestionRun: {
    findFirst(args: {
      where: { sourceId: string; status: { in: string[] } };
      orderBy: { startedAt: 'desc' };
    }): Promise<unknown>;
  };
}

function toSource(row: unknown): WorkerSource {
  const r = row as WorkerSource & { config: unknown };
  return {
    id: r.id,
    code: r.code,
    connectorKey: r.connectorKey,
    enabled: r.enabled,
    pollCron: r.pollCron,
    config:
      r.config && typeof r.config === 'object' && !Array.isArray(r.config)
        ? (r.config as Record<string, unknown>)
        : {},
  };
}

/** Dépôt PostgreSQL (tables `m5_sources`, `m5_ingestion_runs`). */
export class PrismaM5SourceRepository implements M5SourceRepository {
  constructor(private readonly prisma: M5SourcePrisma) {}

  async get(code: string) {
    const r = await this.prisma.m5Source.findUnique({ where: { code } });
    return r ? toSource(r) : undefined;
  }

  async listEnabled() {
    return (await this.prisma.m5Source.findMany({ where: { enabled: true } })).map(toSource);
  }

  async lastState(sourceId: string) {
    const run = (await this.prisma.m5IngestionRun.findFirst({
      where: { sourceId, status: { in: ['success', 'manual'] } },
      orderBy: { startedAt: 'desc' },
    })) as { cursor?: unknown } | null;
    const state = (run?.cursor as { state?: unknown } | null | undefined)?.state;
    return state && typeof state === 'object' ? (state as Record<string, unknown>) : {};
  }
}

/** Dépôt en mémoire (tests, démonstration). */
export class MemoryM5SourceRepository implements M5SourceRepository {
  readonly sources = new Map<string, WorkerSource>();
  readonly states = new Map<string, Record<string, unknown>>();

  async get(code: string) {
    return this.sources.get(code);
  }
  async listEnabled() {
    return [...this.sources.values()].filter((s) => s.enabled);
  }
  async lastState(sourceId: string) {
    return this.states.get(sourceId) ?? {};
  }
}

/** Stockage des réponses brutes. */
export interface RawStore {
  put(key: string, body: Uint8Array, mime: string): Promise<{ objectKey: string; sha256: string }>;
}

/** Sous-ensemble de `ObjectBackend` (`@biovigil/documents/storage`). */
export interface RawBackend {
  putObject(input: {
    key: string;
    bytes: Uint8Array;
    contentType: string;
    sha256: string;
    mustNotExist?: boolean;
  }): Promise<{ key: string; versionId: string }>;
}

/** Stockage objet versionné (clé unique par exécution). */
export class BackendRawStore implements RawStore {
  constructor(private readonly backend: RawBackend) {}

  async put(key: string, body: Uint8Array, mime: string) {
    const digest = sha256(body);
    const ref = await this.backend.putObject({
      key,
      bytes: body,
      contentType: mime,
      sha256: digest,
      mustNotExist: true,
    });
    return { objectKey: `${ref.key}#${ref.versionId}`, sha256: digest };
  }
}

/** Aucun stockage configuré : l'exécution échoue (aucune observation sans preuve). */
export class UnavailableRawStore implements RawStore {
  async put(): Promise<never> {
    throw new Error('stockage objet non configuré');
  }
}

/** Doublure en mémoire. */
export class MemoryRawStore implements RawStore {
  readonly objects = new Map<string, Uint8Array>();
  async put(key: string, body: Uint8Array) {
    this.objects.set(key, body);
    return { objectKey: key, sha256: sha256(body) };
  }
}
