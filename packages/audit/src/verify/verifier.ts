/**
 * Vérification de la chaîne d'audit (M0-19 ; M0 §7.1.4, §12.2 ; REQ-M0-020, REQ-M0-022,
 * REQ-M0-051).
 *
 * Pour chaque événement de l'intervalle, par lots ordonnés par `seq` :
 * - `seq` est contigu (un événement supprimé est signalé au numéro manquant) ;
 * - `prev_hash` égale le hachage de l'événement précédent (64 zéros pour `seq = 1`) ;
 * - le hachage recalculé (JCS + SHA-256) égale le hachage stocké.
 *
 * Puis chaque ancrage de l'intervalle est confronté à la chaîne **et** à son document WORM : un
 * ancrage qui ne correspond plus signale une réécriture cohérente de la chaîne ; la rupture est
 * alors placée au premier `seq` qui suit le dernier ancrage concordant. Un ancrage au-delà de la
 * tête signale une troncature.
 *
 * `verifyAndReport` publie `core.audit.chain_verified` ou `core.audit.chain_verification_failed`
 * (incident critique pour M7) dans l'outbox et, si l'audit est fourni, consigne la vérification
 * et son résultat dans la piste (`verify_chain`, M0 §12.1 ; contrats 0.3.0), dans une même
 * transaction. L'événement `verify_chain` suit l'intervalle vérifié : il est couvert par la
 * vérification suivante.
 *
 * @packageDocumentation
 */
import {
  AUDIT_CHAIN_ENTITY_TYPE,
  AUDIT_GENESIS_HASH,
  BiovigilError,
  coreAuditChainVerificationFailed,
  coreAuditChainVerified,
  type AuditService,
  type ChainVerificationResult,
  type EventBus,
  type RequestContext,
} from '@biovigil/contracts';
import { uuidv7, type SqlClient, type TransactionRunner } from '@biovigil/security';
import type { AnchorDocument, AuditAnchorRecord } from '../anchor/anchorer.js';
import { computeAuditHash } from '../record/canonical.js';
import { AUDIT_ROW_COLUMNS, fromRow, type AuditRow } from '../query/rows.js';

/** Planification de la vérification complète : chaque jour à 02:00, heure de l'Est (M0 §12.2). */
export const AUDIT_VERIFY_CRON = '0 2 * * *';
/** Fuseau de la planification. */
export const AUDIT_JOBS_TIMEZONE = 'America/Toronto';

/** Accès aux ancrages pour la vérification. */
export interface AnchorSource {
  list(range: { fromSeq?: bigint; toSeq?: bigint }): Promise<AuditAnchorRecord[]>;
  /** Document WORM d'un ancrage, par `fileId` (`null` s'il est illisible). */
  readDocument(fileId: string): Promise<AnchorDocument | null>;
}

/** Dépendances de la vérification. */
export interface AuditChainVerifierDeps {
  db: SqlClient;
  anchors?: AnchorSource;
  /** Taille des lots lus (défaut : 1 000). */
  batchSize?: number;
}

/** Dépendances de la publication du résultat. */
export interface VerificationReportDeps {
  events: EventBus;
  transactions: TransactionRunner;
  /** Piste d'audit : consigne `verify_chain` (facultatif). */
  audit?: Pick<AuditService, 'record'>;
}

const min = (a: bigint | undefined, b: bigint) => (a === undefined || b < a ? b : a);

/** Vérificateur de la chaîne d'audit. */
export class AuditChainVerifier {
  constructor(private readonly deps: AuditChainVerifierDeps) {}

  /** Vérifie l'intervalle `[fromSeq, toSeq]` (défaut : toute la chaîne). */
  async verify(range: { fromSeq?: bigint; toSeq?: bigint } = {}): Promise<ChainVerificationResult> {
    if ((range.fromSeq ?? 1n) < 0n || (range.toSeq ?? 0n) < 0n) {
      throw new BiovigilError('VALIDATION', 'errors.audit.bad_range');
    }
    const [{ s: headText } = { s: null }] = await this.deps.db.$queryRawUnsafe<
      { s: string | null }[]
    >('SELECT max(seq)::text AS s FROM audit_events');
    const head = headText === null ? 0n : BigInt(headText);
    const from = range.fromSeq !== undefined && range.fromSeq > 1n ? range.fromSeq : 1n;
    const to = range.toSeq !== undefined && range.toSeq < head ? range.toSeq : head;
    if (range.fromSeq !== undefined && range.toSeq !== undefined && range.fromSeq > range.toSeq) {
      throw new BiovigilError('VALIDATION', 'errors.audit.bad_range');
    }

    let firstBroken: bigint | undefined;
    const anchors = this.deps.anchors
      ? await this.deps.anchors.list({
          fromSeq: from,
          ...(range.toSeq !== undefined ? { toSeq: range.toSeq } : {}),
        })
      : [];
    const wanted = new Set(anchors.map((a) => a.upToSeq));
    const hashes = new Map<bigint, string>();

    if (head > 0n && from <= to) {
      let prev = AUDIT_GENESIS_HASH;
      let expected = from;
      if (from > 1n) {
        const rows = await this.deps.db.$queryRawUnsafe<{ hash: string }[]>(
          'SELECT hash::text AS hash FROM audit_events WHERE seq = $1::bigint',
          (from - 1n).toString(),
        );
        if (rows[0]) prev = rows[0].hash;
        else firstBroken = from; // prédécesseur absent : le chaînage de `from` est invérifiable
      }
      const batch = this.deps.batchSize ?? 1000;
      let cursor = from - 1n;
      for (;;) {
        const rows = await this.deps.db.$queryRawUnsafe<AuditRow[]>(
          `SELECT ${AUDIT_ROW_COLUMNS} FROM audit_events a
            WHERE a.seq > $1::bigint AND a.seq <= $2::bigint ORDER BY a.seq LIMIT ${batch}`,
          cursor.toString(),
          to.toString(),
        );
        for (const r of rows) {
          const e = fromRow(r);
          if (e.seq !== expected) {
            firstBroken = min(firstBroken, expected); // événement manquant
          } else if (e.prevHash !== prev || computeAuditHash(e) !== e.hash) {
            firstBroken = min(firstBroken, e.seq);
          }
          if (wanted.has(e.seq)) hashes.set(e.seq, e.hash);
          prev = e.hash;
          expected = e.seq + 1n;
          cursor = e.seq;
        }
        if (rows.length < batch) break;
      }
      if (expected <= to) firstBroken = min(firstBroken, expected); // queue supprimée
    }

    // Ancrages : chaîne, ligne `audit_anchors` et document WORM doivent concorder.
    let anchorsMatched = 0;
    let lastGood = from - 1n;
    const source = this.deps.anchors;
    for (const a of anchors) {
      if (!source) break;
      if (a.upToSeq > head) {
        firstBroken = min(firstBroken, head + 1n); // troncature après un ancrage
        continue;
      }
      const doc = await source.readDocument(a.fileId);
      const ok =
        doc !== null &&
        doc.upToSeq === a.upToSeq.toString() &&
        doc.lastHash === a.lastHash &&
        hashes.get(a.upToSeq) === doc.lastHash;
      if (ok) {
        anchorsMatched++;
        lastGood = a.upToSeq > lastGood ? a.upToSeq : lastGood;
      } else {
        firstBroken = min(firstBroken, lastGood + 1n);
      }
    }

    return {
      ok: firstBroken === undefined,
      checkedFrom: (head === 0n ? 0n : from).toString(),
      checkedTo: to.toString(),
      ...(firstBroken !== undefined ? { firstBrokenSeq: firstBroken.toString() } : {}),
      anchorsMatched,
    };
  }

  /** Vérifie puis publie le résultat (`core.audit.chain_verified` / `…_verification_failed`). */
  async verifyAndReport(
    ctx: RequestContext,
    report: VerificationReportDeps,
    range: { fromSeq?: bigint; toSeq?: bigint } = {},
  ): Promise<ChainVerificationResult> {
    const result = await this.verify(range);
    const payload = {
      fromSeq: result.checkedFrom,
      toSeq: result.checkedTo,
      ...(result.firstBrokenSeq !== undefined ? { firstBrokenSeq: result.firstBrokenSeq } : {}),
    };
    await report.transactions.run(ctx, async (tctx) => {
      if (report.audit) {
        await report.audit.record(tctx, {
          action: 'verify_chain',
          entity: { module: 'm0', type: AUDIT_CHAIN_ENTITY_TYPE, id: uuidv7() },
          metadata: { ...payload, ok: result.ok, anchorsMatched: result.anchorsMatched },
        });
      }
      await (result.ok
        ? report.events.publish(tctx, coreAuditChainVerified, payload)
        : report.events.publish(tctx, coreAuditChainVerificationFailed, payload));
    });
    return result;
  }
}
