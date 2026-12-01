/**
 * Tableau de suivi de M6 (`GET /board`, lots M6-23 à M6-26) : chaque dossier, soumission,
 * transmission, démarche, panne ou rapprochement affiche son **état**, son **échéance** (le
 * compte à rebours est calculé à l'écran), son **responsable** et la **prochaine action**
 * (clés `m6.board.actions.<action>`). Aucune PII : libellés lisibles, codes et identifiants.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  M6_CERT_EXPIRY,
  M6_DOSSIER_ID_WINDOW,
  M6_PORTAL_PROOF,
  M6_RECONCILIATION_DAILY,
  M6_CUTOFF_RISK,
  m6BoardQuerySchema,
  type M6BoardItem,
} from '@biovigil/contracts/m6';
import { m6Ref, parseM6Input, type M6Platform } from '../common/platform.js';
import type { PackageRow, SubmissionRow, TransmissionRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';

type Action = M6BoardItem['nextAction'];
type Owner = M6BoardItem['owner'];

const CESG_AUTHORITIES = ['HC_MHPD', 'HC_PDD'];
const HOUR = 3600_000;

/** Responsable d'une autorité (§4 : le BSC exige `qp_rsd`). */
export function ownerOfAuthority(authority: string | undefined): Owner {
  if (authority === 'HC_OCS') return { role: 'qp_rsd' };
  if (authority === 'HC_CV') return { role: 'pv_head' };
  return { role: 'regulatory_affairs' };
}

/** Prochaine action d'une transmission (fonction pure ; `now` pour les retards d'accusé). */
export function nextActionOfTransmission(t: TransmissionRow, now: Date): Action {
  const since = (d: Date | undefined) => (d ? now.getTime() - d.getTime() : 0);
  switch (t.status) {
    case 'failed_transport':
      return 'start_fallback';
    case 'sent_awaiting_mdn':
      return since(t.sentAt) > HOUR ? 'contact_esg_helpdesk' : 'wait_mdn';
    case 'mdn_received':
    case 'gateway_ack':
      return since(t.sentAt) > 4 * HOUR ? 'contact_cesg' : 'wait_hc_ack';
    case 'hc_receipt_received':
      return 'confirm_acceptance';
    case 'hc_validation_failed':
      return 'prepare_correction';
    case 'manual_pending':
      return t.channel === 'CESG_USP' || t.channel === 'CESG_API'
        ? 'upload_and_record'
        : 'record_proof';
    case 'manual_recorded':
      return t.channel === 'CESG_USP' || t.channel === 'CESG_API' ? 'wait_hc_ack' : 'none';
    default:
      return 'none';
  }
}

/** Prochaine action d'une soumission à partir de son dernier paquet (fonction pure). */
export function nextActionOfSubmission(
  s: SubmissionRow,
  pkg: PackageRow | undefined,
  hasTransmission: boolean,
): Action {
  if (!pkg) return 'none';
  const cesg = CESG_AUTHORITIES.includes(s.authority);
  switch (pkg.status) {
    case 'draft':
      if (cesg && !pkg.dossierId) return 'request_dossier_id';
      if (cesg && !pkg.repRtFileRef) return 'import_rep_xml';
      return 'assemble';
    case 'assembling':
    case 'assembled':
    case 'validating':
      return 'fix_validation';
    case 'validation_failed':
      return 'fix_validation';
    case 'validated':
      return 'sign';
    case 'signed':
      return hasTransmission ? 'none' : 'transmit';
    default:
      return 'none';
  }
}

/** Tableau de suivi. */
export class BoardService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
  ) {}

  private async due(entityType: string, id: UUID, rule: string): Promise<string | null> {
    const list = await this.p.deadlines?.listForEntity?.(m6Ref(entityType, id));
    return list?.find((d) => d.rule === rule && d.status === 'open')?.dueAt ?? null;
  }

  private async submissions(): Promise<M6BoardItem[]> {
    const out: M6BoardItem[] = [];
    for (const s of await this.store.listSubmissions()) {
      if (['acknowledged', 'rejected', 'cancelled'].includes(s.status)) continue;
      const pkgs = (await this.store.listPackages(s.id))
        .filter((x) => x.status !== 'superseded')
        .sort((a, b) => b.packageVersion - a.packageVersion);
      const pkg = pkgs[0];
      const trs = (await this.store.listTransmissions({ submissionId: s.id })).filter(
        (t) => t.status !== 'cancelled',
      );
      out.push({
        kind: 'submission',
        id: s.id,
        label: `${s.authority} · ${s.sourceModule.toUpperCase()}`,
        status: pkg && s.status === 'draft' ? `package_${pkg.status}` : s.status,
        authority: s.authority,
        channel: s.channel,
        dueAt: await this.due('submission', s.id, M6_CUTOFF_RISK.code),
        owner: ownerOfAuthority(s.authority),
        nextAction: nextActionOfSubmission(s, pkg, trs.length > 0),
        href: pkg ? `/submissions/packages/${pkg.id}` : `/submissions/transmissions`,
      });
    }
    return out;
  }

  private async transmissions(onlyQueue = false): Promise<M6BoardItem[]> {
    const now = this.p.clock.now();
    const out: M6BoardItem[] = [];
    for (const t of await this.store.listTransmissions({})) {
      if (onlyQueue && !['queued', 'sending', 'failed_transport'].includes(t.status)) continue;
      const s = await this.store.getSubmission(t.submissionId);
      out.push({
        kind: 'transmission',
        id: t.id,
        label: `${s?.authority ?? ''} · ${t.channel} · ${t.id.slice(0, 8)}`,
        status: t.status,
        ...(s ? { authority: s.authority } : {}),
        channel: t.channel,
        dueAt: await this.due('transmission', t.id, M6_PORTAL_PROOF.code),
        owner: ownerOfAuthority(s?.authority),
        nextAction: nextActionOfTransmission(t, now),
        href: `/submissions/transmissions/${t.id}`,
      });
    }
    return out;
  }

  private async dossiers(): Promise<M6BoardItem[]> {
    const out: M6BoardItem[] = [];
    // Les dossiers eux-mêmes sont listés par `GET /dossiers` ; le suivi porte sur les demandes de numéro.
    for (const r of await this.store.listDossierIdRequests()) {
      if (r.status === 'assigned' || r.status === 'cancelled') continue;
      out.push({
        kind: 'dossier_id_request',
        id: r.id,
        label: `${r.plannedFilingDate}`,
        status: r.status,
        dueAt: await this.due('dossier_id_request', r.id, M6_DOSSIER_ID_WINDOW.code),
        owner: { role: 'regulatory_affairs' },
        nextAction: r.status === 'draft' ? 'request_dossier_id' : 'record_dossier_id',
        href: '/submissions/dossiers',
      });
    }
    return out;
  }

  private async enrollments(): Promise<M6BoardItem[]> {
    const out: M6BoardItem[] = [];
    const now = this.p.clock.now().getTime();
    for (const e of await this.store.listEnrollments()) {
      out.push({
        kind: 'enrollment',
        id: e.id,
        label: e.environment ? `${e.kind} (${e.environment})` : e.kind,
        status: e.status,
        dueAt: e.expiresAt ? e.expiresAt.toISOString() : null,
        owner: { role: 'regulatory_affairs' },
        nextAction: ['production', 'not_applicable'].includes(e.status)
          ? 'none'
          : 'advance_enrollment',
        href: '/submissions/enrollments',
      });
    }
    for (const c of await this.store.listCertificates()) {
      if (c.status !== 'active') continue;
      const daysLeft = (c.notAfter.getTime() - now) / (24 * HOUR);
      out.push({
        kind: 'certificate',
        id: c.id,
        label: `${c.purpose} (${c.environment})`,
        status: c.status,
        dueAt:
          (await this.due('certificate', c.id, M6_CERT_EXPIRY.code)) ?? c.notAfter.toISOString(),
        owner: { role: 'admin_system' },
        nextAction: daysLeft <= 90 ? 'renew_certificate' : 'none',
        href: '/submissions/enrollments',
      });
    }
    return out;
  }

  private async outages(): Promise<M6BoardItem[]> {
    const out: M6BoardItem[] = [];
    for (const o of await this.store.listOutages()) {
      if (o.endedAt) continue;
      out.push({
        kind: 'outage',
        id: o.id,
        label: o.authority ? `${o.channel} · ${o.authority}` : o.channel,
        status: 'open',
        dueAt: null,
        owner: { role: 'pv_head' },
        nextAction: 'start_fallback',
        href: '/submissions/outages',
      });
    }
    return out;
  }

  private async reconciliations(): Promise<M6BoardItem[]> {
    const out: M6BoardItem[] = [];
    for (const r of await this.store.listReconciliations()) {
      if (r.reviewedAt) continue;
      out.push({
        kind: 'reconciliation',
        id: r.id,
        label: r.periodFrom.toISOString().slice(0, 10),
        status: r.anomalies.length > 0 ? 'anomalies' : 'clean',
        dueAt: await this.due('reconciliation', r.id, M6_RECONCILIATION_DAILY.code),
        owner: { role: 'qa' },
        nextAction: 'review_reconciliation',
        href: '/submissions/reconciliation',
      });
    }
    return out;
  }

  /** `GET /board`. */
  async board(ctx: RequestContext, rawQuery: unknown): Promise<{ items: M6BoardItem[] }> {
    const q = parseM6Input(m6BoardQuerySchema, rawQuery);
    await this.p.authz.assert(ctx, 'm6.dashboard.read');
    const all = q.section === undefined;
    const items: M6BoardItem[] = [];
    if (all || q.section === 'submissions') items.push(...(await this.submissions()));
    if (all || q.section === 'transmissions') items.push(...(await this.transmissions()));
    if (q.section === 'queue') items.push(...(await this.transmissions(true)));
    if (all || q.section === 'dossiers') items.push(...(await this.dossiers()));
    if (all || q.section === 'enrollments') items.push(...(await this.enrollments()));
    if (all || q.section === 'outages') items.push(...(await this.outages()));
    if (all || q.section === 'reconciliation') items.push(...(await this.reconciliations()));
    return { items };
  }
}
