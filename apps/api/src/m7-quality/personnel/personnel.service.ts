/**
 * Personnel et qualifications (M7-18 ; REQ-M7-003, REQ-M7-028).
 *
 * Dossier du personnel de PV : qualification par personne (description de tâches, CV), et
 * désignations clés (personne responsable de la PV et son suppléant, QHCP, personne qualifiée
 * responsable et suppléante du RSD). Une seule désignation `pv_responsible` (et une seule
 * `pv_alternate`) en vigueur à une date ; le suppléant n'est pas la personne responsable.
 * {@link PersonnelService.keyDesignations} alimente le tableau GUI-0063 (« personnel clé »).
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '@biovigil/contracts';
import type { RequestContext } from '@biovigil/contracts';
import { m7QualificationBodySchema } from '@biovigil/contracts/m7';
import {
  audit,
  m7Fail,
  m7Ref,
  newId,
  parseM7Input,
  write,
  type M7Platform,
} from '../common/platform.js';
import { dateOrNull, torontoIsoDate } from '../common/records.js';
import type { M7Store } from '../store/store.js';

/** Désignations uniques (une personne à la fois). */
const UNIQUE = new Set(['pv_responsible', 'pv_alternate', 'qp_rsd']);

/** Désignations exigées par GUI-0102 (personnel et formation). */
export const M7_REQUIRED_DESIGNATIONS = ['pv_responsible', 'pv_alternate', 'qhcp'] as const;

/** Ligne `m7_qualification`. */
interface QualificationRow extends Record<string, unknown> {
  id: string;
  personId: string;
  jobDescriptionVersionId: string | null;
  cvDocumentId: string | null;
  pvDesignation: string | null;
  validFrom: Date;
  validTo: Date | null;
}

function view(r: QualificationRow) {
  return {
    id: r.id,
    personId: r.personId,
    ...(r.jobDescriptionVersionId ? { jobDescriptionVersionId: r.jobDescriptionVersionId } : {}),
    ...(r.cvDocumentId ? { cvDocumentId: r.cvDocumentId } : {}),
    ...(r.pvDesignation ? { pvDesignation: r.pvDesignation } : {}),
    validFrom: dateOrNull(r.validFrom) as string,
    ...(r.validTo ? { validTo: dateOrNull(r.validTo) as string } : {}),
  };
}

const day = (d: string) => new Date(`${d}T00:00:00Z`);

function activeOn(r: QualificationRow, date: string): boolean {
  const from = dateOrNull(r.validFrom) as string;
  const to = dateOrNull(r.validTo);
  return from <= date && (!to || to >= date);
}

/** Service du personnel. */
export class PersonnelService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
  ) {}

  async list(ctx: RequestContext, q: Record<string, string | undefined> = {}) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const rows = await this.store.list<QualificationRow>('m7Qualification');
    return {
      items: rows
        .filter(
          (r) =>
            (!q.personId || r.personId === q.personId) &&
            (!q.designation || r.pvDesignation === q.designation),
        )
        .map(view),
    };
  }

  async get(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const r = await this.store.get<QualificationRow>('m7Qualification', id);
    if (!r) m7Fail('not_found', { entity: 'qualification' });
    return view(r);
  }

  private async assertUnique(
    designation: string | undefined,
    personId: string,
    from: string,
    to: string | undefined,
    exceptId?: string,
  ) {
    if (!designation) return;
    const rows = (await this.store.list<QualificationRow>('m7Qualification')).filter(
      (r) => r.id !== exceptId,
    );
    const overlaps = (r: QualificationRow) => {
      const rf = dateOrNull(r.validFrom) as string;
      const rt = dateOrNull(r.validTo) ?? '9999-12-31';
      return rf <= (to ?? '9999-12-31') && from <= rt;
    };
    if (
      UNIQUE.has(designation) &&
      rows.some((r) => r.pvDesignation === designation && overlaps(r))
    ) {
      m7Fail('invalid_transition', { designation, conflict: 'already_designated' });
    }
    const other =
      designation === 'pv_alternate'
        ? 'pv_responsible'
        : designation === 'pv_responsible'
          ? 'pv_alternate'
          : null;
    if (
      other &&
      rows.some((r) => r.pvDesignation === other && r.personId === personId && overlaps(r))
    ) {
      m7Fail('invalid_transition', { designation, conflict: 'alternate_is_responsible' });
    }
  }

  async create(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7QualificationBodySchema, raw);
    await this.assertUnique(body.pvDesignation, body.personId, body.validFrom, body.validTo);
    return write(this.p, ctx, 'm7.supplier.manage', async (tctx) => {
      const row = await this.store.insert<QualificationRow>(tctx, 'm7Qualification', {
        id: newId(this.p.clock),
        personId: body.personId,
        jobDescriptionVersionId: body.jobDescriptionVersionId ?? null,
        cvDocumentId: body.cvDocumentId ?? null,
        pvDesignation: body.pvDesignation ?? null,
        validFrom: day(body.validFrom),
        validTo: body.validTo ? day(body.validTo) : null,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('qualification', row.id),
        after: view(row),
      });
      return view(row);
    });
  }

  /** Modification (ex. fin d'une désignation par `validTo`), motivée et auditée. */
  async patch(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(partialNoDefaults(m7QualificationBodySchema).strict(), raw);
    const cur = await this.store.get<QualificationRow>('m7Qualification', id);
    if (!cur) m7Fail('not_found', { entity: 'qualification' });
    const designation = body.pvDesignation ?? cur.pvDesignation ?? undefined;
    await this.assertUnique(
      designation,
      body.personId ?? cur.personId,
      body.validFrom ?? (dateOrNull(cur.validFrom) as string),
      body.validTo ?? dateOrNull(cur.validTo) ?? undefined,
      id,
    );
    return write(this.p, ctx, 'm7.supplier.manage', async (tctx) => {
      const next = await this.store.update<QualificationRow>(tctx, 'm7Qualification', id, {
        ...(body.personId ? { personId: body.personId } : {}),
        ...(body.jobDescriptionVersionId
          ? { jobDescriptionVersionId: body.jobDescriptionVersionId }
          : {}),
        ...(body.cvDocumentId ? { cvDocumentId: body.cvDocumentId } : {}),
        ...(body.pvDesignation ? { pvDesignation: body.pvDesignation } : {}),
        ...(body.validFrom ? { validFrom: day(body.validFrom) } : {}),
        ...(body.validTo ? { validTo: day(body.validTo) } : {}),
      });
      await audit(this.p, tctx, {
        action: 'update',
        entity: m7Ref('qualification', id),
        before: view(cur),
        after: view(next),
        reason: 'mise à jour du dossier du personnel',
      });
      return view(next);
    });
  }

  /** Désignations clés en vigueur à une date et désignations manquantes (GUI-0063). */
  async keyDesignations(date = torontoIsoDate(this.p.clock.now())) {
    const rows = (await this.store.list<QualificationRow>('m7Qualification')).filter(
      (r) => r.pvDesignation && activeOn(r, date),
    );
    const by = (d: string) => rows.filter((r) => r.pvDesignation === d).map((r) => r.personId);
    const missing = M7_REQUIRED_DESIGNATIONS.filter((d) => by(d).length === 0);
    return {
      date,
      pvResponsible: by('pv_responsible')[0] ?? null,
      pvAlternate: by('pv_alternate')[0] ?? null,
      qhcp: by('qhcp'),
      qpRsd: by('qp_rsd')[0] ?? null,
      missing: [...missing],
    };
  }
}
