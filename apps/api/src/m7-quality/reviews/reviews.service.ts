/**
 * Revues techniques d'exploitation (M7-20 ; REQ-M7-012, REQ-M7-014, REQ-M7-016, REQ-M7-017,
 * REQ-M7-021).
 *
 * - **Revue périodique** d'un système (Annexe 11 §11) : intrants agrégés de la période
 *   (changements, déviations, CAPA ouvertes, incidents de confidentialité, tests de restauration),
 *   conclusion ; échéance `M7_PERIODIC_REVIEW` marquée `met` puis replanifiée.
 * - **Revue de la piste d'audit** (PI 041-1 §9.8) : échantillon ciblé ou aléatoire ; la chaîne de
 *   hachage de M0 est **vérifiée par le serveur** (`AuditService.verifyChain`) : une rupture ouvre
 *   une déviation `system_incident` avec CAPA requise d'office (incident critique).
 * - **Revue des accès** (Annexe 11 §12) et **test de restauration** (trimestriel) : un test dont
 *   l'intégrité échoue ouvre une déviation.
 * Chaque revue marque `met` l'échéance de son programme et replanifie la suivante ; l'exécutant
 * n'est jamais le réviseur.
 *
 * @packageDocumentation
 */
import type { IsoInstant, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  m7ReviewBodySchema,
  validationPeriodicReviewCompleted,
  type M7ReviewKind,
} from '@biovigil/contracts/m7';
import type { DeviationsService } from '../deviations/deviations.service.js';
import {
  audit,
  iso,
  m7Fail,
  m7Ref,
  newId,
  parseM7Input,
  publish,
  write,
  type M7Platform,
} from '../common/platform.js';
import { addDays, isoOrNull, meetRule, scheduleRule } from '../common/records.js';
import type { M7Store, M7Table } from '../store/store.js';

/** Table, règle d'échéance et type d'entité de chaque revue. */
export const M7_REVIEW_KINDS: Record<
  M7ReviewKind,
  { table: M7Table; rule: string; entity: string; path: string }
> = {
  periodic_review: {
    table: 'm7PeriodicReview',
    rule: 'M7_PERIODIC_REVIEW',
    entity: 'periodic_review',
    path: 'periodic-reviews',
  },
  audit_trail_review: {
    table: 'm7AuditTrailReview',
    rule: 'M7_AUDIT_TRAIL_REVIEW',
    entity: 'audit_trail_review',
    path: 'audit-trail-reviews',
  },
  access_review: {
    table: 'm7AccessReview',
    rule: 'M7_ACCESS_REVIEW',
    entity: 'access_review',
    path: 'access-reviews',
  },
  restore_test: {
    table: 'm7BackupRestoreTest',
    rule: 'M7_RESTORE_TEST',
    entity: 'restore_test',
    path: 'restore-tests',
  },
};

/** Entité « programme » d'une revue récurrente (porte l'échéance roulante). */
export const M7_REVIEW_PROGRAM_IDS: Record<Exclude<M7ReviewKind, 'periodic_review'>, UUID> = {
  audit_trail_review: '01900000-0000-7000-8000-00000000a701' as UUID,
  access_review: '01900000-0000-7000-8000-00000000a702' as UUID,
  restore_test: '01900000-0000-7000-8000-00000000a703' as UUID,
};

/** Entité portant l'échéance d'une revue (système ou programme). */
export function programRef(kind: M7ReviewKind, systemId?: string) {
  return kind === 'periodic_review'
    ? m7Ref('system', systemId as string)
    : m7Ref(M7_REVIEW_KINDS[kind].entity, M7_REVIEW_PROGRAM_IDS[kind]);
}

type Row = Record<string, unknown> & { id: string };

function view(kind: M7ReviewKind, r: Row) {
  const performedById = (r.performedById ?? r.reviewerId) as string;
  const performedAt = isoOrNull(r.performedAt ?? r.reviewedAt ?? r.completedAt) as string;
  const summary =
    kind === 'periodic_review'
      ? String(r.conclusion)
      : kind === 'audit_trail_review'
        ? `${String(r.method)} ; n=${String(r.sampleSize)} ; chaîne ${r.hashChainOk ? 'intacte' : 'rompue'}`
        : kind === 'access_review'
          ? `${String(r.usersChecked)} comptes ; ${String(r.removals)} retraits`
          : `${String(r.scope)} ; intégrité ${r.integrityOk ? 'vérifiée' : 'en échec'} ; RTO ${String(r.rtoMinutes)} min`;
  return {
    id: r.id,
    kind,
    performedById,
    performedAt,
    reviewedById: (r.reviewedById as string | null | undefined) ?? null,
    deviationId: (r.deviationId as string | null | undefined) ?? null,
    summary,
  };
}

/** Service des revues techniques. */
export class ReviewsService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
    private readonly deviations: DeviationsService,
  ) {}

  async list(ctx: RequestContext, kind: M7ReviewKind) {
    await this.p.authz.assert(ctx, 'm7.review.manage');
    const rows = await this.store.list<Row>(M7_REVIEW_KINDS[kind].table);
    return { items: rows.map((r) => view(kind, r)), nextCursor: null };
  }

  /** `POST /<revues>` : consigne une revue, marque `met` son échéance et replanifie. */
  async record(ctx: RequestContext, kind: M7ReviewKind, raw: unknown) {
    const body = parseM7Input(m7ReviewBodySchema, raw);
    if (body.kind !== kind) m7Fail('invalid_input', { field: 'kind' });
    const now = this.p.clock.now();
    const def = M7_REVIEW_KINDS[kind];
    let row: Row = { id: newId(this.p.clock) };
    let failure: string | null = null;
    let systemId: string | undefined;
    let nextDue: Date | undefined;
    switch (body.kind) {
      case 'periodic_review': {
        const sys = await this.store.get<{ id: string; gxpImpact: boolean }>(
          'm7SystemInventoryItem',
          body.systemId,
        );
        if (!sys) m7Fail('not_found', { entity: 'system' });
        systemId = sys.id;
        row = {
          ...row,
          systemId: sys.id,
          periodFrom: new Date(`${body.periodFrom}T00:00:00Z`),
          periodTo: new Date(`${body.periodTo}T23:59:59Z`),
          inputs: await this.aggregate(
            new Date(`${body.periodFrom}T00:00:00Z`),
            new Date(`${body.periodTo}T23:59:59Z`),
          ),
          conclusion: body.conclusion,
          documentVersionId: body.documentVersionId ?? null,
          dueAt: now,
          completedAt: now,
        };
        nextDue = addDays(now, 365);
        if (body.conclusion === 'revalidation_required') failure = 'revalidation_required';
        break;
      }
      case 'audit_trail_review': {
        const chain = await this.p.audit.verifyChain();
        const ok = body.hashChainOk && chain.ok;
        row = {
          ...row,
          scope: body.scope,
          method: body.method,
          sampleQuery: { method: body.method, scope: body.scope, at: iso(now) },
          sampleSize: body.sampleSize,
          hashChainOk: ok,
          findings: body.findings ?? null,
          reviewerId: ctx.actor.id,
          reviewedAt: now,
          deviationId: null,
        };
        if (!ok) failure = 'hash_chain_broken';
        break;
      }
      case 'access_review':
        row = {
          ...row,
          periodTo: new Date(`${body.periodTo}T23:59:59Z`),
          usersChecked: body.usersChecked,
          removals: body.removals,
          findings: body.findings ?? null,
          reviewerId: ctx.actor.id,
          reviewedAt: now,
        };
        break;
      case 'restore_test':
        row = {
          ...row,
          performedAt: now,
          backupDate: new Date(`${body.backupDate}T00:00:00Z`),
          scope: body.scope,
          rtoMinutes: body.rtoMinutes,
          rpoMinutes: body.rpoMinutes,
          integrityOk: body.integrityOk,
          evidenceRefs: body.evidenceFileIds.map((f) => `file:${f}`),
          performedById: ctx.actor.id,
          reviewedById: null,
        };
        if (!body.integrityOk) failure = 'restore_integrity_failed';
        break;
    }
    return write(this.p, ctx, 'm7.review.manage', async (tctx) => {
      let deviationId: string | null = null;
      if (failure && failure !== 'revalidation_required') {
        deviationId = await this.openIncident(tctx, kind, failure, ctx.actor.id);
        if (kind === 'audit_trail_review') row.deviationId = deviationId;
      }
      const saved = await this.store.insert<Row>(tctx, def.table, row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref(def.entity, saved.id),
        after: { kind, ...(failure ? { failure } : {}), ...(deviationId ? { deviationId } : {}) },
      });
      const ref = programRef(kind, systemId);
      await meetRule(this.p, tctx, ref, def.rule, {
        kind: def.rule === 'M7_PERIODIC_REVIEW' ? 'document_signed' : 'entity_state',
        ref: `${def.entity}:${saved.id}`,
      });
      await scheduleRule(this.p, tctx, def.rule, ref, now, {
        owner: {
          role: kind === 'access_review' || kind === 'restore_test' ? 'admin_system' : 'qa',
        },
      });
      if (kind === 'periodic_review' && systemId) {
        await this.store.update(tctx, 'm7SystemInventoryItem', systemId, {
          lastPeriodicReviewAt: now,
          nextPeriodicReviewAt: nextDue ?? null,
          ...(failure === 'revalidation_required'
            ? { validationStatus: 'revalidation_required' }
            : {}),
        });
      }
      await publish(this.p, tctx, validationPeriodicReviewCompleted, {
        reviewId: saved.id as UUID,
        kind,
        occurredAt: iso(now) as IsoInstant,
        actorId: ctx.actor.id,
      });
      return { ...view(kind, saved), deviationId };
    });
  }

  /** Incident critique : déviation `system_incident`, CAPA requise d'office (REQ-M7-014, 018). */
  private async openIncident(
    tctx: TxRequestContext,
    kind: M7ReviewKind,
    failure: string,
    ownerId: string,
  ) {
    const d = await this.deviations.openFromSystem(tctx, {
      source: 'system_incident',
      description: `Revue ${kind} : ${failure === 'hash_chain_broken' ? 'rupture de la chaîne de hachage de la piste d’audit' : 'échec de l’intégrité d’une restauration'}`,
      ownerId,
    });
    await this.store.update(tctx, 'm7Deviation', d.id, { status: 'capa_required' });
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: m7Ref('deviation', d.id),
      before: { status: 'opened' },
      after: { status: 'capa_required' },
      reason: 'incident critique : CAPA requise d’office',
    });
    return d.id;
  }

  /** Intrants agrégés d'une revue périodique (comptes, sans PII). */
  async aggregate(from: Date, to: Date) {
    const inPeriod = (d: unknown) => d instanceof Date && d >= from && d <= to;
    const changes = await this.store.list<{ createdAt?: Date; status: string }>('m7ChangeRequest');
    const devs = await this.store.list<{ detectedAt: Date; source: string }>('m7Deviation');
    const capas = await this.store.list<{ status: string }>('m7Capa');
    const incidents = await this.store.list<{ awareAt: Date }>('m7PrivacyIncident');
    const restores = await this.store.list<{ performedAt: Date; integrityOk: boolean }>(
      'm7BackupRestoreTest',
    );
    return {
      changes: changes.filter((c) => inPeriod(c.createdAt)).length,
      deviations: devs.filter((d) => inPeriod(d.detectedAt)).length,
      systemIncidents: devs.filter((d) => inPeriod(d.detectedAt) && d.source === 'system_incident')
        .length,
      openCapas: capas.filter((c) => c.status !== 'closed').length,
      privacyIncidents: incidents.filter((i) => inPeriod(i.awareAt)).length,
      restoreTests: restores.filter((r) => inPeriod(r.performedAt)).length,
      restoreFailures: restores.filter((r) => inPeriod(r.performedAt) && !r.integrityOk).length,
    };
  }

  /** Dernier test de restauration et retard (> 90 j) : tableau GUI-0063. */
  async restoreStatus() {
    const rows = await this.store.list<{ performedAt: Date; integrityOk: boolean }>(
      'm7BackupRestoreTest',
    );
    const last = rows
      .filter((r) => r.integrityOk)
      .sort((a, b) => b.performedAt.getTime() - a.performedAt.getTime())[0];
    const ageDays = last
      ? (this.p.clock.now().getTime() - last.performedAt.getTime()) / 86_400_000
      : null;
    return {
      lastAt: last ? iso(last.performedAt) : null,
      ageDays,
      overdue: ageDays === null || ageDays > 90,
    };
  }
}
