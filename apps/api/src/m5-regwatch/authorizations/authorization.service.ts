/**
 * Autorisations de M5 (lot M5-05 ; §3.2, §5.3) : création (core `RegulatoryAuthorization` +
 * détail `M5AuthorizationDetail`, frais et norme calculés), modification motivée, transitions et
 * contrôles bloquants, horloge de la norme (famille B, §6), gabarits par scénario.
 *
 * Contrôles bloquants au dépôt (`submit`) :
 * - statut de petite entreprise valide à la date du dépôt si une réduction est appliquée
 *   (REQ-M5-005, `M5_SME_STATUS_INVALID`) ;
 * - `admin_submission_loa` : entente signée **et** LoA reçue (REQ-M5-001, `M5_LOA_REQUIRED`) ;
 * - `rsd_dealer_licence` : toutes les substances contrôlées du portefeuille listées (REQ-M5-009,
 *   QO-39 ; avertissement contournable avec motif, `M5_RSD_SUBSTANCES_MISSING`).
 * Un refus est audité (`status_change`, `metadata.outcome = transition_denied`) dans une
 * transaction distincte, puis l'erreur est levée.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type RequestContext,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  homologationAuthorizationCreated,
  homologationAuthorizationIssued,
  homologationAuthorizationRefused,
  homologationAuthorizationStatusChanged,
  homologationAuthorizationUpdated,
  homologationStandardClockChanged,
  homologationStandardClockExceeded,
  m5AuthorizationCreateBodySchema,
  m5AuthorizationPatchBodySchema,
  m5AuthorizationTransitionBodySchema,
  m5ClockEventBodySchema,
  m5FromTemplateBodySchema,
  type M5AuthStatus,
  type M5AuthSubtype,
  type M5Scenario,
} from '@biovigil/contracts/m5';
import {
  addDays,
  addMonths,
  dateToDay,
  diffDays,
  endOfTorontoDay,
  torontoDay,
  type IsoDay,
} from '../common/dates.js';
import { M5_PRUDENT } from '../common/flags.js';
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
import type { ReferenceService } from '../reference/reference.service.js';
import { SUBTYPE_REFERENCE } from '../reference/seed-v1.js';
import type { AuthorizationDetailRow, ClockEventRow, M5Store } from '../store/store.js';
import { raiseAlert } from '../watch/alerts.js';
import {
  M5_AUTH_TRANSITIONS,
  SYSTEM_EVENTS,
  coreStatus,
  coreType,
  defaultAuthority,
  isRsdPermit,
} from './state-machine.js';

/** Options des autorisations. */
export interface AuthorizationOptions {
  /** Organisation Biomed (titulaire des autorisations core). */
  biomedOrganizationId: UUID;
}

/** Vue d'une autorisation (contrat `m5AuthorizationSchema`). */
export type AuthorizationView = ReturnType<AuthorizationService['view']>;

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** Service des autorisations. */
export class AuthorizationService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
    private readonly reference: ReferenceService,
    private readonly options: AuthorizationOptions,
  ) {}

  // ───────────────────────────── Lecture ─────────────────────────────

  async require(id: string): Promise<AuthorizationDetailRow> {
    const r = await this.store.authorizations.get(id);
    if (!r || r.deletedAt) fail('NOT_FOUND', 'authorization_not_found', { id });
    return r;
  }

  async presentationIds(detailId: string): Promise<string[]> {
    return (await this.store.authorizationPresentations.list({ authorizationDetailId: detailId }))
      .map((x) => x.productPresentationId)
      .sort();
  }

  /** Échéance de la norme (jour 0 = accusé + norme + jours d'arrêt), fin de journée HE. */
  async standardDueAt(r: AuthorizationDetailRow): Promise<Date | null> {
    if (!r.serviceStandardCode || !r.acknowledgedAt) return null;
    const std = await this.reference.standardAt(
      r.serviceStandardCode,
      torontoDay(r.acknowledgedAt),
    );
    if (!std) return null;
    return endOfTorontoDay(
      addDays(torontoDay(r.acknowledgedAt), std.totalDays + r.clockStoppedDays),
    );
  }

  view(r: AuthorizationDetailRow, presentationIds: string[], standardDueAt: Date | null) {
    return {
      id: r.id,
      authorizationId: r.authorizationId,
      subtype: r.subtype,
      status: r.status,
      scenario: r.scenario,
      authority: r.authority as ReturnType<typeof defaultAuthority>,
      dossierNumber: r.dossierNumber,
      installationLabel: r.installationLabel,
      licensorPartnerId: r.licensorPartnerId,
      substanceIds: r.substanceIds,
      presentationIds,
      serviceStandardCode: r.serviceStandardCode,
      feeCode: r.feeCode,
      feeExpectedCad: r.feeExpectedCad === null ? null : r.feeExpectedCad.toFixed(2),
      feeSmeApplied: r.feeSmeApplied,
      feeCreditApplied: r.feeCreditApplied,
      feeInvoicedCad: r.feeInvoicedCad === null ? null : r.feeInvoicedCad.toFixed(2),
      feePaidAt: iso(r.feePaidAt),
      plannedSubmissionAt: iso(r.plannedSubmissionAt),
      submittedAt: iso(r.submittedAt),
      acknowledgedAt: iso(r.acknowledgedAt),
      clockStoppedDays: r.clockStoppedDays,
      decisionAt: iso(r.decisionAt),
      issuedAt: iso(r.issuedAt),
      expiresAt: iso(r.expiresAt),
      standardDueAt: iso(standardDueAt),
      submissionId: r.submissionId,
      conditions: r.conditions,
      notes: r.notes,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  async toView(r: AuthorizationDetailRow) {
    return this.view(r, await this.presentationIds(r.id), await this.standardDueAt(r));
  }

  async get(ctx: RequestContext, id: string) {
    await read(this.p, ctx, 'm5.authorization.read');
    return this.toView(await this.require(id));
  }

  /** Produits d'une autorisation (par ses teneurs). */
  async productIdsOf(detailId: string): Promise<string[]> {
    const out = new Set<string>();
    for (const pid of await this.presentationIds(detailId)) {
      const pres = await this.findPresentation(pid);
      if (pres) out.add(pres.productId);
    }
    return [...out].sort();
  }

  private async findPresentation(id: string) {
    for (const prod of await this.p.referentials.listProducts()) {
      const pres = prod.presentations.find((x) => x.id === id);
      if (pres) return pres;
    }
    return undefined;
  }

  async list(
    ctx: RequestContext,
    filter: {
      subtype?: M5AuthSubtype;
      status?: M5AuthStatus;
      productId?: string;
      overdueStandard?: 'true' | 'false';
    } = {},
  ) {
    await read(this.p, ctx, 'm5.authorization.read');
    const rows = (
      await this.store.authorizations.list({
        ...(filter.subtype ? { subtype: filter.subtype } : {}),
        ...(filter.status ? { status: filter.status } : {}),
      })
    ).filter((r) => !r.deletedAt);
    const out = [];
    const now = this.p.clock.now();
    for (const r of rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
      if (filter.productId && !(await this.productIdsOf(r.id)).includes(filter.productId)) continue;
      const v = await this.toView(r);
      const overdue = Boolean(v.standardDueAt && !r.decisionAt && new Date(v.standardDueAt) < now);
      if (filter.overdueStandard === 'true' && !overdue) continue;
      if (filter.overdueStandard === 'false' && overdue) continue;
      out.push(v);
    }
    return out;
  }

  // ───────────────────────────── Écriture ─────────────────────────────

  private async assertWriter(ctx: RequestContext, subtype: M5AuthSubtype, permission: string) {
    await this.p.authz.assert(ctx, permission);
    // `qp_rsd` : permis RSD seulement (§4).
    if (!ctx.actor.roles.includes('regulatory_affairs') && !isRsdPermit(subtype)) {
      fail('FORBIDDEN', 'permit_only', { subtype });
    }
  }

  /** Statut PME valide (émis ou actif, non expiré) à une date. */
  async smeStatusValidAt(day: IsoDay): Promise<boolean> {
    const rows = await this.store.authorizations.list({ subtype: 'small_business_status' });
    return rows.some(
      (r) =>
        !r.deletedAt &&
        ['issued', 'active', 'renewal_due'].includes(r.status) &&
        (!r.expiresAt || torontoDay(r.expiresAt) > day) &&
        (!r.issuedAt || torontoDay(r.issuedAt) <= day),
    );
  }

  private async computeFee(
    feeCode: string | null,
    at: IsoDay,
    sme: boolean,
    credit: boolean,
  ): Promise<number | null> {
    if (!feeCode) return null;
    const f = await this.reference.expectedFee({
      feeCode,
      at,
      smeApplied: sme,
      creditApplied: credit,
    });
    return f ? f.expectedCad : null;
  }

  async create(ctx: RequestContext, body: unknown) {
    const b = parseInput(m5AuthorizationCreateBodySchema, body);
    await this.assertWriter(ctx, b.subtype, 'm5.authorization.write');
    return this.p.transactions.run(ctx, async (tctx) => {
      const r = await this.insert(tctx, b);
      return this.toView(r);
    });
  }

  /** Insère une autorisation (dans une transaction ouverte). */
  async insert(
    tctx: TxRequestContext,
    b: {
      subtype: M5AuthSubtype;
      presentationIds: string[];
      productIds?: string[];
      scenario: M5Scenario;
      authority?: string;
      plannedSubmissionAt?: string;
      licensorPartnerId?: string;
      substanceIds: string[];
      installationLabel?: string;
      notes?: string;
    },
  ): Promise<AuthorizationDetailRow> {
    const now = this.p.clock.now();
    const ref = SUBTYPE_REFERENCE[b.subtype] ?? {};
    const planned = b.plannedSubmissionAt ? new Date(b.plannedSubmissionAt) : null;
    const feeDay = torontoDay(planned ?? now);
    const fee = ref.fee ? await this.reference.feeAt(ref.fee, feeDay) : undefined;
    const sme = Boolean(fee && fee.smeReductionPct > 0 && (await this.smeStatusValidAt(feeDay)));
    const core = await this.p.referentials.upsert(tctx, 'authorization', {
      type: coreType(b.subtype),
      status: 'draft',
      holderOrganizationId: this.options.biomedOrganizationId,
      ...(b.presentationIds.length === 1 ? { productPresentationId: b.presentationIds[0] } : {}),
    });
    const row: AuthorizationDetailRow = {
      id: newId(this.p.clock),
      authorizationId: core.id,
      subtype: b.subtype,
      status: 'planned',
      scenario: b.scenario,
      authority: b.authority ?? defaultAuthority(b.subtype),
      dossierNumber: null,
      installationLabel: b.installationLabel ?? null,
      licensorPartnerId: b.licensorPartnerId ?? null,
      substanceIds: b.substanceIds,
      serviceStandardCode: ref.standard ?? null,
      feeCode: ref.fee ?? null,
      feeExpectedCad: await this.computeFee(ref.fee ?? null, feeDay, sme, false),
      feeSmeApplied: sme,
      feeCreditApplied: false,
      feeInvoicedCad: null,
      feePaidAt: null,
      plannedSubmissionAt: planned,
      submittedAt: null,
      acknowledgedAt: null,
      clockStoppedDays: 0,
      decisionAt: null,
      issuedAt: null,
      expiresAt: null,
      submissionId: null,
      conditions: null,
      notes: b.notes ?? null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedReason: null,
    };
    await this.store.authorizations.save(tctx, row);
    for (const pid of b.presentationIds) {
      await this.store.authorizationPresentations.save(tctx, {
        authorizationDetailId: row.id,
        productPresentationId: pid,
      });
    }
    await audit(this.p, tctx, {
      action: 'create',
      entity: m5Ref('authorization', row.id),
      after: toJson({ ...row, presentationIds: b.presentationIds }),
    });
    const productIds = new Set(b.productIds ?? []);
    for (const pid of b.presentationIds) {
      const pres = await this.findPresentation(pid);
      if (pres) productIds.add(pres.productId);
    }
    await publish(this.p, tctx, homologationAuthorizationCreated, {
      authorizationId: row.id as UUID,
      subtype: row.subtype,
      productIds: [...productIds].sort() as UUID[],
      presentationIds: b.presentationIds as UUID[],
      scenario: row.scenario,
    });
    return row;
  }

  async patch(ctx: RequestContext, id: string, body: unknown) {
    const b = parseInput(m5AuthorizationPatchBodySchema, body);
    const r = await this.require(id);
    await this.assertWriter(ctx, r.subtype, 'm5.authorization.write');
    return this.p.transactions.run(ctx, async (tctx) => {
      const next: AuthorizationDetailRow = {
        ...r,
        ...(b.plannedSubmissionAt ? { plannedSubmissionAt: new Date(b.plannedSubmissionAt) } : {}),
        ...(b.dossierNumber ? { dossierNumber: b.dossierNumber } : {}),
        ...(b.installationLabel ? { installationLabel: b.installationLabel } : {}),
        ...(b.substanceIds ? { substanceIds: b.substanceIds } : {}),
        ...(b.feeInvoicedCad ? { feeInvoicedCad: Number(b.feeInvoicedCad) } : {}),
        ...(b.feePaidAt ? { feePaidAt: new Date(b.feePaidAt) } : {}),
        ...(b.conditions ? { conditions: b.conditions } : {}),
        ...(b.notes ? { notes: b.notes } : {}),
        updatedAt: this.p.clock.now(),
      };
      if (b.presentationIds) {
        const existing = new Set(await this.presentationIds(id));
        for (const pid of b.presentationIds) {
          if (!existing.has(pid)) {
            await this.store.authorizationPresentations.save(tctx, {
              authorizationDetailId: id,
              productPresentationId: pid,
            });
          }
        }
      }
      await this.store.authorizations.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'update',
        entity: m5Ref('authorization', id),
        before: toJson(r),
        after: toJson(next),
        reason: b.reason,
      });
      await publish(this.p, tctx, homologationAuthorizationUpdated, {
        authorizationId: id as UUID,
        subtype: r.subtype,
        productIds: (await this.productIdsOf(id)) as UUID[],
        presentationIds: (await this.presentationIds(id)) as UUID[],
        scenario: r.scenario,
      });
      return this.toView(next);
    });
  }

  /** Refus audité dans une transaction distincte, puis erreur typée. */
  private async deny(
    ctx: RequestContext,
    r: AuthorizationDetailRow,
    event: string,
    reason: string,
  ): Promise<never> {
    await this.p.transactions.run(ctx, (tctx) =>
      audit(this.p, tctx, {
        action: 'status_change',
        entity: m5Ref('authorization', r.id),
        before: { status: r.status },
        after: { status: r.status },
        metadata: { outcome: 'transition_denied', event, code: reason },
      }),
    );
    throw new BiovigilError('INVALID_STATE', `m5.errors.${reason.toLowerCase()}`, {
      reason,
      authorizationId: r.id,
    });
  }

  /** Substances contrôlées du portefeuille (produits suivis par M5). */
  private async portfolioControlledSubstances(): Promise<string[]> {
    const products = await this.p.referentials.listProducts();
    const subs = new Set<string>();
    for (const prod of products) {
      for (const s of prod.substanceIds) subs.add(s);
    }
    // Seules les substances visées par le RSD comptent.
    const controlled: string[] = [];
    for (const prod of await this.p.referentials.listProducts({
      rsdSchedule: [
        'annex1_narcotic',
        'annex2_part1_controlled',
        'annex2_part3_anabolic',
        'targeted',
        'restricted',
      ],
    })) {
      for (const s of prod.substanceIds) if (subs.has(s)) controlled.push(s);
    }
    return [...new Set(controlled)].sort();
  }

  private async submitChecks(
    ctx: RequestContext,
    r: AuthorizationDetailRow,
    at: Date,
    b: { overrideWarning?: boolean; reason?: string },
  ) {
    const day = torontoDay(at);
    if (r.feeSmeApplied && !(await this.smeStatusValidAt(day))) {
      await this.deny(ctx, r, 'submit', 'M5_SME_STATUS_INVALID');
    }
    if (r.subtype === 'admin_submission_loa') {
      const products = await this.productIdsOf(r.id);
      const deals = (await this.store.deals.list()).filter(
        (d) =>
          !d.deletedAt &&
          products.includes(d.productId) &&
          (!r.licensorPartnerId || d.partnerId === r.licensorPartnerId),
      );
      const ok = deals.some(
        (d) => d.stage === 'loa_received' && d.agreementSignedAt && d.loaReceivedAt,
      );
      if (!ok) await this.deny(ctx, r, 'submit', 'M5_LOA_REQUIRED');
    }
    if (r.subtype === 'rsd_dealer_licence' && M5_PRUDENT.rsdAllSubstancesAtFiling) {
      const missing = (await this.portfolioControlledSubstances()).filter(
        (s) => !r.substanceIds.includes(s),
      );
      if (missing.length && !(b.overrideWarning && b.reason)) {
        await this.deny(ctx, r, 'submit', 'M5_RSD_SUBSTANCES_MISSING');
      }
    }
  }

  async transition(ctx: RequestContext, id: string, body: unknown) {
    const b = parseInput(m5AuthorizationTransitionBodySchema, body);
    const r = await this.require(id);
    if (SYSTEM_EVENTS.includes(b.event)) fail('FORBIDDEN', 'system_event', { event: b.event });
    await this.assertWriter(ctx, r.subtype, 'm5.authorization.transition');
    if (b.event === 'waive_requirement') {
      await this.p.authz.assert(ctx, 'm5.authorization.waive_approve').catch(() => {
        // La dérogation exige l'approbation `qa` (§3.2) : un RA seul ne peut pas l'appliquer.
        fail('FORBIDDEN', 'waive_requires_qa');
      });
      if (!b.reason) fail('REASON_REQUIRED', 'reason_required');
    }
    if (['suspend', 'reinstate', 'withdraw', 'cancel'].includes(b.event) && !b.reason) {
      fail('REASON_REQUIRED', 'reason_required');
    }
    return this.apply(ctx, r, b);
  }

  /** Applique une transition (utilisateur ou système). */
  async apply(
    ctx: RequestContext,
    r: AuthorizationDetailRow,
    b: {
      event: keyof typeof M5_AUTH_TRANSITIONS;
      at?: string;
      number?: string;
      dossierNumber?: string;
      expiresAt?: string;
      documentId?: string;
      reason?: string;
      overrideWarning?: boolean;
    },
  ) {
    const to = M5_AUTH_TRANSITIONS[b.event][r.status];
    if (!to) {
      fail('INVALID_STATE', 'transition_not_allowed', { from: r.status, event: b.event });
    }
    const at = b.at ? new Date(b.at) : this.p.clock.now();
    if (b.event === 'submit') await this.submitChecks(ctx, r, at, b);
    return this.p.transactions.run(ctx, async (tctx) => {
      const next: AuthorizationDetailRow = { ...r, status: to, updatedAt: this.p.clock.now() };
      let issuedNumber: string | undefined;
      switch (b.event) {
        case 'submit': {
          next.submittedAt = at;
          // Frais recalculé à la date réelle du dépôt (versionné par date d'effet).
          next.feeExpectedCad = await this.computeFee(
            r.feeCode,
            torontoDay(at),
            r.feeSmeApplied,
            r.feeCreditApplied,
          );
          break;
        }
        case 'acknowledge':
          next.acknowledgedAt = at;
          if (b.dossierNumber) next.dossierNumber = b.dossierNumber;
          break;
        case 'request_info':
          await this.addClockEvent(tctx, r.id, 'stop', at, b.documentId);
          break;
        case 'respond': {
          const stops = (await this.store.clockEvents.list({ authorizationDetailId: r.id }))
            .filter((e) => e.kind === 'stop')
            .sort((a, c) => a.at.getTime() - c.at.getTime());
          const last = stops.at(-1);
          if (last) {
            next.clockStoppedDays =
              r.clockStoppedDays + Math.max(0, diffDays(torontoDay(last.at), torontoDay(at)));
          }
          await this.addClockEvent(tctx, r.id, 'resume', at, b.documentId);
          break;
        }
        case 'issue':
          next.issuedAt = at;
          next.decisionAt = at;
          issuedNumber = b.number;
          if (b.expiresAt) next.expiresAt = new Date(b.expiresAt);
          break;
        case 'refuse':
          next.decisionAt = at;
          break;
        case 'activate':
          next.expiresAt = next.expiresAt ?? this.defaultExpiry(next);
          break;
        default:
          break;
      }
      await this.store.authorizations.save(tctx, next);
      await this.p.referentials.upsert(
        tctx,
        'authorization',
        {
          id: r.authorizationId,
          type: coreType(r.subtype),
          status: coreStatus(to),
          holderOrganizationId: this.options.biomedOrganizationId,
          ...(issuedNumber ? { number: issuedNumber } : {}),
          ...(next.issuedAt ? { issuedAt: torontoDay(next.issuedAt) } : {}),
          ...(next.expiresAt ? { expiresAt: torontoDay(next.expiresAt) } : {}),
        },
        `m5:${b.event}`,
      );
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m5Ref('authorization', r.id),
        before: { status: r.status },
        after: toJson({ status: to, at, number: issuedNumber ?? null }),
        ...(b.reason ? { reason: b.reason } : {}),
        metadata: { event: b.event, ...(b.documentId ? { documentId: b.documentId } : {}) },
      });
      await publish(this.p, tctx, homologationAuthorizationStatusChanged, {
        authorizationId: r.id as UUID,
        from: r.status,
        to,
        at: at.toISOString(),
        ...(next.dossierNumber ? { dossierNumber: next.dossierNumber } : {}),
      });
      if (b.event === 'issue' && issuedNumber) {
        await publish(this.p, tctx, homologationAuthorizationIssued, {
          authorizationId: r.id as UUID,
          subtype: r.subtype,
          number: issuedNumber,
          issuedAt: at.toISOString(),
          ...(next.expiresAt ? { expiresAt: next.expiresAt.toISOString() } : {}),
        });
      }
      if (b.event === 'refuse') {
        await publish(this.p, tctx, homologationAuthorizationRefused, {
          authorizationId: r.id as UUID,
          occurredAt: at.toISOString(),
          actorId: ctx.actor.id,
        });
        await this.p.tasks.create(tctx, {
          type: 'm5.refusal_analysis',
          entity: m5Ref('authorization', r.id),
          assigneeRole: 'regulatory_affairs',
          dueAt: endOfTorontoDay(addDays(torontoDay(at), 10)).toISOString(),
        });
      }
      if (b.event === 'activate' && r.subtype === 'rsd_dealer_licence' && next.expiresAt) {
        await this.p.deadlines.schedule(tctx, {
          rule: 'M5_RSD_RENEWAL_PREP',
          entity: m5Ref('authorization', r.id),
          day0: torontoDay(next.expiresAt),
          day0Evidence: { note: `jour 0 : expiration de la licence RSD ${r.id}` },
        });
      }
      return this.toView(next);
    });
  }

  /**
   * 1re vente d'un DIN (REQ-M5-007) : échéance `M5_MARKET_NOTIFICATION_30D` (jour 0 = date de la
   * 1re vente) sur la déclaration de mise en marché de la teneur (créée si absente).
   */
  async recordFirstSale(ctx: RequestContext, presentationId: string, saleDay: IsoDay) {
    const pres = await this.findPresentation(presentationId);
    if (!pres) fail('NOT_FOUND', 'presentation_not_found', { presentationId });
    await this.p.authz.assert(ctx, 'm5.authorization.write');
    return this.p.transactions.run(ctx, async (tctx) => {
      let target: AuthorizationDetailRow | undefined;
      for (const r of await this.store.authorizations.list({ subtype: 'market_notification' })) {
        if (!r.deletedAt && (await this.presentationIds(r.id)).includes(presentationId)) target = r;
      }
      target ??= await this.insert(tctx, {
        subtype: 'market_notification',
        presentationIds: [presentationId],
        scenario: 'D',
        substanceIds: [],
      });
      const dl = await this.p.deadlines.schedule(tctx, {
        rule: 'M5_MARKET_NOTIFICATION_30D',
        entity: m5Ref('authorization', target.id),
        day0: saleDay,
        day0Evidence: { note: 'Date de la 1re vente du DIN' },
      });
      await audit(this.p, tctx, {
        action: 'update',
        entity: m5Ref('authorization', target.id),
        after: { firstSaleDay: saleDay, deadlineId: dl.id },
        reason: 'first_sale_recorded',
      });
      return dl;
    });
  }

  /** Expiration par défaut à l'activation : licence RSD au plus 3 ans (al. 12(1)g)). */
  private defaultExpiry(r: AuthorizationDetailRow): Date | null {
    if (!r.issuedAt) return null;
    const day = torontoDay(r.issuedAt);
    // Fin de journée (heure de l'Est) de la date d'expiration.
    if (r.subtype === 'rsd_dealer_licence') return endOfTorontoDay(addMonths(day, 36));
    if (r.subtype === 'small_business_status') return endOfTorontoDay(addMonths(day, 12));
    if (r.subtype === 'import_permit' || r.subtype === 'export_permit') {
      return endOfTorontoDay(addDays(day, 180));
    }
    return null;
  }

  private async addClockEvent(
    tctx: TxRequestContext,
    detailId: string,
    kind: string,
    at: Date,
    documentId?: string,
    note?: string,
  ): Promise<ClockEventRow> {
    const ev: ClockEventRow = {
      id: newId(this.p.clock),
      authorizationDetailId: detailId,
      kind,
      at,
      documentId: documentId ?? null,
      note: note ?? null,
    };
    await this.store.clockEvents.save(tctx, ev);
    return ev;
  }

  /** `POST /authorizations/:id/clock-events` : arrêt, reprise, avis. */
  async clockEvent(ctx: RequestContext, id: string, body: unknown) {
    const b = parseInput(m5ClockEventBodySchema, body);
    const r = await this.require(id);
    return write(this.p, ctx, 'm5.authorization.write', undefined, async (tctx) => {
      const at = new Date(b.at);
      const next = { ...r, updatedAt: this.p.clock.now() };
      if (b.kind === 'resume' || b.kind === 'response') {
        const stops = (await this.store.clockEvents.list({ authorizationDetailId: id }))
          .filter((e) => e.kind === 'stop' || e.kind === 'info_request' || e.kind === 'anc')
          .sort((a, c) => a.at.getTime() - c.at.getTime());
        const last = stops.at(-1);
        if (last) {
          next.clockStoppedDays += Math.max(0, diffDays(torontoDay(last.at), torontoDay(at)));
        }
      }
      await this.addClockEvent(tctx, id, b.kind, at, b.documentId, b.note);
      await this.store.authorizations.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'update',
        entity: m5Ref('authorization', id),
        before: { clockStoppedDays: r.clockStoppedDays },
        after: { clockStoppedDays: next.clockStoppedDays, kind: b.kind },
        reason: `clock:${b.kind}`,
      });
      await publish(this.p, tctx, homologationStandardClockChanged, {
        authorizationId: id as UUID,
        occurredAt: at.toISOString(),
        actorId: ctx.actor.id,
      });
      return this.toView(next);
    });
  }

  /**
   * Horloges de norme (famille B, §6) : pour chaque autorisation accusée sans décision dont
   * l'échéance de la norme est passée, alerte `standard_exceeded` (une fois), crédit de 25 %
   * appliqué au frais attendu et événement `homologation.standard_clock.exceeded`. Aucune escalade.
   */
  async evaluateClocks(ctx: RequestContext): Promise<{ exceeded: string[] }> {
    const now = this.p.clock.now();
    const exceeded: string[] = [];
    for (const r of await this.store.authorizations.list()) {
      if (r.deletedAt || r.decisionAt || !r.acknowledgedAt || r.status === 'clock_stopped')
        continue;
      const due = await this.standardDueAt(r);
      if (!due || due >= now) continue;
      const daysOver = Math.max(1, diffDays(torontoDay(due), torontoDay(now)));
      await this.p.transactions.run(ctx, async (tctx) => {
        const { created } = await raiseAlert(this.p, this.store, tctx, {
          type: 'standard_exceeded',
          severity: 'medium',
          dedupKey: `standard_exceeded:${r.id}:${dateToDay(due)}`,
          title: `Norme ${r.serviceStandardCode ?? ''} dépassée`,
          summary: `Échéance de la norme dépassée de ${daysOver} j (aucune décision enregistrée).`,
          entityType: 'M5AuthorizationDetail',
          entityId: r.id,
        });
        if (!created) return;
        exceeded.push(r.id);
        const next: AuthorizationDetailRow = {
          ...r,
          feeCreditApplied: true,
          feeExpectedCad: await this.computeFee(
            r.feeCode,
            torontoDay(r.submittedAt ?? r.acknowledgedAt ?? now),
            r.feeSmeApplied,
            true,
          ),
          updatedAt: now,
        };
        await this.store.authorizations.save(tctx, next);
        await audit(this.p, tctx, {
          action: 'update',
          entity: m5Ref('authorization', r.id),
          before: { feeCreditApplied: r.feeCreditApplied, feeExpectedCad: r.feeExpectedCad },
          after: { feeCreditApplied: true, feeExpectedCad: next.feeExpectedCad },
          reason: 'standard_exceeded',
        });
        await publish(this.p, tctx, homologationStandardClockExceeded, {
          authorizationId: r.id as UUID,
          standardCode: r.serviceStandardCode ?? 'UNKNOWN',
          dueAt: due.toISOString(),
          daysOver,
        });
      });
    }
    return { exceeded };
  }

  /**
   * Gabarit d'autorisations d'un produit (§5.3). Scénario D : présentation administrative (LoA)
   * par teneur ; scénario B : PADN. Par teneur aussi : déclaration de mise en marché, droit de
   * vendre, inscription à la Liste (2 formats au plus). Par produit : APP, INESSS, modification
   * de la LEPP (QO-43 : une par produit), avis d'activité stérile si stérile. Licence RSD et
   * statut PME : créés une fois pour Biomed s'ils n'existent pas.
   */
  async fromTemplate(ctx: RequestContext, body: unknown) {
    const b = parseInput(m5FromTemplateBodySchema, body);
    await this.assertWriter(ctx, 'admin_submission_loa', 'm5.authorization.write');
    const product = await this.p.referentials.getProduct(b.productId as UUID);
    return this.p.transactions.run(ctx, async (tctx) => {
      const created: AuthorizationDetailRow[] = [];
      const add = async (
        subtype: M5AuthSubtype,
        presentationIds: string[],
        substanceIds: string[] = [],
      ) =>
        created.push(
          await this.insert(tctx, {
            subtype,
            presentationIds,
            productIds: [product.id],
            scenario: b.scenario,
            substanceIds,
          }),
        );
      const perDin: M5AuthSubtype = b.scenario === 'B' ? 'ands' : 'admin_submission_loa';
      for (const pr of product.presentations) {
        await add(perDin, [pr.id]);
        await add('market_notification', [pr.id]);
        await add('right_to_sell', [pr.id]);
      }
      for (const pr of product.presentations.slice(0, 2)) await add('ramq_listing', [pr.id]);
      const all = product.presentations.map((x) => x.id);
      await add('pcpa_tpf', all);
      await add('inesss_evaluation', all);
      if (M5_PRUDENT.delAmendmentPerProduct) await add('del_amendment', all);
      if (product.sterile) await add('sterile_activity_notice', all);
      const existing = await this.store.authorizations.list();
      if (!existing.some((r) => r.subtype === 'rsd_dealer_licence' && !r.deletedAt)) {
        await add('rsd_dealer_licence', [], product.substanceIds);
      }
      if (!existing.some((r) => r.subtype === 'small_business_status' && !r.deletedAt)) {
        await add('small_business_status', []);
      }
      const views = [];
      for (const r of created) views.push(await this.toView(r));
      return views;
    });
  }
}
