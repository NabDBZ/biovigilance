/**
 * Jeux d'exposition (lot M2-05 ; M2 §3.1 étape 5, §11 « ERP ou 3PL », REQ-M2-034, QO-65) :
 *
 * - import d'un CSV au gabarit `exposure_import_v1` (téléversé par `POST /api/v1/m0/files`,
 *   haché et conservé WORM par M0) : colonnes `din,month,units` obligatoires, `patients` et
 *   `prescriptions` facultatives ; toute colonne inconnue, ligne malformée, mois hors période ou
 *   DIN mal formé est refusé (aucun import partiel) ;
 * - calcul en **patients-années** (méthode `patient_years_from_ddd`) :
 *   `unités × teneur par unité ÷ DDD ÷ 365,25` (teneur et DDD dans la même unité) ;
 * - **méthode et limites obligatoires** (`assumptions`) ; exposition **« non disponible »** si une
 *   donnée manque (DDD, teneur, comptes de patients ou d'ordonnances selon la méthode) : la mesure
 *   reste `null` et la compilation l'annonce comme telle, avec la justification (QO-65) ;
 * - validation par le pv_head (une seule fois).
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, UUID } from '@biovigil/contracts';
import { m2ExposureDatasetCreateBodySchema } from '@biovigil/contracts/m2';
import {
  audit,
  fail,
  m2Ref,
  newId,
  nowIso,
  parseInput,
  readAll,
  write,
  type M2Platform,
} from '../common/platform.js';
import type { ExposureRecord } from '../store/model.js';
import type { M2Store } from '../store/store.js';

/** En-têtes du gabarit `exposure_import_v1.csv`. */
export const EXPOSURE_CSV_REQUIRED = ['din', 'month', 'units'] as const;
export const EXPOSURE_CSV_OPTIONAL = ['patients', 'prescriptions'] as const;
/** Jours par année (patients-années). */
export const DAYS_PER_YEAR = 365.25;
/** Taille maximale d'un import (lignes). */
const MAX_ROWS = 100_000;

/** Ligne du CSV d'exposition. */
export interface ExposureCsvRow {
  din: string;
  month: string;
  units: number;
  patients?: number;
  prescriptions?: number;
}

/** Analyse le CSV (séparateur `,` ou `;`) ; refus global avec les numéros de ligne fautifs. */
export function parseExposureCsv(
  text: string,
  period: { start: string; end: string },
): ExposureCsvRow[] {
  const lines = text
    .replace(/^\uFEFF/u, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) fail('VALIDATION', 'exposure_csv_empty');
  if (lines.length - 1 > MAX_ROWS) fail('VALIDATION', 'exposure_csv_too_large');
  const sep = (lines[0] ?? '').includes(';') ? ';' : ',';
  const header = (lines[0] ?? '').split(sep).map((h) => h.trim().toLowerCase());
  const allowed = new Set<string>([...EXPOSURE_CSV_REQUIRED, ...EXPOSURE_CSV_OPTIONAL]);
  const unknown = header.filter((h) => !allowed.has(h));
  const missing = EXPOSURE_CSV_REQUIRED.filter((h) => !header.includes(h));
  if (unknown.length || missing.length || new Set(header).size !== header.length) {
    fail('VALIDATION', 'exposure_csv_header', { unknown, missing: [...missing] });
  }
  const firstMonth = period.start.slice(0, 7);
  const lastMonth = period.end.slice(0, 7);
  const rows: ExposureCsvRow[] = [];
  const bad: number[] = [];
  lines.slice(1).forEach((line, i) => {
    const cells = line.split(sep).map((c) => c.trim());
    const get = (name: string) => cells[header.indexOf(name)] ?? '';
    const num = (v: string) => (/^\d+(?:\.\d+)?$/.test(v) ? Number(v) : NaN);
    const din = get('din');
    const month = get('month');
    const units = num(get('units'));
    const ok =
      cells.length === header.length &&
      /^\d{8}$/.test(din) &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(month) &&
      month >= firstMonth &&
      month <= lastMonth &&
      Number.isFinite(units);
    const row: ExposureCsvRow = { din, month, units };
    for (const opt of EXPOSURE_CSV_OPTIONAL) {
      if (!header.includes(opt)) continue;
      const raw = get(opt);
      if (raw === '') continue;
      const n = num(raw);
      if (!Number.isInteger(n)) {
        bad.push(i + 2);
        return;
      }
      row[opt] = n;
    }
    if (!ok) bad.push(i + 2);
    else rows.push(row);
  });
  if (bad.length) fail('VALIDATION', 'exposure_csv_rows', { lines: bad.slice(0, 50) });
  return rows;
}

/** Mesures calculées d'un import. */
export interface ExposureMeasures {
  unitsSold: string;
  patientYears: string | null;
  patients: number | null;
  prescriptions: number | null;
}

const fixed = (n: number, digits: number) => n.toFixed(digits);

/**
 * Calcule les mesures selon la méthode (REQ-M2-034). Une donnée manquante rend la mesure de la
 * méthode « non disponible » (`null`), jamais estimée.
 */
export function computeExposure(
  rows: readonly ExposureCsvRow[],
  method: ExposureRecord['method'],
  ddd: { dddValue?: string | undefined; strengthPerUnit?: string | undefined },
): ExposureMeasures {
  const units = rows.reduce((s, r) => s + r.units, 0);
  const sumOf = (k: 'patients' | 'prescriptions') =>
    rows.length > 0 && rows.every((r) => r[k] !== undefined)
      ? rows.reduce((s, r) => s + (r[k] ?? 0), 0)
      : null;
  let patientYears: string | null = null;
  if (method === 'patient_years_from_ddd' && ddd.dddValue && ddd.strengthPerUnit) {
    const d = Number(ddd.dddValue);
    if (d > 0) patientYears = fixed((units * Number(ddd.strengthPerUnit)) / d / DAYS_PER_YEAR, 3);
  }
  return {
    unitsSold: fixed(units, 3),
    patientYears,
    patients: method === 'patients' ? sumOf('patients') : null,
    prescriptions: method === 'prescriptions' ? sumOf('prescriptions') : null,
  };
}

/** Mesure principale de la méthode disponible ? */
export function exposureAvailable(e: ExposureRecord): boolean {
  switch (e.method) {
    case 'patient_years_from_ddd':
      return e.patientYears !== null;
    case 'patients':
      return e.patients !== null;
    case 'prescriptions':
      return e.prescriptions !== null;
    case 'units_only':
      return e.unitsSold !== null;
  }
}

/** Vue d'un jeu d'exposition (contrat `m2ExposureDatasetSchema`). */
export function exposureView(e: ExposureRecord) {
  return {
    id: e.id,
    substanceId: e.substanceId,
    presentationIds: e.presentationIds,
    periodStart: e.periodStart,
    periodEnd: e.periodEnd,
    region: e.region,
    source: e.source,
    method: e.method,
    unitsSold: e.unitsSold,
    dddValue: e.dddValue,
    dddUnit: e.dddUnit,
    strengthPerUnit: e.strengthPerUnit,
    patientYears: e.patientYears,
    patients: e.patients,
    prescriptions: e.prescriptions,
    assumptions: e.assumptions,
    sourceAttachmentId: e.sourceAttachmentId,
    validatedById: e.validatedById,
    validatedAt: e.validatedAt,
    createdAt: e.createdAt,
    updatedAt: e.createdAt,
  };
}

/** Service des jeux d'exposition. */
export class ExposureService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
  ) {}

  /** Importe un CSV et calcule les mesures (aucun import partiel). */
  async create(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2ExposureDatasetCreateBodySchema, body);
    await this.p.authz.assert(ctx, 'm2.exposure.manage');
    const file = await this.p.storage.get(ctx, input.fileId);
    const text = (await readAll(file.stream)).toString('utf8');
    const rows = parseExposureCsv(text, { start: input.periodStart, end: input.periodEnd });
    const m = computeExposure(rows, input.method, input);
    return write(this.p, ctx, 'm2.exposure.manage', undefined, async (tctx) => {
      const rec: ExposureRecord = {
        id: newId(this.p.clock),
        substanceId: input.substanceId,
        presentationIds: input.presentationIds,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        region: input.region,
        source: input.source,
        method: input.method,
        unitsSold: m.unitsSold,
        dddValue: input.dddValue ?? null,
        dddUnit: input.dddUnit ?? null,
        strengthPerUnit: input.strengthPerUnit ?? null,
        patientYears: m.patientYears,
        patients: m.patients,
        prescriptions: m.prescriptions,
        assumptions: input.assumptions,
        sourceAttachmentId: input.fileId,
        validatedById: null,
        validatedAt: null,
        createdAt: nowIso(this.p.clock),
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'exposure', rec);
      await audit(this.p, tctx, {
        action: 'import',
        entity: m2Ref('m2_exposure_dataset', rec.id),
        after: exposureView(rec) as JsonValue,
        metadata: { rows: rows.length, fileSha256: file.sha256, available: exposureAvailable(rec) },
      });
      return exposureView(rec);
    });
  }

  /** Validation par le pv_head (une fois). */
  async validate(ctx: RequestContext, id: UUID) {
    const entity = m2Ref('m2_exposure_dataset', id);
    return write(this.p, ctx, 'm2.exposure.validate', { entity }, async (tctx) => {
      const e = await this.require(id);
      if (e.validatedAt) fail('INVALID_STATE', 'exposure_already_validated', { id });
      const now = nowIso(this.p.clock);
      const validated: ExposureRecord = { ...e, validatedById: ctx.actor.id, validatedAt: now };
      await this.store.update(tctx, 'exposure', validated);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity,
        before: { validatedAt: null },
        after: { validatedAt: now, validatedById: ctx.actor.id },
        reason: 'exposure_validated',
      });
      return exposureView(validated);
    });
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm2.exposure.read');
    return exposureView(await this.require(id));
  }

  /** Jeux demandés pour une compilation : existants, validés, même substance. */
  async forCompilation(ids: readonly string[], substanceId: string): Promise<ExposureRecord[]> {
    const out: ExposureRecord[] = [];
    for (const id of ids) {
      const e = await this.require(id);
      if (e.substanceId !== substanceId) fail('VALIDATION', 'exposure_other_substance', { id });
      if (!e.validatedAt) fail('INVALID_STATE', 'exposure_not_validated', { id });
      out.push(e);
    }
    return out;
  }

  private async require(id: string): Promise<ExposureRecord> {
    const e = await this.store.get('exposure', id);
    if (!e || e.deletedAt) fail('NOT_FOUND', 'exposure_not_found', { id });
    return e;
  }
}
