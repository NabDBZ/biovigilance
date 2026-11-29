/**
 * Fin d'un rappel : vérifications d'efficacité, réconciliation par lot, rapport final (lot M4-09 ;
 * M4 §3.1 C-7 à C-10 ; REQ-M4-009, REQ-M4-010, REQ-M4-012).
 *
 * - Vérifications d'efficacité documentées (dates, moyens, compteurs, résultat).
 * - Réconciliation par lot : distribué, retourné (retours reçus du lot ou quantités déclarées
 *   par les destinataires), détruit (destructions consignées du rappel), introuvable.
 * - Rapport final (30 j) : exige que tous les destinataires aient été avisés ; la réconciliation
 *   est figée dans `m4_recall_lot` au moment du rapport.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  m4EffectivenessCheckBodySchema,
  type m4RecallReconciliationSchema,
} from '@biovigil/contracts/m4';
import type { z } from 'zod';
import {
  audit,
  iso,
  m4Fail,
  m4Ref,
  newId,
  parseM4Input,
  write,
  type M4Platform,
} from '../../common/platform.js';
import type { EffectivenessCheckRow } from '../../store/model.js';
import { mustGet, type M4Store } from '../../store/store.js';
import type { RecallService } from '../core/recall.service.js';

/** Vue de la réconciliation. */
export type ReconciliationView = z.infer<typeof m4RecallReconciliationSchema>;

/** Quantités retournées et détruites par lot (fournies par les retours et les destructions). */
export interface RecallRecoverySource {
  returnedByLot(recallId: UUID, tctx?: TxRequestContext): Promise<Map<UUID, number>>;
  destroyedByLot(recallId: UUID, tctx?: TxRequestContext): Promise<Map<UUID, number>>;
}

const recallRef = (id: UUID) => m4Ref('recall', id);

/** Service de fin de rappel. */
export class RecallCloseoutService {
  /** Sources des retours (M4-10) et des destructions (M4-16), branchées par l'assemblage. */
  recovery: RecallRecoverySource | undefined;

  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
    private readonly recalls: RecallService,
  ) {}

  /** `POST /recalls/{id}/effectiveness-checks`. */
  async addCheck(ctx: RequestContext, id: UUID, raw: unknown): Promise<EffectivenessCheckRow> {
    const body = parseM4Input(m4EffectivenessCheckBodySchema, raw);
    return write(this.p, ctx, 'm4.recall.manage', { entity: recallRef(id) }, async (tctx) => {
      const r = await mustGet(this.store, 'm4Recall', id, tctx);
      if (!['in_progress', 'ended'].includes(r.status)) {
        m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'effectiveness_check' });
      }
      const row: EffectivenessCheckRow = {
        id: newId(this.p.clock),
        recallId: id,
        performedAt: iso(body.performedAt),
        performedById: ctx.actor.id,
        method: body.method,
        consigneesTotal: body.consigneesTotal,
        notified: body.notified,
        responded: body.responded,
        nonResponders: body.nonResponders,
        result: body.result,
        notes: body.notes ?? null,
      };
      await this.store.insert(tctx, 'm4EffectivenessCheck', row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: recallRef(id),
        after: { effectivenessCheck: row.id, result: row.result, nonResponders: row.nonResponders },
      });
      return row;
    });
  }

  checks(id: UUID) {
    return this.store.find('m4EffectivenessCheck', { recallId: id });
  }

  /** `GET /recalls/{id}/reconciliation`. */
  async reconciliation(
    ctx: RequestContext | undefined,
    id: UUID,
    tctx?: TxRequestContext,
  ): Promise<ReconciliationView> {
    if (ctx) await this.p.authz.assert(ctx, 'm4.recall.read');
    const lots = await this.store.find('m4RecallLot', { recallId: id }, tctx);
    const consignees = await this.store.find('m4RecallConsignee', { recallId: id }, tctx);
    const returned = (await this.recovery?.returnedByLot(id, tctx)) ?? new Map<UUID, number>();
    const destroyed = (await this.recovery?.destroyedByLot(id, tctx)) ?? new Map<UUID, number>();
    // Sans retour reçu : quantités déclarées par les destinataires (rappel d'un seul lot).
    const declared = consignees.reduce((s, c) => s + c.qtyReturned, 0);
    return {
      recallId: id,
      lots: lots.map((l) => {
        const ret = returned.get(l.lotId) ?? (lots.length === 1 ? declared : 0);
        const des = destroyed.get(l.lotId) ?? 0;
        return {
          lotId: l.lotId,
          distributed: l.qtyDistributedCa,
          returned: ret,
          destroyed: des,
          unaccounted: l.qtyDistributedCa - ret - l.qtyConsumedOrUnrecoverable,
        };
      }),
    };
  }

  /**
   * Rapport final (REQ-M4-010) : tous les destinataires avisés, réconciliation figée, puis
   * demande de soumission à M6 (`final_30d`).
   */
  async finalReport(ctx: RequestContext, id: UUID, documentVersionId: UUID) {
    await write(this.p, ctx, 'm4.recall.communicate', { entity: recallRef(id) }, async (tctx) => {
      const r = await mustGet(this.store, 'm4Recall', id, tctx);
      if (r.status !== 'ended')
        m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'final' });
      const consignees = await this.store.find('m4RecallConsignee', { recallId: id }, tctx);
      const unnotified = consignees.filter((c) => !c.notifiedAt).length;
      if (unnotified > 0) m4Fail('M4_MISSING_FIELD', { field: 'notifiedAt', unnotified });
      const rec = await this.reconciliation(undefined, id, tctx);
      for (const lot of await this.store.find('m4RecallLot', { recallId: id }, tctx)) {
        const line = rec.lots.find((x) => x.lotId === lot.lotId);
        if (!line) continue;
        Object.assign(lot, {
          qtyReturned: line.returned,
          qtyDestroyed: line.destroyed,
          qtyUnaccounted: line.unaccounted,
        });
        await this.store.update(tctx, 'm4RecallLot', lot);
      }
      await audit(this.p, tctx, {
        action: 'update',
        entity: recallRef(id),
        after: { reconciliation: rec.lots },
        reason: 'réconciliation figée au rapport final (REQ-M4-010)',
      });
    });
    return this.recalls.createHcReport(ctx, id, { type: 'final_30d', documentVersionId });
  }
}
