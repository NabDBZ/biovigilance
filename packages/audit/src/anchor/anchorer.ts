/**
 * Ancrage périodique de la chaîne d'audit hors base (M0-19 ; M0 §5.2 `AuditAnchor`, §7.1.4 ;
 * REQ-M0-022) : le hachage de tête est écrit dans le stockage objet avec un verrou WORM
 * (`ObjectStore.put` avec `worm.retainUntil`), puis consigné dans `audit_anchors`.
 *
 * Un ancrage rend détectable une réécriture cohérente de toute la chaîne (hachages recalculés) :
 * la vérification compare la chaîne au document WORM, que la base ne peut pas modifier.
 *
 * Fréquence : toutes les heures (`AUDIT_ANCHOR_CRON`, travailleur `apps/worker`). Jeton
 * d'horodatage RFC 3161 : optionnel, **à confirmer** (colonne `tsa_token` laissée vide).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  BiovigilError,
  type IsoInstant,
  type ObjectStore,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import { uuidv7, type SqlClient } from '@biovigil/security';

/** Planification de l'ancrage : toutes les heures (heure de l'Est). */
export const AUDIT_ANCHOR_CRON = '0 * * * *';

/**
 * Durée du verrou WORM d'un ancrage, en années : 25 ans, durée de conservation la plus longue
 * des dossiers PV (REQ-M0-042), valeur prudente tant que la classe de conservation de la piste
 * d'audit n'est pas arrêtée.
 */
export const AUDIT_ANCHOR_RETENTION_YEARS = 25;

/** Préfixe du nom des objets d'ancrage. */
export const AUDIT_ANCHOR_PREFIX = 'audit-anchors/';

/** Document écrit en WORM. */
export const anchorDocumentSchema = z
  .object({
    kind: z.literal('biovigil.audit_anchor'),
    version: z.literal(1),
    chain: z.literal('audit_events'),
    upToSeq: z.string().regex(/^\d+$/),
    lastHash: z.string().regex(/^[0-9a-f]{64}$/),
    anchoredAt: z.string(),
  })
  .strict();
/** Document d'ancrage. */
export type AnchorDocument = z.infer<typeof anchorDocumentSchema>;

/** Ancrage consigné dans `audit_anchors`. */
export interface AuditAnchorRecord {
  id: UUID;
  upToSeq: bigint;
  lastHash: string;
  /**
   * Clé de stockage de l'objet WORM (`file_objects.object_key`) ; pour un ancrage antérieur à
   * 0.3.0, ou un objet non inscrit dans `file_objects`, l'identifiant `fileId`.
   */
  objectKey: string;
  /** Objet WORM à relire par `ObjectStore.get` (`audit_anchors.file_id`, contrats 0.3.0). */
  fileId: UUID;
  anchoredAt: IsoInstant;
}

/** Dépendances de l'ancrage. */
export interface AuditAnchorerDeps {
  db: SqlClient;
  storage: ObjectStore;
  /** Horloge (tests). */
  now?: () => Date;
  retentionYears?: number;
}

interface AnchorRow {
  id: string;
  up_to_seq: string;
  last_hash: string;
  object_key: string;
  file_id: string | null;
  anchored_at: string;
}

async function readAll(stream: ReadableStream): Promise<Uint8Array> {
  const reader = (stream as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

/** Ancrage WORM de la tête de chaîne. */
export class AuditAnchorer {
  constructor(private readonly deps: AuditAnchorerDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** Ancrages consignés, par `up_to_seq` croissant (bornes incluses). */
  async list(range: { fromSeq?: bigint; toSeq?: bigint } = {}): Promise<AuditAnchorRecord[]> {
    const rows = await this.deps.db.$queryRawUnsafe<AnchorRow[]>(
      // Tri sur les colonnes de la table (`x.`) : un `ORDER BY up_to_seq` nu désignerait l'alias
      // texte de la liste de sélection (tri lexicographique : « 9 » après « 10 »).
      `SELECT x.id::text AS id, x.up_to_seq::text AS up_to_seq, x.last_hash::text AS last_hash,
              x.object_key, x.file_id::text AS file_id,
              to_char(x.anchored_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS anchored_at
         FROM audit_anchors x
        WHERE x.up_to_seq >= $1::bigint AND ($2::bigint IS NULL OR x.up_to_seq <= $2::bigint)
        ORDER BY x.up_to_seq, x.anchored_at`,
      (range.fromSeq ?? 0n).toString(),
      range.toSeq === undefined ? null : range.toSeq.toString(),
    );
    return rows.map((r) => ({
      id: r.id as UUID,
      upToSeq: BigInt(r.up_to_seq),
      lastHash: r.last_hash,
      objectKey: r.object_key,
      fileId: (r.file_id ?? r.object_key) as UUID,
      anchoredAt: r.anchored_at,
    }));
  }

  /** Dernier ancrage, ou `null`. */
  async latest(): Promise<AuditAnchorRecord | null> {
    const all = await this.deps.db.$queryRawUnsafe<{ s: string | null }[]>(
      'SELECT max(up_to_seq)::text AS s FROM audit_anchors',
    );
    const s = all[0]?.s;
    if (!s) return null;
    const found = await this.list({ fromSeq: BigInt(s), toSeq: BigInt(s) });
    return found[found.length - 1] ?? null;
  }

  /** Tête de la chaîne validée (`null` si vide). */
  async head(): Promise<{ seq: bigint; hash: string } | null> {
    const rows = await this.deps.db.$queryRawUnsafe<{ seq: string; hash: string }[]>(
      // `ORDER BY e.seq` (bigint) et non l'alias texte `seq` : sinon « 9 » passe devant « 88 » et
      // l'ancrage porte sur un événement ancien, puis cesse d'avancer.
      'SELECT e.seq::text AS seq, e.hash::text AS hash FROM audit_events e ORDER BY e.seq DESC LIMIT 1',
    );
    const r = rows[0];
    return r ? { seq: BigInt(r.seq), hash: r.hash } : null;
  }

  /**
   * Écrit un ancrage de la tête courante. Retourne `null` si la chaîne est vide ou si la tête est
   * déjà ancrée.
   */
  async anchor(ctx: RequestContext): Promise<AuditAnchorRecord | null> {
    const head = await this.head();
    if (!head) return null;
    const last = await this.latest();
    if (last && last.upToSeq >= head.seq) return null;
    const anchoredAt = this.now();
    const doc: AnchorDocument = {
      kind: 'biovigil.audit_anchor',
      version: 1,
      chain: 'audit_events',
      upToSeq: head.seq.toString(),
      lastHash: head.hash,
      anchoredAt: anchoredAt.toISOString(),
    };
    const retainUntil = new Date(anchoredAt);
    retainUntil.setUTCFullYear(
      retainUntil.getUTCFullYear() + (this.deps.retentionYears ?? AUDIT_ANCHOR_RETENTION_YEARS),
    );
    const bytes = Buffer.from(JSON.stringify(doc), 'utf8');
    const stored = await this.deps.storage.put(ctx, {
      bytes: new Uint8Array(bytes),
      mime: 'application/json',
      filename: `${AUDIT_ANCHOR_PREFIX}${doc.upToSeq}-${doc.lastHash}.json`,
      worm: { retainUntil: retainUntil.toISOString() },
    });
    if (stored.sha256 !== createHash('sha256').update(bytes).digest('hex')) {
      throw new BiovigilError('HASH_MISMATCH', 'errors.audit.anchor_hash_mismatch');
    }
    const id = uuidv7(anchoredAt.getTime());
    // `file_id` (FK `file_objects`) et la clé de stockage réelle quand l'objet y est inscrit
    // (stockage S3 de M0) ; sinon (stockage sans catalogue, tests) `object_key` = `fileId`.
    const rows = await this.deps.db.$queryRawUnsafe<
      { object_key: string; file_id: string | null }[]
    >(
      `INSERT INTO audit_anchors (id, up_to_seq, last_hash, object_key, file_id, anchored_at)
       SELECT $1::uuid, $2::bigint, $3, COALESCE(f.object_key, $4), f.id, $5::timestamptz
         FROM (SELECT 1) AS one LEFT JOIN file_objects f ON f.id = $4::uuid
       RETURNING object_key, file_id::text AS file_id`,
      id,
      doc.upToSeq,
      doc.lastHash,
      stored.fileId,
      doc.anchoredAt,
    );
    return {
      id,
      upToSeq: head.seq,
      lastHash: head.hash,
      objectKey: rows[0]?.object_key ?? stored.fileId,
      fileId: stored.fileId as UUID,
      anchoredAt: doc.anchoredAt,
    };
  }

  /** Relit le document WORM d'un ancrage ; `null` s'il est illisible ou invalide. */
  async readDocument(ctx: RequestContext, fileId: string): Promise<AnchorDocument | null> {
    try {
      const obj = await this.deps.storage.get(ctx, fileId as UUID);
      const bytes = await readAll(obj.stream);
      if (createHash('sha256').update(bytes).digest('hex') !== obj.sha256) return null;
      const parsed = anchorDocumentSchema.safeParse(
        JSON.parse(Buffer.from(bytes).toString('utf8')),
      );
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }
}
