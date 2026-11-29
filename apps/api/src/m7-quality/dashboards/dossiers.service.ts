/**
 * Dossiers de suivi de M7 (écrans M7-27 à M7-29) : chaque enregistrement ouvert ou à revoir
 * (système, changement, déviation, CAPA, PNF, formation, fournisseur, audit, inspection, demande
 * d'inspecteur, incident Loi 25, EFVP, activation de continuité) est présenté avec son état, son
 * échéance (échéance ouverte la plus proche du moteur de M0, sinon la date propre au dossier),
 * son responsable (personne ou rôle) et la prochaine action. Aucun texte libre PII : les
 * incidents ne montrent que leur numéro, et seulement aux rôles qui gèrent le registre.
 *
 * @packageDocumentation
 */
import type { EntityRef, RequestContext } from '@biovigil/contracts';
import { m7DossierQuerySchema, type M7_DOSSIER_KINDS } from '@biovigil/contracts/m7';
import { m7Ref, parseM7Input, type M7Platform } from '../common/platform.js';
import type { M7Store, M7Table } from '../store/store.js';

type Kind = (typeof M7_DOSSIER_KINDS)[number];
type Row = Record<string, unknown> & { id: string };

/** Dossier. */
export interface M7Dossier {
  kind: Kind;
  id: string;
  number: string;
  title: string;
  status: string;
  dueAt: string | null;
  owner: { userId?: string; role?: string };
  nextAction: string | null;
}

/** Prochaine action par type et état (clé i18n `m7.actions.<valeur>`). */
export const M7_NEXT_ACTIONS: Record<Kind, Record<string, string | null>> = {
  system: {
    not_validated: 'validate',
    validated: 'periodic_review',
    revalidation_required: 'revalidate',
    retired: null,
  },
  change: {
    draft: 'submit',
    impact_assessment: 'assess',
    pending_approval: 'approve',
    approved: 'verify',
    verified: 'implement',
    implemented: 'close',
    emergency_implemented: 'retro_approve',
    rejected: null,
    closed: null,
  },
  deviation: {
    opened: 'investigate',
    under_investigation: 'conclude',
    capa_required: 'close_after_capa',
    closed_no_capa: null,
    closed: null,
  },
  capa: {
    planned: 'approve_plan',
    in_progress: 'implement',
    implemented: 'check_effectiveness',
    effectiveness_check: 'close',
    reopened: 'implement',
    closed: null,
  },
  sop: {
    planned: 'draft',
    draft: 'make_effective',
    effective: 'review',
    under_revision: 'make_effective',
    retired: null,
  },
  training: { assigned: 'attest', overdue: 'attest', completed: null, waived: null },
  supplier: {
    pending: 'qualify',
    qualified: 'requalify',
    conditional: 'requalify',
    disqualified: null,
  },
  audit: { planned: 'perform', performed: 'management_review', reviewed: null },
  inspection: {
    announced: 'open_inspection',
    in_progress: 'record_exit_notice',
    exit_notice_received: 'respond',
    responded: 'close',
    closed: null,
  },
  inspector_request: { open: 'provide', provided: null },
  privacy_incident: {
    reported: 'contain',
    contained: 'assess',
    assessed_serious: 'notify',
    assessed_low: 'close',
    notified: 'close',
    closed: null,
  },
  efvp: { draft: 'approve', in_review: 'approve', approved: 'review', superseded: null },
  continuity: { active: 'close_activation', to_reconcile: 'reconcile', closed: null },
};

const iso = (d: unknown) =>
  d instanceof Date ? d.toISOString() : typeof d === 'string' ? d : null;

/** Service des dossiers. */
export class DossiersService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
  ) {}

  /** Échéance ouverte la plus proche (moteur de M0), sinon `fallback`. */
  private async due(ref: EntityRef, fallback: unknown): Promise<string | null> {
    const open = (await this.p.deadlines.listForEntity(ref))
      .filter((d) => d.status === 'open')
      .map((d) => d.dueAt)
      .sort();
    return open[0] ?? iso(fallback);
  }

  private async rows(table: M7Table): Promise<Row[]> {
    return this.store.list<Row>(table);
  }

  private make(
    kind: Kind,
    r: Row,
    number: string,
    title: string,
    status: string,
    owner: M7Dossier['owner'],
    dueAt: string | null,
  ): M7Dossier {
    return {
      kind,
      id: r.id,
      number,
      title,
      status,
      dueAt,
      owner,
      nextAction: M7_NEXT_ACTIONS[kind][status] ?? null,
    };
  }

  /** `GET /dossiers`. */
  async list(ctx: RequestContext, raw: unknown) {
    const q = parseM7Input(m7DossierQuerySchema, raw ?? {});
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const want = (k: Kind) => !q.kind || q.kind === k;
    const out: M7Dossier[] = [];
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    const short = (v: unknown) => (str(v).length > 80 ? `${str(v).slice(0, 77)}…` : str(v));
    if (want('system'))
      for (const r of await this.rows('m7SystemInventoryItem'))
        out.push(
          this.make(
            'system',
            r,
            str(r.gampCategory),
            str(r.name),
            str(r.validationStatus),
            { userId: str(r.ownerSystemId) },
            await this.due(m7Ref('system', r.id), r.nextPeriodicReviewAt),
          ),
        );
    if (want('change'))
      for (const r of await this.rows('m7ChangeRequest'))
        out.push(
          this.make(
            'change',
            r,
            str(r.number),
            str(r.title),
            str(r.status),
            { userId: str(r.requestedById) },
            await this.due(m7Ref('change_request', r.id), null),
          ),
        );
    if (want('deviation'))
      for (const r of await this.rows('m7Deviation'))
        out.push(
          this.make(
            'deviation',
            r,
            str(r.number),
            short(r.description),
            str(r.status),
            { userId: str(r.ownerId) },
            await this.due(m7Ref('deviation', r.id), null),
          ),
        );
    if (want('capa'))
      for (const r of await this.rows('m7Capa'))
        out.push(
          this.make(
            'capa',
            r,
            str(r.number),
            short(r.description),
            str(r.status),
            { userId: str(r.ownerId) },
            await this.due(m7Ref('capa', r.id), r.status === 'closed' ? null : r.dueAt),
          ),
        );
    if (want('sop'))
      for (const r of await this.rows('m7Sop'))
        out.push(
          this.make(
            'sop',
            r,
            str(r.code),
            str(ctx.locale === 'en' ? r.titleEn : r.titleFr),
            str(r.status),
            r.ownerId ? { userId: str(r.ownerId) } : { role: 'qa' },
            iso(r.nextReviewAt),
          ),
        );
    if (want('training')) {
      const sops = new Map((await this.rows('m7Sop')).map((s) => [s.id, str(s.code)]));
      for (const r of await this.rows('m7TrainingAssignment'))
        out.push(
          this.make(
            'training',
            r,
            sops.get(str(r.sopId)) ?? '—',
            sops.get(str(r.sopId)) ?? '—',
            str(r.status),
            { userId: str(r.userId) },
            r.status === 'completed' || r.status === 'waived' ? null : iso(r.dueAt),
          ),
        );
    }
    if (want('supplier'))
      for (const r of await this.rows('m7Supplier'))
        out.push(
          this.make(
            'supplier',
            r,
            str(r.serviceType),
            str(r.serviceType),
            str(r.qualificationStatus),
            { role: 'qa' },
            await this.due(m7Ref('supplier', r.id), r.nextReviewAt),
          ),
        );
    if (want('audit'))
      for (const r of await this.rows('m7Audit')) {
        const status = r.managementReviewedAt
          ? 'reviewed'
          : r.performedAt
            ? 'performed'
            : 'planned';
        out.push(
          this.make(
            'audit',
            r,
            str(r.type),
            short(r.scope),
            status,
            { userId: str(r.auditorPersonId) },
            status === 'planned' ? iso(r.plannedAt) : null,
          ),
        );
      }
    if (want('inspection'))
      for (const r of await this.rows('m7InspectionEvent'))
        out.push(
          this.make(
            'inspection',
            r,
            str(r.authority),
            str(r.authority),
            str(r.status),
            { role: 'pv_head' },
            await this.due(
              m7Ref('inspection', r.id),
              r.status === 'closed' ? null : r.responseDueAt,
            ),
          ),
        );
    if (want('inspector_request'))
      for (const r of await this.rows('m7InspectorRequest'))
        out.push(
          this.make(
            'inspector_request',
            r,
            '72 h',
            short(r.description),
            r.providedAt ? 'provided' : 'open',
            { userId: str(r.assigneeId) },
            r.providedAt ? null : iso(r.dueAt),
          ),
        );
    if (want('privacy_incident') && (await this.p.authz.can(ctx, 'm7.privacy_incident.read'))) {
      for (const r of await this.rows('m7PrivacyIncident'))
        out.push(
          this.make(
            'privacy_incident',
            r,
            str(r.number),
            str(r.number),
            str(r.status),
            { role: 'privacy_officer' },
            await this.due(m7Ref('m7_privacy_incident', r.id), null),
          ),
        );
    }
    if (want('efvp'))
      for (const r of await this.rows('m7PrivacyImpactAssessment'))
        out.push(
          this.make(
            'efvp',
            r,
            str(r.number),
            str(r.subjectRef),
            str(r.status),
            { role: 'privacy_officer' },
            await this.due(m7Ref('efvp', r.id), r.nextReviewAt),
          ),
        );
    if (want('continuity'))
      for (const r of await this.rows('m7ContinuityActivation')) {
        const status = !r.endedAt ? 'active' : r.reconciliationSignedAt ? 'closed' : 'to_reconcile';
        out.push(
          this.make(
            'continuity',
            r,
            str(r.level),
            str(r.level),
            status,
            { userId: str(r.declaredById) },
            null,
          ),
        );
      }
    const items = out.sort(
      (a, b) =>
        (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999') || a.number.localeCompare(b.number),
    );
    return { items };
  }
}
