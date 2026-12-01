/**
 * Bibliothèque de PNF (M7-16, spec §10.2 ; REQ-M7-026).
 *
 * M7 « appuie » chaque PNF : il crée l'entrée (code unique), la lie aux fonctions BioVigil qui
 * l'appliquent, suit sa revue périodique (`CORE_DOC_PERIODIC_REVIEW` de M0, intervalle de 24
 * mois par défaut) et déclenche la formation à chaque version mise en vigueur. Le contenu est
 * rédigé par Biomed dans M0 `documents`. Une version n'entre en vigueur que si elle est signée
 * (`signed` ou `approved` dans M0) et sa date d'effet n'est pas passée.
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '@biovigil/contracts';
import type { IsoDate, IsoInstant, RequestContext, UUID } from '@biovigil/contracts';
import {
  M7_SOP_CATALOGUE,
  m7SopBodySchema,
  m7SopEffectiveBodySchema,
  qualitySopEffective,
  type M7SopFamily,
  type M7SopStatus,
} from '@biovigil/contracts/m7';
import {
  audit,
  m7Fail,
  m7Ref,
  newId,
  parseM7Input,
  publish,
  write,
  type M7Platform,
} from '../common/platform.js';
import { dateOrNull, hasRole, torontoIsoDate } from '../common/records.js';
import type { M7Store } from '../store/store.js';

/** Ligne `m7_sop`. */
export interface SopRow extends Record<string, unknown> {
  id: string;
  code: string;
  family: M7SopFamily;
  titleFr: string;
  titleEn: string;
  documentId: string | null;
  currentVersionId: string | null;
  effectiveDate: Date | null;
  reviewIntervalMonths: number;
  nextReviewAt: Date | null;
  ownerId: string | null;
  platformFeatures: string[];
  regulatoryRefs: string[];
  status: M7SopStatus;
}

/** Rôle ◐ qui gère une famille de PNF (§4) ; `qa` gère toutes les familles. */
const FAMILY_ROLE: Partial<Record<M7SopFamily, string>> = {
  PV: 'pv_head',
  RSD: 'qp_rsd',
  RA: 'regulatory_affairs',
  PRP: 'privacy_officer',
};

function view(r: SopRow) {
  return {
    id: r.id,
    code: r.code,
    family: r.family,
    titleFr: r.titleFr,
    titleEn: r.titleEn,
    documentId: r.documentId,
    reviewIntervalMonths: r.reviewIntervalMonths,
    ownerId: r.ownerId,
    platformFeatures: [...r.platformFeatures],
    regulatoryRefs: [...r.regulatoryRefs],
    currentVersionId: r.currentVersionId,
    effectiveDate: dateOrNull(r.effectiveDate),
    nextReviewAt: dateOrNull(r.nextReviewAt),
    status: r.status,
  };
}

/** Vue d'une PNF. */
export type SopView = ReturnType<typeof view>;

/** Ajoute des mois à une date civile `AAAA-MM-JJ`. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(ny, 4)}-${p(nm)}-${p(Math.min(d, last))}`;
}

/** Rappel de la mise en vigueur d'une version (formation, M7-17). */
export type SopEffectiveListener = (
  tctx: Parameters<Parameters<M7Platform['transactions']['run']>[1]>[0],
  sop: SopView,
  versionId: UUID,
  effectiveDate: IsoDate,
) => Promise<void>;

/** Service de la bibliothèque de PNF. */
export class SopsService {
  private readonly listeners: SopEffectiveListener[] = [];

  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
  ) {}

  /** Abonne un traitement à la mise en vigueur (même transaction). */
  onEffective(fn: SopEffectiveListener): void {
    this.listeners.push(fn);
  }

  async require(id: string): Promise<SopRow> {
    const r = await this.store.get<SopRow>('m7Sop', id);
    if (!r) m7Fail('not_found', { entity: 'sop' });
    return r;
  }

  private assertFamily(ctx: RequestContext, family: M7SopFamily): void {
    if (hasRole(ctx, 'qa')) return;
    const role = FAMILY_ROLE[family];
    if (!role || !hasRole(ctx, role)) m7Fail('forbidden', { family });
  }

  async list(ctx: RequestContext, filter: { family?: string; status?: string } = {}) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const rows = await this.store.list<SopRow>('m7Sop');
    return {
      items: rows
        .filter(
          (r) =>
            (!filter.family || r.family === filter.family) &&
            (!filter.status || r.status === filter.status),
        )
        .sort((a, b) => a.code.localeCompare(b.code))
        .map(view),
    };
  }

  async get(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    return view(await this.require(id));
  }

  async create(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7SopBodySchema, raw);
    this.assertFamily(ctx, body.family);
    if ((await this.store.list<SopRow>('m7Sop', { code: body.code })).length > 0) {
      m7Fail('release_exists', { code: body.code });
    }
    return write(this.p, ctx, 'm7.sop.manage', async (tctx) => {
      const row = await this.store.insert<SopRow>(tctx, 'm7Sop', {
        id: newId(this.p.clock),
        ...body,
        currentVersionId: null,
        effectiveDate: null,
        nextReviewAt: null,
        status: 'draft',
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('sop', row.id),
        after: { code: row.code, family: row.family, status: row.status },
      });
      return view(row);
    });
  }

  async patch(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(partialNoDefaults(m7SopBodySchema).strict(), raw);
    const cur = await this.require(id);
    this.assertFamily(ctx, cur.family);
    if (body.code && body.code !== cur.code) m7Fail('invalid_input', { field: 'code' });
    return write(this.p, ctx, 'm7.sop.manage', async (tctx) => {
      const next = await this.store.update<SopRow>(tctx, 'm7Sop', id, {
        ...body,
        ...(cur.status === 'planned' && body.documentId ? { status: 'draft' as const } : {}),
      });
      await audit(this.p, tctx, {
        action: 'update',
        entity: m7Ref('sop', id),
        before: view(cur),
        after: view(next),
        reason: 'mise à jour de la fiche PNF',
      });
      return view(next);
    });
  }

  /** `POST /sops/catalogue` : crée les entrées manquantes du §10.2 (idempotent, statut `planned`). */
  async loadCatalogue(ctx: RequestContext) {
    if (!hasRole(ctx, 'qa')) m7Fail('forbidden', { role: 'qa' });
    const existing = new Set((await this.store.list<SopRow>('m7Sop')).map((r) => r.code));
    return write(this.p, ctx, 'm7.sop.manage', async (tctx) => {
      const created: string[] = [];
      for (const e of M7_SOP_CATALOGUE) {
        if (existing.has(e.code)) continue;
        const row = await this.store.insert<SopRow>(tctx, 'm7Sop', {
          id: newId(this.p.clock),
          code: e.code,
          family: e.family,
          titleFr: e.titleFr,
          titleEn: e.titleFr,
          documentId: null,
          currentVersionId: null,
          effectiveDate: null,
          reviewIntervalMonths: 24,
          nextReviewAt: null,
          ownerId: null,
          platformFeatures: [...e.modules],
          regulatoryRefs: [],
          status: 'planned',
        });
        await audit(this.p, tctx, {
          action: 'create',
          entity: m7Ref('sop', row.id),
          after: { code: e.code, family: e.family, status: 'planned', source: 'catalogue §10.2' },
        });
        created.push(e.code);
      }
      return { created, total: M7_SOP_CATALOGUE.length };
    });
  }

  /** `POST /sops/:id/effective` : met une version signée en vigueur (`quality.sop.effective`). */
  async makeEffective(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(m7SopEffectiveBodySchema, raw);
    const cur = await this.require(id);
    this.assertFamily(ctx, cur.family);
    const version = await this.p.documents.getVersion(ctx, body.versionId);
    if (!version || (version.status !== 'signed' && version.status !== 'approved')) {
      m7Fail('sop_version_not_signed', { versionId: body.versionId });
    }
    if (body.effectiveDate < torontoIsoDate(this.p.clock.now())) {
      m7Fail('invalid_input', { field: 'effectiveDate' });
    }
    return write(this.p, ctx, 'm7.sop.manage', async (tctx) => {
      const next = await this.store.update<SopRow>(tctx, 'm7Sop', id, {
        currentVersionId: body.versionId,
        effectiveDate: new Date(`${body.effectiveDate}T00:00:00Z`),
        nextReviewAt: new Date(
          `${addMonths(body.effectiveDate, cur.reviewIntervalMonths)}T00:00:00Z`,
        ),
        status: 'effective',
        documentId: cur.documentId,
      });
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m7Ref('sop', id),
        before: { status: cur.status, currentVersionId: cur.currentVersionId },
        after: {
          status: 'effective',
          currentVersionId: body.versionId,
          effectiveDate: body.effectiveDate,
        },
        reason: 'version signée mise en vigueur',
      });
      await publish(this.p, tctx, qualitySopEffective, {
        sopId: id as UUID,
        versionId: body.versionId,
        effectiveDate: body.effectiveDate,
      });
      for (const fn of this.listeners)
        await fn(tctx, view(next), body.versionId, body.effectiveDate);
      return view(next);
    });
  }

  /** Échéance de revue (`nextReviewAt`) comme instant, pour les tableaux. */
  static reviewDue(s: SopView): IsoInstant | null {
    return s.nextReviewAt ? (`${s.nextReviewAt}T23:59:59Z` as IsoInstant) : null;
  }
}
