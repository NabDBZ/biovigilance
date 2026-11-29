/**
 * Référentiel versionné des frais et des normes de service (lot M5-03 ; §5.1 `M5FeeSchedule`,
 * `M5ServiceStandard` ; REQ-M5-003 à -005, -010 à -012, -016, -017, -028).
 *
 * - Toute nouvelle version est une **proposition** ; elle n'est utilisée dans aucun calcul tant
 *   qu'une **2e personne**, différente de l'auteur, ne l'a pas vérifiée (REQ-M5-028).
 * - La version applicable à une date est la version active dont la période d'effet couvre la date
 *   (1er avril en général) ; à version égale, la plus récente.
 * - Frais attendu = tarif × (1 − réduction PME) × (1 − crédit si la norme n'est pas tenue),
 *   arrondi au cent (demi supérieur) : ex. 1 049 $ × 0,5 × 0,75 = 393,38 $.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  homologationReferenceActivated,
  homologationReferenceProposed,
  m5ReferenceProposeBodySchema,
  m5ReferenceVerifyBodySchema,
} from '@biovigil/contracts/m5';
import { dateToDay, dayToDate, type IsoDay } from '../common/dates.js';
import {
  audit,
  fail,
  m5Ref,
  newId,
  parseInput,
  publish,
  read,
  toJson,
  write,
  type M5Platform,
} from '../common/platform.js';
import type { FeeScheduleRow, M5Store, ServiceStandardRow } from '../store/store.js';
import { FEE_SEED_V1, STANDARD_SEED_V1 } from './seed-v1.js';

/** Nature du référentiel dans l'URL (`fees` | `standards`). */
export type ReferencePath = 'fees' | 'standards';

/** Vue d'une version (contrat `m5ReferenceVersionSchema`). */
export interface ReferenceVersionView {
  id: string;
  kind: 'fee' | 'standard';
  code: string;
  version: number;
  labelFr: string;
  labelEn: string;
  amountCad: string | null;
  totalDays: number | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  sourceUrl: string;
  verification: FeeScheduleRow['verification'];
  searchRecordId: string | null;
  proposedById: string;
  verifiedById: string | null;
  verifiedAt: string | null;
  status: 'proposed' | 'active' | 'superseded' | 'rejected';
}

/** Détail du calcul d'un frais attendu. */
export interface ExpectedFee {
  feeCode: string;
  version: number;
  baseCad: number;
  smeReductionPct: number;
  creditPct: number;
  expectedCad: number;
}

type AnyRow = FeeScheduleRow | ServiceStandardRow;

function isFee(r: AnyRow): r is FeeScheduleRow {
  return 'amountCad' in r;
}

/** Vue d'une ligne de référentiel. */
export function referenceView(r: AnyRow): ReferenceVersionView {
  return {
    id: r.id,
    kind: isFee(r) ? 'fee' : 'standard',
    code: r.code,
    version: r.version,
    labelFr: r.labelFr,
    labelEn: r.labelEn,
    amountCad: isFee(r) ? r.amountCad.toFixed(2) : null,
    totalDays: isFee(r) ? null : r.totalDays,
    effectiveFrom: dateToDay(r.effectiveFrom),
    effectiveTo: r.effectiveTo ? dateToDay(r.effectiveTo) : null,
    sourceUrl: r.sourceUrl,
    verification: r.verification,
    searchRecordId: r.searchRecordId,
    proposedById: r.proposedById,
    verifiedById: r.verifiedById,
    verifiedAt: r.verifiedAt ? r.verifiedAt.toISOString() : null,
    status: r.status as ReferenceVersionView['status'],
  };
}

/** Arrondi au cent, demi supérieur, sur des montants en cents entiers. */
export function computeExpectedCad(baseCad: number, smePct: number, creditPct: number): number {
  const cents = Math.round(baseCad * 100);
  const num = cents * (100 - smePct) * (100 - creditPct);
  return Math.floor(num / 10_000 + 0.5 + 1e-9) / 100;
}

function covers(r: AnyRow, day: IsoDay): boolean {
  const from = dateToDay(r.effectiveFrom);
  const to = r.effectiveTo ? dateToDay(r.effectiveTo) : undefined;
  return from <= day && (to === undefined || day < to);
}

/** Service du référentiel. */
export class ReferenceService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
  ) {}

  private table(kind: ReferencePath) {
    return kind === 'fees' ? this.store.feeSchedules : this.store.serviceStandards;
  }

  async list(ctx: RequestContext, kind: ReferencePath, code?: string) {
    await read(this.p, ctx, 'm5.dashboard.read');
    const rows = await (
      this.table(kind) as { list(w?: { code?: string }): Promise<AnyRow[]> }
    ).list(code ? { code } : undefined);
    return rows
      .sort((a, b) => a.code.localeCompare(b.code) || a.version - b.version)
      .map(referenceView);
  }

  /** Propose une nouvelle version (jamais utilisée avant vérification). */
  async propose(
    ctx: RequestContext,
    kind: ReferencePath,
    body: unknown,
  ): Promise<ReferenceVersionView> {
    const b = parseInput(m5ReferenceProposeBodySchema, body);
    if (kind === 'fees' && b.amountCad === undefined) fail('VALIDATION', 'fee_amount_required');
    if (kind === 'standards' && !b.totalDays && !b.segments?.length) {
      fail('VALIDATION', 'standard_days_required');
    }
    return write(this.p, ctx, 'm5.reference.propose', undefined, async (tctx) => {
      const row = await this.insertProposal(tctx, kind, {
        ...b,
        proposedById: ctx.actor.id,
        verification: 'to_confirm',
      });
      return referenceView(row);
    });
  }

  /**
   * Proposition détectée par un connecteur (page surveillée S14, lot M5-22) : nouvelle version
   * `proposed` du code, libellés et paramètres repris de la dernière version, auteur = compte de
   * service du connecteur. Jamais utilisée avant la vérification par une personne (REQ-M5-028).
   */
  async proposeFromConnector(
    tctx: TxRequestContext,
    kind: ReferencePath,
    b: {
      code: string;
      amountCad?: string;
      totalDays?: number;
      effectiveFrom: string;
      sourceUrl: string;
    },
  ): Promise<ReferenceVersionView | undefined> {
    const rows = (await (this.table(kind) as { list(w: { code: string }): Promise<AnyRow[]> }).list(
      { code: b.code },
    )) as AnyRow[];
    const last = [...rows].sort((x, y) => y.version - x.version)[0] as
      | (AnyRow & Record<string, unknown>)
      | undefined;
    if (!last) return undefined;
    const same =
      kind === 'fees'
        ? Number((last as unknown as FeeScheduleRow).amountCad) === Number(b.amountCad)
        : (last as unknown as ServiceStandardRow).totalDays === b.totalDays;
    if (same) return undefined;
    const pending = rows.find(
      (r) =>
        r.status === 'proposed' &&
        (kind === 'fees'
          ? Number((r as unknown as FeeScheduleRow).amountCad) === Number(b.amountCad)
          : (r as unknown as ServiceStandardRow).totalDays === b.totalDays),
    );
    if (pending) return referenceView(pending);
    const base = last as unknown as FeeScheduleRow & ServiceStandardRow;
    const row = await this.insertProposal(tctx, kind, {
      code: b.code,
      labelFr: base.labelFr,
      labelEn: base.labelEn,
      ...(kind === 'fees'
        ? {
            amountCad: b.amountCad,
            unit: base.unit,
            smeReductionPct: base.smeReductionPct,
            creditIfStdMissed: base.creditIfStdMissed,
          }
        : {
            totalDays: b.totalDays,
            startEvent: base.startEvent,
            clockStopAllowed: base.clockStopAllowed,
            authority: base.authority,
          }),
      effectiveFrom: b.effectiveFrom,
      sourceUrl: b.sourceUrl,
      proposedById: tctx.actor.id,
      verification: 'to_confirm',
    });
    return referenceView(row);
  }

  private async insertProposal(
    tctx: TxRequestContext,
    kind: ReferencePath,
    b: {
      code: string;
      labelFr: string;
      labelEn: string;
      amountCad?: string;
      unit?: string;
      smeReductionPct?: number;
      creditIfStdMissed?: number;
      billingTrigger?: string;
      payableDays?: number;
      segments?: { name: string; days: number }[];
      totalDays?: number;
      startEvent?: string;
      clockStopAllowed?: boolean;
      authority?: string;
      performanceTargetPct?: number;
      lastPublishedPerf?: string;
      effectiveFrom: string;
      sourceUrl: string;
      searchRecordId?: string;
      proposedById: string;
      verification: FeeScheduleRow['verification'];
    },
  ): Promise<AnyRow> {
    const existing = (await (
      this.table(kind) as { list(w: { code: string }): Promise<AnyRow[]> }
    ).list({
      code: b.code,
    })) as AnyRow[];
    const version = existing.reduce((m, r) => Math.max(m, r.version), 0) + 1;
    const common = {
      id: newId(this.p.clock),
      code: b.code,
      version,
      labelFr: b.labelFr,
      labelEn: b.labelEn,
      effectiveFrom: dayToDate(b.effectiveFrom),
      effectiveTo: null,
      sourceUrl: b.sourceUrl,
      verification: b.verification,
      searchRecordId: b.searchRecordId ?? null,
      proposedById: b.proposedById,
      verifiedById: null,
      verifiedAt: null,
      status: 'proposed',
    };
    let row: AnyRow;
    if (kind === 'fees') {
      row = await this.store.feeSchedules.save(tctx, {
        ...common,
        amountCad: Number(b.amountCad ?? '0'),
        unit: b.unit ?? 'per_submission',
        smeReductionPct: b.smeReductionPct ?? 0,
        creditIfStdMissed: b.creditIfStdMissed ?? 0,
        billingTrigger: b.billingTrigger ?? null,
        payableDays: b.payableDays ?? null,
      });
    } else {
      const segments = b.segments ?? [{ name: 'total', days: b.totalDays ?? 0 }];
      row = await this.store.serviceStandards.save(tctx, {
        ...common,
        authority: b.authority ?? 'HC_PDD',
        segments,
        totalDays: b.totalDays ?? segments.reduce((s, x) => s + x.days, 0),
        startEvent: b.startEvent ?? 'acknowledged',
        clockStopAllowed: b.clockStopAllowed ?? true,
        performanceTargetPct: b.performanceTargetPct ?? null,
        lastPublishedPerf: b.lastPublishedPerf ?? null,
      });
    }
    const entity = m5Ref(kind === 'fees' ? 'fee_schedule' : 'service_standard', row.id);
    await audit(this.p, tctx, { action: 'create', entity, after: toJson(referenceView(row)) });
    await publish(this.p, tctx, homologationReferenceProposed, {
      referenceId: row.id as UUID,
      kind: kind === 'fees' ? 'fee' : 'standard',
      occurredAt: this.p.clock.now().toISOString(),
      actorId: tctx.actor.id,
    });
    return row;
  }

  /** Vérification par une 2e personne (≠ auteur) : `confirmed` active, `rejected` écarte. */
  async verify(
    ctx: RequestContext,
    kind: ReferencePath,
    id: string,
    body: unknown,
  ): Promise<ReferenceVersionView> {
    const b = parseInput(m5ReferenceVerifyBodySchema, body);
    const entity = m5Ref(kind === 'fees' ? 'fee_schedule' : 'service_standard', id);
    return write(this.p, ctx, 'm5.reference.verify', { entity }, async (tctx) => {
      const table = this.table(kind) as {
        get(k: string): Promise<AnyRow | undefined>;
        list(w: { code: string }): Promise<AnyRow[]>;
        save(t: TxRequestContext, r: AnyRow): Promise<AnyRow>;
      };
      const row = await table.get(id);
      if (!row) fail('NOT_FOUND', 'reference_not_found', { id });
      if (row.status !== 'proposed') fail('INVALID_STATE', 'reference_not_proposed', { id });
      if (row.proposedById === ctx.actor.id) {
        fail('FORBIDDEN', 'four_eyes_required', { id });
      }
      if (b.decision === 'rejected' && !b.reason) fail('REASON_REQUIRED', 'reason_required');
      const now = this.p.clock.now();
      const next: AnyRow = {
        ...row,
        verifiedById: ctx.actor.id,
        verifiedAt: now,
        // `verification` décrit la source (confirmée ou « à confirmer ») ; la double
        // vérification de la saisie est portée par `verifiedById` et l'état.
        verification: row.verification,
        status: b.decision === 'confirmed' ? 'active' : 'rejected',
      };
      if (b.decision === 'confirmed') {
        // La version active précédente (date d'effet antérieure, sans fin) se termine à la date
        // d'effet de la nouvelle ; une version de même date d'effet est remplacée.
        for (const other of await table.list({ code: row.code })) {
          if (other.id === row.id || other.status !== 'active') continue;
          if (other.effectiveFrom.getTime() === row.effectiveFrom.getTime()) {
            await table.save(tctx, { ...other, status: 'superseded' } as AnyRow);
          } else if (other.effectiveFrom < row.effectiveFrom && !other.effectiveTo) {
            await table.save(tctx, { ...other, effectiveTo: row.effectiveFrom } as AnyRow);
          }
        }
      }
      await table.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'verify_second_person',
        entity,
        before: { status: row.status },
        after: { status: next.status, verification: next.verification },
        ...(b.reason ? { reason: b.reason } : {}),
      });
      if (b.decision === 'confirmed') {
        await publish(this.p, tctx, homologationReferenceActivated, {
          kind: kind === 'fees' ? 'fee' : 'standard',
          code: row.code,
          version: row.version,
          effectiveFrom: dateToDay(row.effectiveFrom),
        });
      }
      return referenceView(next);
    });
  }

  /** Version **active** applicable à une date (jamais une proposition non vérifiée). */
  async feeAt(code: string, day: IsoDay): Promise<FeeScheduleRow | undefined> {
    const rows = await this.store.feeSchedules.list({ code, status: 'active' });
    return rows.filter((r) => covers(r, day)).sort((a, b) => b.version - a.version)[0];
  }

  /** Norme de service active applicable à une date. */
  async standardAt(code: string, day: IsoDay): Promise<ServiceStandardRow | undefined> {
    const rows = await this.store.serviceStandards.list({ code, status: 'active' });
    return rows.filter((r) => covers(r, day)).sort((a, b) => b.version - a.version)[0];
  }

  /** Frais attendu à une date (PME, crédit). `undefined` si aucune version active. */
  async expectedFee(input: {
    feeCode: string;
    at: IsoDay;
    smeApplied: boolean;
    creditApplied: boolean;
  }): Promise<ExpectedFee | undefined> {
    const fee = await this.feeAt(input.feeCode, input.at);
    if (!fee) return undefined;
    const sme = input.smeApplied ? fee.smeReductionPct : 0;
    const credit = input.creditApplied ? fee.creditIfStdMissed : 0;
    return {
      feeCode: fee.code,
      version: fee.version,
      baseCad: fee.amountCad,
      smeReductionPct: sme,
      creditPct: credit,
      expectedCad: computeExpectedCad(fee.amountCad, sme, credit),
    };
  }

  /**
   * Charge le référentiel initial (§5.6) comme propositions de `proposedById`, puis, si
   * `verifiedBy` est fourni (2e personne), les vérifie. Idempotent par (code, date d'effet).
   */
  async seedV1(
    proposer: RequestContext,
    verifier?: RequestContext,
  ): Promise<{ proposed: number; activated: number }> {
    let proposed = 0;
    const ids: { kind: ReferencePath; id: string }[] = [];
    await write(this.p, proposer, 'm5.reference.propose', undefined, async (tctx) => {
      for (const f of FEE_SEED_V1) {
        const existing = await this.store.feeSchedules.list({ code: f.code });
        for (const a of f.amounts) {
          if (existing.some((r) => dateToDay(r.effectiveFrom) === a.from)) continue;
          const row = await this.insertProposal(tctx, 'fees', {
            code: f.code,
            labelFr: f.labelFr,
            labelEn: f.labelEn,
            amountCad: a.cad.toFixed(2),
            unit: f.unit,
            smeReductionPct: f.smeReductionPct,
            creditIfStdMissed: f.creditIfStdMissed,
            ...(f.billingTrigger ? { billingTrigger: f.billingTrigger } : {}),
            ...(f.payableDays ? { payableDays: f.payableDays } : {}),
            effectiveFrom: a.from,
            sourceUrl: f.sourceUrl,
            proposedById: proposer.actor.id,
            verification: f.verification,
          });
          ids.push({ kind: 'fees', id: row.id });
          proposed += 1;
        }
      }
      for (const s of STANDARD_SEED_V1) {
        if ((await this.store.serviceStandards.list({ code: s.code })).length) continue;
        const row = await this.insertProposal(tctx, 'standards', {
          code: s.code,
          labelFr: s.labelFr,
          labelEn: s.labelEn,
          segments: s.segments,
          startEvent: s.startEvent,
          clockStopAllowed: s.clockStopAllowed,
          authority: s.authority,
          ...(s.performanceTargetPct ? { performanceTargetPct: s.performanceTargetPct } : {}),
          ...(s.lastPublishedPerf ? { lastPublishedPerf: s.lastPublishedPerf } : {}),
          effectiveFrom: '2026-04-01',
          sourceUrl: s.sourceUrl,
          proposedById: proposer.actor.id,
          verification: s.verification,
        });
        ids.push({ kind: 'standards', id: row.id });
        proposed += 1;
      }
    });
    let activated = 0;
    if (verifier) {
      for (const { kind, id } of ids) {
        await this.verify(verifier, kind, id, { decision: 'confirmed' });
        activated += 1;
      }
    }
    return { proposed, activated };
  }
}
