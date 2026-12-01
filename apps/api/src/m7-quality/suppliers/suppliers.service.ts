/**
 * Fournisseurs et ententes (M7-19 ; REQ-M7-004, REQ-M7-029, REQ-M7-040).
 *
 * - Un fournisseur n'est `qualified` (ou `conditional`) qu'avec une entente officielle
 *   (`agreementDocIds`, Annexe 11 §3) ; s'il traite des données hors Québec, il faut en plus un
 *   flux actif lié à une EFVP approuvée (art. 17 : `m7.errors.art17_efvp_required`).
 * - Qualification : `nextReviewAt` et échéance `M7_SUPPLIER_REVIEW` (365 j, valeur prudente pour
 *   toutes les classes : la règle porte le délai le plus court) ; ententes de PV (SDEA :
 *   `pv_vendor`, `licensor`) : `M7_PV_AGREEMENT_REVIEW` (24 mois).
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '@biovigil/contracts';
import type { RequestContext, UUID } from '@biovigil/contracts';
import { m7SupplierBodySchema, type M7SupplierQualificationStatus } from '@biovigil/contracts/m7';
import {
  audit,
  m7Fail,
  m7Ref,
  newId,
  parseM7Input,
  write,
  type M7Platform,
} from '../common/platform.js';
import { addDays, isoOrNull, meetRule, scheduleRule } from '../common/records.js';
import type { M7Store } from '../store/store.js';
import { z } from 'zod';

/** Types de service d'une entente de PV (SDEA). */
const PV_AGREEMENT_TYPES = new Set(['pv_vendor', 'licensor']);

/** Ligne `m7_supplier`. */
interface SupplierRow extends Record<string, unknown> {
  id: string;
  organizationId: string;
  partnerId: string | null;
  serviceType: string;
  agreementDocIds: string[];
  qualificationStatus: M7SupplierQualificationStatus;
  lastAuditAt: Date | null;
  nextReviewAt: Date | null;
  dataOutsideQuebec: boolean;
}

/** Corps de `PATCH /suppliers/:id` : champs du fournisseur et statut de qualification. */
const patchSchema = partialNoDefaults(m7SupplierBodySchema)
  .extend({
    qualificationStatus: z.enum(['pending', 'qualified', 'conditional', 'disqualified']).optional(),
    lastAuditAt: z.string().datetime().optional(),
  })
  .strict();

function view(r: SupplierRow) {
  return {
    id: r.id,
    organizationId: r.organizationId,
    ...(r.partnerId ? { partnerId: r.partnerId } : {}),
    serviceType: r.serviceType,
    agreementDocIds: [...r.agreementDocIds],
    dataOutsideQuebec: r.dataOutsideQuebec,
    qualificationStatus: r.qualificationStatus,
    lastAuditAt: isoOrNull(r.lastAuditAt),
    nextReviewAt: isoOrNull(r.nextReviewAt),
  };
}

/** Service des fournisseurs. */
export class SuppliersService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
  ) {}

  private async require(id: string): Promise<SupplierRow> {
    const r = await this.store.get<SupplierRow>('m7Supplier', id);
    if (!r) m7Fail('not_found', { entity: 'supplier' });
    return r;
  }

  async list(ctx: RequestContext, q: Record<string, string | undefined> = {}) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const rows = await this.store.list<SupplierRow>('m7Supplier');
    return {
      items: rows.filter((r) => !q.status || r.qualificationStatus === q.status).map(view),
    };
  }

  async get(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    return view(await this.require(id));
  }

  async create(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7SupplierBodySchema, raw);
    return write(this.p, ctx, 'm7.supplier.manage', async (tctx) => {
      const row = await this.store.insert<SupplierRow>(tctx, 'm7Supplier', {
        id: newId(this.p.clock),
        organizationId: body.organizationId,
        partnerId: body.partnerId ?? null,
        serviceType: body.serviceType,
        agreementDocIds: body.agreementDocIds,
        qualificationStatus: 'pending',
        lastAuditAt: null,
        nextReviewAt: null,
        dataOutsideQuebec: body.dataOutsideQuebec,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('supplier', row.id),
        after: view(row),
      });
      return view(row);
    });
  }

  /** Vrai si un flux hors Québec actif du fournisseur repose sur une EFVP approuvée (art. 17). */
  async art17Satisfied(supplierId: string): Promise<boolean> {
    const flows = await this.store.list<{ efvpId: string; status: string; supplierId: string }>(
      'm7CrossBorderTransfer',
      {
        supplierId,
      },
    );
    for (const f of flows.filter((x) => x.status === 'active')) {
      const e = await this.store.get<{ status: string }>('m7PrivacyImpactAssessment', f.efvpId);
      if (e?.status === 'approved') return true;
    }
    return false;
  }

  async patch(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(patchSchema, raw);
    const cur = await this.require(id);
    const merged = { ...cur, ...body } as SupplierRow & typeof body;
    const to = body.qualificationStatus ?? cur.qualificationStatus;
    const qualifying =
      (to === 'qualified' || to === 'conditional') && to !== cur.qualificationStatus;
    if (qualifying) {
      if (merged.agreementDocIds.length === 0)
        m7Fail('invalid_input', { field: 'agreementDocIds' });
      if (merged.dataOutsideQuebec && !(await this.art17Satisfied(id))) {
        m7Fail('art17_efvp_required');
      }
    }
    return write(this.p, ctx, 'm7.supplier.manage', async (tctx) => {
      const now = this.p.clock.now();
      const next = await this.store.update<SupplierRow>(tctx, 'm7Supplier', id, {
        ...(body.organizationId ? { organizationId: body.organizationId } : {}),
        ...(body.partnerId ? { partnerId: body.partnerId } : {}),
        ...(body.serviceType ? { serviceType: body.serviceType } : {}),
        ...(body.agreementDocIds ? { agreementDocIds: body.agreementDocIds } : {}),
        ...(body.dataOutsideQuebec !== undefined
          ? { dataOutsideQuebec: body.dataOutsideQuebec }
          : {}),
        ...(body.lastAuditAt ? { lastAuditAt: new Date(body.lastAuditAt) } : {}),
        qualificationStatus: to,
        ...(qualifying ? { nextReviewAt: addDays(now, 365) } : {}),
      });
      const ref = m7Ref('supplier', id);
      await audit(this.p, tctx, {
        action: to !== cur.qualificationStatus ? 'status_change' : 'update',
        entity: ref,
        before: view(cur),
        after: view(next),
        reason:
          to !== cur.qualificationStatus ? `qualification : ${to}` : 'mise à jour du fournisseur',
      });
      if (qualifying) {
        await meetRule(this.p, tctx, ref, 'M7_SUPPLIER_REVIEW', {
          kind: 'document_signed',
          ref: `supplier:${to}`,
        });
        await scheduleRule(this.p, tctx, 'M7_SUPPLIER_REVIEW', ref, now, { owner: { role: 'qa' } });
        if (PV_AGREEMENT_TYPES.has(next.serviceType)) {
          await scheduleRule(this.p, tctx, 'M7_PV_AGREEMENT_REVIEW', ref, now, {
            owner: { role: 'pv_head' },
            note: `entente de PV (${next.agreementDocIds.length} document(s))`,
          });
        }
      }
      return view(next);
    });
  }

  /** Identifiants des fournisseurs (lecture interne, tableau). */
  async all(): Promise<
    { id: UUID; status: string; nextReviewAt: Date | null; serviceType: string }[]
  > {
    return (await this.store.list<SupplierRow>('m7Supplier')).map((r) => ({
      id: r.id as UUID,
      status: r.qualificationStatus,
      nextReviewAt: r.nextReviewAt,
      serviceType: r.serviceType,
    }));
  }
}
