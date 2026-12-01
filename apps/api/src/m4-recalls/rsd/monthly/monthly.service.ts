/**
 * Inventaire physique et rapport mensuel RSD (lot M4-15 ; RSD art. 85, CS-GD-016 ; REQ-M4-050 à
 * REQ-M4-053).
 *
 * - Inventaire physique de fin de mois : deux personnes distinctes (séparation des tâches),
 *   signature ; respecte `M4_RSD_MONTH_END_COUNT`.
 * - Génération : par substance et produit fini, solde d'ouverture (inventaire physique du mois
 *   précédent, sinon théorique) + mouvements = théorique ; comparaison avec l'inventaire physique ;
 *   **en unités et en mg** (QO-35) ; rapport « néant » sans activité ; échéance
 *   `M4_RSD_MONTHLY_REPORT_15D` (15 du mois suivant, 23 h 59 HE).
 * - Signature (`authored` du RQ ou d'un RQS) **refusée** tant qu'un écart n'est ni expliqué ni
 *   rattaché à un incident (`M4_MONTHLY_UNRECONCILED_VARIANCE`, verrou en base aussi).
 * - Transmission par M6 (XLSX + PDF, QO-35 ; adresse de la SSN) ; révision versionnée (5 j, QO-35).
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  m4AddMonths,
  m4MonthlyReportGenerateBodySchema,
  m4MonthlyReportReviseBodySchema,
  m4PhysicalCountBodySchema,
  m4QtyBaseMg,
  m4SumDecimals,
  supplyRsdCountSigned,
  supplyRsdMonthlyReportGenerated,
  supplyRsdMonthlyReportSubmitted,
} from '@biovigil/contracts/m4';
import { meetDeadlines, scheduleDeadline } from '../../common/deadlines.js';
import {
  audit,
  consumeSignature,
  iso,
  m4Fail,
  m4Ref,
  newId,
  nowIso,
  parseM4Input,
  publish,
  signatureChallenge,
  torontoDate,
  write,
  type M4Platform,
} from '../../common/platform.js';
import { m4Destination } from '../../common/submissions.js';
import type {
  InventoryLineRow,
  InventorySnapshotRow,
  MonthlyReportLineRow,
  MonthlyReportRow,
} from '../../store/model.js';
import { mustGet, type M4Store } from '../../store/store.js';

const rref = (id: UUID) => m4Ref('rsd_monthly_report', id);
const cref = (id: UUID) => m4Ref('rsd_count', id);

/** Colonnes de mouvement du rapport par type de mouvement (signe : sortie positive). */
const COLUMN_OF: Record<string, keyof MonthlyReportLineRow | undefined> = {
  receipt: 'received',
  return_in: 'received',
  transfer_in: 'received',
  import: 'imported',
  sale: 'sold',
  sample: 'sold',
  return_out: 'sold',
  transfer_out: 'sold',
  export: 'exported',
  destruction: 'destroyed',
  loss_explained: 'explainedLosses',
  loss_unexplained: 'unexplainedOrTheft',
  theft: 'unexplainedOrTheft',
  adjustment: 'used',
};

const MOVEMENT_COLUMNS = [
  'received',
  'produced',
  'sold',
  'imported',
  'exported',
  'destroyed',
  'used',
  'explainedLosses',
  'unexplainedOrTheft',
] as const;

/** Bornes UTC approximatives d'une période (dates HE `AAAA-MM-01` à fin de mois). */
function periodBounds(period: string) {
  const first = `${period}-01`;
  const next = m4AddMonths(first, 1);
  const last = new Date(Date.parse(`${next}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return { first, last, next };
}

/** Service du rapport mensuel RSD. */
export class RsdMonthlyService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
  ) {}

  // ───────────────────────────── Inventaire physique ─────────────────────────────

  async countChallenge(ctx: RequestContext, raw: Record<string, unknown>) {
    await this.p.authz.assert(ctx, 'm4.rsd_count.sign');
    const { esign: _e, ...data } = raw;
    return signatureChallenge(
      this.p,
      ctx,
      cref(data.facilityLicenceId as UUID),
      data as never,
      'authored',
    );
  }

  /** `POST /rsd/physical-counts` : dénombrement réel signé, deux personnes distinctes. */
  async physicalCount(ctx: RequestContext, raw: unknown) {
    const b = parseM4Input(m4PhysicalCountBodySchema, raw);
    return write(this.p, ctx, 'm4.rsd_count.sign', undefined, async (tctx) => {
      const { esign, ...data } = b;
      await consumeSignature(this.p, tctx, esign, 'authored', {
        entity: cref(b.facilityLicenceId as UUID),
        snapshot: data as never,
      });
      const snap: InventorySnapshotRow = {
        id: newId(this.p.clock),
        batchId: null,
        facilityLicenceId: b.facilityLicenceId as UUID,
        asOf: iso(b.asOf),
        isPhysicalCount: true,
        countedById: b.countedByPersonId as UUID,
        verifiedById: b.verifiedByPersonId as UUID,
        signedDocVersionId: null,
      };
      await this.store.insert(tctx, 'm4InventorySnapshot', snap);
      for (const l of b.lines) {
        const line: InventoryLineRow = {
          id: newId(this.p.clock),
          snapshotId: snap.id,
          lotId: l.lotId as UUID,
          location: l.location,
          qtyTheoretical: null,
          qtyPhysical: l.qtyPhysical,
          qtyBase: null,
        };
        await this.store.insert(tctx, 'm4InventoryLine', line);
      }
      await audit(this.p, tctx, {
        action: 'sign',
        entity: cref(snap.id),
        after: { asOf: snap.asOf, lines: b.lines.length },
      });
      await meetDeadlines(
        this.p,
        tctx,
        cref(b.facilityLicenceId as UUID),
        'M4_RSD_MONTH_END_COUNT',
        {
          kind: 'document_signed',
          ref: `count:${snap.id}`,
        },
      );
      await publish(this.p, tctx, supplyRsdCountSigned, {
        snapshotId: snap.id,
        facilityLicenceId: b.facilityLicenceId,
        occurredAt: nowIso(this.p.clock),
        actorId: tctx.actor.id,
      });
      return snap;
    });
  }

  /** Inventaire physique (unités par lot) arrêté dans la période d'une date de fin. */
  private async physicalAt(facility: UUID, last: string, tctx?: TxRequestContext) {
    const snaps = (
      await this.store.find('m4InventorySnapshot', { facilityLicenceId: facility }, tctx)
    )
      .filter((s) => s.isPhysicalCount && torontoDate(s.asOf) <= last)
      .sort((a, b) => (a.asOf < b.asOf ? 1 : -1));
    const snap = snaps.find((s) => torontoDate(s.asOf).slice(0, 7) === last.slice(0, 7));
    if (!snap) return undefined;
    const byLot = new Map<UUID, number>();
    for (const l of await this.store.find('m4InventoryLine', { snapshotId: snap.id }, tctx)) {
      byLot.set(l.lotId, (byLot.get(l.lotId) ?? 0) + (l.qtyPhysical ?? 0));
    }
    return { snap, byLot };
  }

  // ───────────────────────────── Génération ─────────────────────────────

  /** Calcul des lignes en unités par présentation (fonction pure sur le dépôt). */
  async computeUnits(facility: UUID, period: string, tctx?: TxRequestContext) {
    const { first, last } = periodBounds(period);
    const prevLast = new Date(Date.parse(`${first}T00:00:00Z`) - 86_400_000)
      .toISOString()
      .slice(0, 10);
    const opening = await this.physicalAt(facility, prevLast, tctx);
    const closing = await this.physicalAt(facility, last, tctx);
    const movements = await this.store.find(
      'm4StockMovement',
      { facilityLicenceId: facility },
      tctx,
    );
    const lots = new Map<UUID, UUID>();
    const ids = new Set<UUID>([
      ...movements.map((m) => m.lotId),
      ...(closing ? [...closing.byLot.keys()] : []),
      ...(opening ? [...opening.byLot.keys()] : []),
    ]);
    for (const lotId of ids) {
      const lot = await this.store.get('m4Lot', lotId, tctx);
      if (lot) lots.set(lotId, lot.productPresentationId);
    }
    const lines = new Map<UUID, Record<string, number>>();
    const line = (pp: UUID) => {
      let l = lines.get(pp);
      if (!l) {
        l = { opening: 0, physical: 0, ...Object.fromEntries(MOVEMENT_COLUMNS.map((c) => [c, 0])) };
        lines.set(pp, l);
      }
      return l;
    };
    let activity = false;
    for (const m of movements) {
      const pp = lots.get(m.lotId);
      if (!pp) continue;
      const day = torontoDate(m.occurredAt);
      const l = line(pp);
      if (day < first) {
        if (!opening) l.opening = (l.opening ?? 0) + m.qtyUnits;
        continue;
      }
      if (day > last) continue;
      activity = true;
      const col = COLUMN_OF[m.type];
      if (!col) continue;
      const qty = col === 'received' || col === 'imported' ? m.qtyUnits : -m.qtyUnits;
      l[col] = (l[col] ?? 0) + qty;
    }
    if (opening)
      for (const [lotId, q] of opening.byLot) {
        const pp = lots.get(lotId);
        if (pp) line(pp).opening = (line(pp).opening ?? 0) + q;
      }
    if (closing)
      for (const [lotId, q] of closing.byLot) {
        const pp = lots.get(lotId);
        if (pp) line(pp).physical = (line(pp).physical ?? 0) + q;
      }
    return { lines, activity, closing };
  }

  /** `POST /rsd/monthly-reports/{period}/generate`. */
  async generate(ctx: RequestContext, period: string, raw: unknown) {
    const b = parseM4Input(m4MonthlyReportGenerateBodySchema, raw);
    const facility = b.facilityLicenceId as UUID;
    return write(this.p, ctx, 'm4.rsd_monthly_report.generate', undefined, async (tctx) => {
      const versions = await this.store.find(
        'm4RsdMonthlyReport',
        { facilityLicenceId: facility, period },
        tctx,
      );
      const lastVersion = versions.sort((a, b) => a.version - b.version).at(-1);
      if (lastVersion && lastVersion.status !== 'revision_required') {
        // Un rapport existe : nouvelle version seulement après `revise`.
        m4Fail('M4_INVALID_TRANSITION', { action: 'generate', period, from: lastVersion.status });
      }
      const { lines, activity, closing } = await this.computeUnits(facility, period, tctx);
      // REQ-M4-053 : le rapport final porte l'inventaire physique arrêté à la date de fin.
      if (b.isFinal && !closing) m4Fail('M4_FINAL_REPORT_COUNT_REQUIRED', { period });
      const isNil = !activity && [...lines.values()].every((l) => (l.opening ?? 0) === 0);
      const { last } = periodBounds(period);
      const r: MonthlyReportRow = {
        id: newId(this.p.clock),
        number: `BIO-RSDRM-${period}-${facility.slice(0, 8).toUpperCase()}-V${versions.length + 1}`,
        facilityLicenceId: facility,
        period,
        isFinal: b.isFinal ?? false,
        isNil,
        version: versions.length + 1,
        revisionOfId: versions.at(-1)?.id ?? null,
        revisionReason: null,
        sourceBatchIds: [],
        physicalCountId: closing?.snap.id ?? null,
        templateVersion: 'ssn-modele-a-confirmer (QO-35)',
        documentVersionId: null,
        authoredSignatureId: null,
        deadlineId: null,
        submissionId: null,
        submittedAt: null,
        status: 'draft_generated',
        createdAt: nowIso(this.p.clock),
      };
      await this.store.insert(tctx, 'm4RsdMonthlyReport', r);
      let variance = false;
      if (!isNil) {
        for (const [pp, l] of lines) {
          const subst = await this.p.products?.designatedSubstanceOf(pp);
          const substanceId = subst?.substanceId ?? pp;
          const units = (k: string) => String(l[k] ?? 0);
          const theoretical =
            (l.opening ?? 0) +
            (l.received ?? 0) +
            (l.imported ?? 0) -
            (l.sold ?? 0) -
            (l.exported ?? 0) -
            (l.destroyed ?? 0) -
            (l.used ?? 0) -
            (l.explainedLosses ?? 0) -
            (l.unexplainedOrTheft ?? 0);
          const physical = closing ? (l.physical ?? 0) : theoretical;
          if (physical !== theoretical) variance = true;
          const fmt = (n: number, unit: 'units' | 'mg') =>
            unit === 'units' ? `${n}.000000` : m4QtyBaseMg(n, subst?.mgPerUnit ?? '0');
          for (const unit of ['units', 'mg'] as const) {
            if (unit === 'mg' && !subst) continue;
            const row: MonthlyReportLineRow = {
              id: newId(this.p.clock),
              reportId: r.id,
              substanceId,
              productPresentationId: pp,
              unit,
              opening: fmt(Number(units('opening')), unit),
              received: fmt(l.received ?? 0, unit),
              produced: fmt(0, unit),
              sold: fmt(l.sold ?? 0, unit),
              imported: fmt(l.imported ?? 0, unit),
              exported: fmt(l.exported ?? 0, unit),
              destroyed: fmt(l.destroyed ?? 0, unit),
              used: fmt(l.used ?? 0, unit),
              explainedLosses: fmt(l.explainedLosses ?? 0, unit),
              unexplainedOrTheft: fmt(l.unexplainedOrTheft ?? 0, unit),
              closingTheoretical: fmt(theoretical, unit),
              physicalCount: fmt(physical, unit),
              variance: fmt(physical - theoretical, unit),
              varianceIncidentIds: [],
            };
            await this.store.insert(tctx, 'm4RsdMonthlyReportLine', row);
          }
        }
      }
      r.status = variance ? 'reconciling' : 'draft_generated';
      const dl = await scheduleDeadline(
        this.p,
        tctx,
        'M4_RSD_MONTHLY_REPORT_15D',
        rref(r.id),
        `${last}T12:00:00.000Z`,
      );
      r.deadlineId = dl.id;
      await this.store.update(tctx, 'm4RsdMonthlyReport', r);
      await audit(this.p, tctx, {
        action: 'create',
        entity: rref(r.id),
        after: { period, isNil, version: r.version, status: r.status },
        metadata: {
          formats: String(await this.p.flags.value('RSD_MONTHLY_FORMATS')),
          units: String(await this.p.flags.value('RSD_MONTHLY_UNITS')),
        },
      });
      await publish(this.p, tctx, supplyRsdMonthlyReportGenerated, {
        reportId: r.id,
        occurredAt: nowIso(this.p.clock),
        actorId: tctx.actor.id,
      });
      return {
        ...r,
        lines: await this.store.find('m4RsdMonthlyReportLine', { reportId: r.id }, tctx),
      };
    });
  }

  /** Rattache l'écart d'une ligne à un incident RSD (ou à une perte explicable consignée). */
  async attachVariance(ctx: RequestContext, reportId: UUID, lineId: UUID, incidentId: UUID) {
    return write(
      this.p,
      ctx,
      'm4.rsd_monthly_report.generate',
      { entity: rref(reportId) },
      async (tctx) => {
        await mustGet(this.store, 'm4RsdIncident', incidentId, tctx);
        const l = await mustGet(this.store, 'm4RsdMonthlyReportLine', lineId, tctx);
        if (!l.varianceIncidentIds.includes(incidentId)) l.varianceIncidentIds.push(incidentId);
        await this.store.update(tctx, 'm4RsdMonthlyReportLine', l);
        await audit(this.p, tctx, {
          action: 'link',
          entity: rref(reportId),
          after: { lineId, incidentId },
        });
        return l;
      },
    );
  }

  /** Écarts non rattachés (≠ 0, sans incident). */
  async unreconciled(reportId: UUID, tctx?: TxRequestContext) {
    const lines = await this.store.find('m4RsdMonthlyReportLine', { reportId }, tctx);
    return lines.filter((l) => Number(l.variance) !== 0 && l.varianceIncidentIds.length === 0);
  }

  async signChallenge(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm4.rsd_monthly_report.submit');
    const r = await mustGet(this.store, 'm4RsdMonthlyReport', id);
    if ((await this.unreconciled(id)).length > 0)
      m4Fail('M4_MONTHLY_UNRECONCILED_VARIANCE', { reportId: id });
    return signatureChallenge(
      this.p,
      ctx,
      rref(id),
      { id, period: r.period, version: r.version },
      'authored',
    );
  }

  /** `POST /rsd/monthly-reports/{id}/sign` (`authored` du RQ ou d'un RQS). */
  async sign(
    ctx: RequestContext,
    id: UUID,
    raw: { esign: { challengeId: UUID; idToken: string } },
  ) {
    return write(
      this.p,
      ctx,
      'm4.rsd_monthly_report.submit',
      { entity: rref(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4RsdMonthlyReport', id, tctx);
        if (!['draft_generated', 'reconciling', 'ready_for_signature'].includes(r.status)) {
          m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'sign' });
        }
        const open = await this.unreconciled(id, tctx);
        if (open.length > 0)
          m4Fail('M4_MONTHLY_UNRECONCILED_VARIANCE', { reportId: id, lines: open.length });
        const sig = await consumeSignature(this.p, tctx, raw.esign, 'authored', {
          entity: rref(id),
          snapshot: { id, period: r.period, version: r.version },
        });
        Object.assign(r, { status: 'signed', authoredSignatureId: sig.id });
        await this.store.update(tctx, 'm4RsdMonthlyReport', r);
        await audit(this.p, tctx, {
          action: 'sign',
          entity: rref(id),
          after: { status: 'signed' },
        });
        return r;
      },
    );
  }

  /** `POST /rsd/monthly-reports/{id}/submit` : transmission par M6 (mode paquet). */
  async submit(ctx: RequestContext, id: UUID, documentVersionId: UUID) {
    await this.p.authz.assert(ctx, 'm4.rsd_monthly_report.submit', { entity: rref(id) });
    const r = await mustGet(this.store, 'm4RsdMonthlyReport', id);
    if (r.status !== 'signed')
      m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'submit' });
    const dest = m4Destination('rsd_monthly_report');
    const sub = await this.p.submissions.request({
      sourceModule: 'm4',
      sourceRef: `m4:rsd_monthly:${r.facilityLicenceId}:${r.period}:v${r.version}`,
      sourceEntity: rref(id),
      authority: dest.authority,
      ...(dest.channel ? { channelHint: dest.channel } : {}),
      documentVersionIds: [documentVersionId],
      ...(r.deadlineId ? { deadlineId: r.deadlineId } : {}),
    });
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const row = await mustGet(this.store, 'm4RsdMonthlyReport', id, tctx);
      Object.assign(row, { submissionId: sub.submissionId, documentVersionId });
      await this.store.update(tctx, 'm4RsdMonthlyReport', row);
      await audit(this.p, tctx, {
        action: 'submit',
        entity: rref(id),
        after: { submissionId: sub.submissionId, addresses: dest.addresses },
      });
      return row;
    });
  }

  /** Envoi consigné par M6 : `submitted` (ou `resubmitted`), échéance respectée. */
  /**
   * Licence RSD expirée sans renouvellement ou révoquée (`homologation.authorization.status_changed`,
   * REQ-M4-053, RSD 85(2)) : échéance du rapport final (3 mois) sur l'installation ; le rapport
   * final (`isFinal`) exige l'inventaire physique à cette date. Licence inconnue de M4 : ignorée.
   */
  async onLicenceEnded(tctx: TxRequestContext, licenceId: UUID, at: string) {
    const known =
      licenceId === this.p.options.defaultFacilityLicenceId ||
      (await this.store.find('m4InventorySnapshot', { facilityLicenceId: licenceId }, tctx))
        .length > 0;
    if (!known) return undefined;
    return scheduleDeadline(this.p, tctx, 'M4_RSD_FINAL_REPORT_3M', cref(licenceId), at, {
      note: `fin de la licence RSD ${licenceId} à ${iso(at)} (RSD 85(2))`,
      ownerRole: 'qp_rsd',
    });
  }

  async onSubmissionSent(tctx: TxRequestContext, submissionId: UUID, sentAt: string) {
    const [r] = await this.store.find('m4RsdMonthlyReport', { submissionId }, tctx);
    if (!r) return false;
    if (r.submittedAt) return true;
    Object.assign(r, {
      submittedAt: iso(sentAt),
      status: r.version > 1 ? 'resubmitted' : 'submitted',
    });
    await this.store.update(tctx, 'm4RsdMonthlyReport', r);
    if (r.isFinal) {
      await meetDeadlines(this.p, tctx, cref(r.facilityLicenceId), 'M4_RSD_FINAL_REPORT_3M', {
        kind: 'submission_ack',
        ref: `submission:${submissionId}`,
        metAt: iso(sentAt),
      });
    }
    for (const rule of ['M4_RSD_MONTHLY_REPORT_15D', 'M4_RSD_MONTHLY_RESUBMISSION']) {
      await meetDeadlines(this.p, tctx, rref(r.id), rule, {
        kind: 'submission_ack',
        ref: `submission:${submissionId}`,
        metAt: r.submittedAt as string,
      });
    }
    await publish(this.p, tctx, supplyRsdMonthlyReportSubmitted, {
      reportId: r.id,
      period: r.period,
      version: r.version,
      isNil: r.isNil,
      isFinal: r.isFinal,
    });
    return true;
  }

  /** `POST /rsd/monthly-reports/{id}/revise` : écart découvert après la transmission (5 j, QO-35). */
  async revise(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4MonthlyReportReviseBodySchema, raw);
    return write(
      this.p,
      ctx,
      'm4.rsd_monthly_report.submit',
      { entity: rref(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4RsdMonthlyReport', id, tctx);
        if (!['submitted', 'resubmitted'].includes(r.status))
          m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'revise' });
        await consumeSignature(this.p, tctx, b.esign, 'authored', {
          entity: rref(id),
          snapshot: { id, revise: b.reason },
        });
        Object.assign(r, { status: 'revision_required', revisionReason: b.reason });
        await this.store.update(tctx, 'm4RsdMonthlyReport', r);
        await scheduleDeadline(
          this.p,
          tctx,
          'M4_RSD_MONTHLY_RESUBMISSION',
          rref(id),
          b.discoveredAt,
        );
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: rref(id),
          after: { status: r.status },
          reason: b.reason,
        });
        return r;
      },
    );
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm4.rsd_monthly_report.read');
    const r = await mustGet(this.store, 'm4RsdMonthlyReport', id);
    return { ...r, lines: await this.store.find('m4RsdMonthlyReportLine', { reportId: id }) };
  }

  /** Somme exacte des lignes en mg (contrôle du double calcul, §12-2). */
  static totalMg(lines: readonly MonthlyReportLineRow[], col: keyof MonthlyReportLineRow) {
    return m4SumDecimals(lines.filter((l) => l.unit === 'mg').map((l) => String(l[col])));
  }
}
