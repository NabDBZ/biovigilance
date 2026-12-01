/**
 * Tableau de bord de conformité (lot M1-31, `GET /dashboards/compliance`, REQ-M1-035) : rassemble
 * les faits sans PII (cas, échéances du moteur de M0, messages, réceptions, échanges, suivis) et
 * délègue le calcul à {@link computeCompliance}. Lecture par balayage des cas (comme l'API agrégée) ;
 * `GET /dashboards/compliance` exige `m1.dashboard.read`.
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';
import { DEFAULT_HC_PROFILE, type HcProfileConfig } from '@biovigil/e2b';
import { hcRegistrationReadiness } from './readiness.js';
import { complianceDashboardQuerySchema, complianceDashboardSchema } from '@biovigil/contracts/m1';
import type { z } from 'zod';
import { m1Ref, nowIso, parseInput, type M1Platform } from '../common/platform.js';
import { partnerDelayDays } from '../validity/criteria.js';
import { torontoIsoDate } from '../common/time.js';
import { HC_15D_RULES } from '../deadlines/m1-deadlines.service.js';
import type { FollowUpStore } from '../followup/store.js';
import type { PartnerStore } from '../partners/store.js';
import type { IcsrRepository } from '../store/repository.js';
import type { IcsrMessageRepository } from '../submission/message-store.js';
import {
  computeCompliance,
  groupKey,
  type ComplianceDashboard,
  type ReportableFact,
} from './compliance.js';

/** Sources facultatives (absentes : indicateurs correspondants à zéro). */
export interface DashboardSources {
  messages?: IcsrMessageRepository;
  partners?: PartnerStore;
  followUps?: FollowUpStore;
  /** Profil Santé Canada (prérequis d'inscription, REQ-M1-018). */
  hcProfile?: HcProfileConfig;
}

type Query = z.infer<typeof complianceDashboardQuerySchema>;

/** Service du tableau de bord. */
export class ComplianceDashboardService {
  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
    private readonly src: DashboardSources,
  ) {}

  /** `GET /dashboards/readiness` (hors catalogue) : prérequis d'inscription au BGRPC. */
  async readiness(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm1.dashboard.read');
    return hcRegistrationReadiness(this.src.hcProfile ?? DEFAULT_HC_PROFILE);
  }

  /** Indicateurs de la période (jour 0 des cas dans `[from, to]`). */
  async compliance(ctx: RequestContext, query: unknown): Promise<ComplianceDashboard> {
    const q = parseInput<Query>(complianceDashboardQuerySchema, query);
    await this.p.authz.assert(ctx, 'm1.dashboard.read');
    const now = nowIso(this.p.clock);
    const reportables: ReportableFact[] = [];
    const ackTotals: Record<string, { rejected: number; total: number }> = {};
    const situations: string[] = [];
    let controlled = 0;
    let followUps = 0;
    let pregnancies = 0;
    for (const c of await this.repo.listCases({ limit: 5000 })) {
      const day0 = torontoIsoDate(c.day0At);
      if (day0 < q.from || day0 > q.to) continue;
      const version = c.currentVersionId
        ? await this.repo.getVersionById(c.currentVersionId)
        : undefined;
      const s = version ? await this.repo.getSections(version.id) : undefined;
      if (c.isControlledSubstance) controlled += 1;
      for (const f of s?.flags ?? []) situations.push(f.situation);
      if (
        s?.flags.some((f) => f.situation === 'pregnancy_exposure') &&
        !['closed', 'nullified'].includes(c.status)
      ) {
        pregnancies += 1;
      }
      if (this.src.followUps) {
        followUps += (await this.src.followUps.listForCase(c.id)).filter((f) =>
          ['planned', 'sent'].includes(f.status),
        ).length;
      }
      const messages = (await this.src.messages?.listForCase(c.id)) ?? [];
      const ackRejected = messages.some((m) => ['ack_error', 'ack_rejected'].includes(m.status));
      const technical = messages.some((m) =>
        ['queued', 'approved_for_submission', 'validation_failed'].includes(m.status),
      );
      const intakes = await this.repo.listIntakesForCase(c.id);
      const partnerDelayed = intakes.some(
        (i) => i.partnerReceivedAt && partnerDelayDays(i.partnerReceivedAt, i.receivedAt) >= 1,
      );
      const suspect = s?.products.find((x) => x.role === 'suspect') ?? s?.products[0];
      const deadlines = (await this.p.deadlines.listForEntity(m1Ref('icsr_case', c.id))).filter(
        (d) => (HC_15D_RULES as readonly string[]).includes(d.rule) && d.status !== 'superseded',
      );
      for (const d of deadlines) {
        const fact: ReportableFact = {
          caseNumber: c.caseNumber,
          rule: d.rule,
          dueAt: d.dueAt,
          ...(d.metAt ? { submittedAt: d.metAt } : {}),
          status: d.status as ReportableFact['status'],
          day0At: c.day0At,
          month: day0.slice(0, 7),
          ...(suspect?.productId ? { productId: suspect.productId } : {}),
          ...(suspect?.productPresentationId
            ? { presentationId: suspect.productPresentationId }
            : {}),
          source: c.reportType,
          ...(c.licensorPartnerId ? { partnerId: c.licensorPartnerId } : {}),
          ackRejected,
          technicalFailure: technical,
          partnerDelayed,
        };
        reportables.push(fact);
        const key = groupKey(fact, q.groupBy);
        const cur = ackTotals[key] ?? { rejected: 0, total: 0 };
        for (const m of messages.filter(
          (x) => x.status !== 'superseded' && x.status !== 'generated',
        )) {
          if (['ack_accepted', 'ack_error', 'ack_rejected'].includes(m.status)) {
            cur.total += 1;
            if (m.status !== 'ack_accepted') cur.rejected += 1;
          }
        }
        ackTotals[key] = cur;
      }
    }
    const exchanges = this.src.partners
      ? (await this.src.partners.listExchanges({}))
          .filter((e) => e.direction === 'inbound')
          .map((e) => ({ partnerId: e.partnerId as string, late: (e.lateDays ?? 0) > 0 }))
      : [];
    const channels = (await this.repo.listIntakes({ limit: 5000 }))
      .filter((i) => {
        const d = torontoIsoDate(i.receivedAt);
        return d >= q.from && d <= q.to;
      })
      .map((i) => i.channel);
    return complianceDashboardSchema.parse(
      computeCompliance({
        from: q.from,
        to: q.to,
        groupBy: q.groupBy,
        now,
        reportables,
        ackTotals,
        partnerExchanges: exchanges,
        openFollowUps: followUps,
        pregnanciesInFollowUp: pregnancies,
        channels,
        controlledSubstanceCases: controlled,
        situations,
      }),
    );
  }
}
