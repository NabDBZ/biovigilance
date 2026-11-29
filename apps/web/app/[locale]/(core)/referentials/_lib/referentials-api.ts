/**
 * Client typé des référentiels (lot M0-43, écran E13) et description des champs affichés et
 * modifiables par type. Schémas de `@biovigil/contracts` (`referentialViewSchemas`).
 */
import {
  AUTHORIZATION_STATUSES,
  AUTHORIZATION_TYPES,
  DIN_STATUSES,
  PARTNER_TYPES,
  PRODUCT_STATUSES,
  REFERENTIAL_KINDS,
  REGULATORY_ROLES,
  RSD_SCHEDULES,
  RSD_SYMBOLS,
  m0Api,
  pageSchema,
  referentialViewSchemas,
  type ReferentialKind,
} from '@biovigil/contracts';
import { z } from 'zod';
import { parseInput, request } from '../../documents/_lib/api-client';

export { REFERENTIAL_KINDS };
export type { ReferentialKind };

/** Vue d'un élément, selon son type. */
export type ReferentialView<K extends ReferentialKind = ReferentialKind> = z.infer<
  (typeof referentialViewSchemas)[K]
>;

/** Type de champ d'un formulaire de référentiel. */
export type FieldType = 'text' | 'date' | 'boolean' | 'number' | 'select' | 'ref';

/** Champ d'un référentiel. */
export interface FieldDef {
  key: string;
  type: FieldType;
  options?: readonly string[];
  required?: boolean;
  /** Renseignement personnel (employé) : masqué par défaut à l'écran. */
  pii?: boolean;
  /** Affiché seulement (modifié par un autre parcours). */
  readOnly?: boolean;
}

/** Champs par type de référentiel. */
export const REFERENTIAL_FIELDS: Readonly<Record<ReferentialKind, readonly FieldDef[]>> = {
  product: [
    { key: 'brandName', type: 'text', required: true },
    { key: 'dosageForm', type: 'text', required: true },
    { key: 'route', type: 'text', required: true },
    { key: 'sterile', type: 'boolean' },
    { key: 'storageCondition', type: 'text' },
    { key: 'status', type: 'select', options: PRODUCT_STATUSES, required: true },
  ],
  presentation: [
    { key: 'productId', type: 'ref', required: true, readOnly: true },
    { key: 'strength', type: 'text', required: true },
    { key: 'din', type: 'text', readOnly: true },
    { key: 'dinStatus', type: 'select', options: DIN_STATUSES, readOnly: true },
    { key: 'marketDate', type: 'date' },
    { key: 'upcGtin', type: 'text' },
    { key: 'unitsPerPack', type: 'number' },
  ],
  substance: [
    { key: 'innFr', type: 'text', required: true },
    { key: 'innEn', type: 'text', required: true },
    { key: 'rsdSchedule', type: 'select', options: RSD_SCHEDULES, required: true },
    { key: 'symbol', type: 'select', options: RSD_SYMBOLS, required: true },
    { key: 'atcCode', type: 'text' },
  ],
  organization: [
    { key: 'legalName', type: 'text', required: true },
    { key: 'neq', type: 'text' },
    { key: 'delNumber', type: 'text' },
    { key: 'countryCode', type: 'text', required: true },
    { key: 'provinceCode', type: 'text' },
  ],
  partner: [
    { key: 'organizationId', type: 'ref', required: true, readOnly: true },
    { key: 'partnerType', type: 'select', options: PARTNER_TYPES, required: true },
    { key: 'active', type: 'boolean' },
  ],
  person: [
    { key: 'fullName', type: 'text', required: true, pii: true },
    { key: 'title', type: 'text' },
    { key: 'workEmail', type: 'text', pii: true },
    { key: 'organizationId', type: 'ref', required: true, readOnly: true },
  ],
  authorization: [
    { key: 'type', type: 'select', options: AUTHORIZATION_TYPES, required: true },
    { key: 'number', type: 'text' },
    { key: 'status', type: 'select', options: AUTHORIZATION_STATUSES, required: true },
    { key: 'holderOrganizationId', type: 'ref', required: true, readOnly: true },
    { key: 'issuedAt', type: 'date' },
    { key: 'expiresAt', type: 'date' },
    { key: 'conditions', type: 'text' },
  ],
};

/** Types que l'écran sait créer (les autres naissent d'un parcours dédié ou d'un import). */
export const CREATABLE_KINDS: readonly ReferentialKind[] = ['product', 'substance'];

/** Champ principal (titre) d'un élément. */
export function titleOf(kind: ReferentialKind, item: Record<string, unknown>): string {
  const key: Record<ReferentialKind, string> = {
    product: 'brandName',
    presentation: 'strength',
    substance: 'innFr',
    organization: 'legalName',
    partner: 'partnerType',
    person: 'fullName',
    authorization: 'number',
  };
  const v = item[key[kind]];
  return typeof v === 'string' && v ? v : String(item.id ?? '');
}

/** Masque un renseignement personnel : initiales seulement. */
export function maskPii(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => `${w.slice(0, 1)}•••`)
    .join(' ');
}

/** Valeurs d'un formulaire → données JSON (champs vides retirés ; inchangés retirés en édition). */
export function formToData(
  fields: readonly FieldDef[],
  values: Record<string, string>,
  original?: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const f of fields) {
    if (f.readOnly && original) continue;
    const raw = values[f.key];
    if (raw === undefined) continue;
    let v: string | number | boolean | undefined;
    if (f.type === 'boolean') v = raw === 'true';
    else if (f.type === 'number') v = raw.trim() ? Number(raw) : undefined;
    else v = raw.trim() || undefined;
    if (v === undefined) continue;
    if (original && original[f.key] === v) continue;
    out[f.key] = v;
  }
  return out;
}

/** Valeurs initiales d'un formulaire. */
export function dataToForm(
  fields: readonly FieldDef[],
  item?: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const v = item?.[f.key];
    if (f.type === 'boolean') out[f.key] = v === true ? 'true' : 'false';
    else if (v === undefined || v === null)
      out[f.key] = f.type === 'select' ? (f.options?.[0] ?? '') : '';
    else out[f.key] = String(v);
  }
  return out;
}

const designationBody = m0Api.referentials.designationBodySchema;
export { REGULATORY_ROLES };

export const referentialsApi = {
  list: async <K extends ReferentialKind>(kind: K) =>
    request('GET', `/referentials/${kind}`, {
      query: { limit: 200 },
      schema: pageSchema(referentialViewSchemas[kind]),
    }) as Promise<{ items: ReferentialView<K>[]; nextCursor?: string; total?: number }>,
  get: async <K extends ReferentialKind>(kind: K, id: string) =>
    request('GET', `/referentials/${kind}/${encodeURIComponent(id)}`, {
      schema: referentialViewSchemas[kind],
    }) as Promise<ReferentialView<K>>,
  create: async (kind: ReferentialKind, data: Record<string, unknown>) =>
    request('POST', `/referentials/${kind}`, {
      body: parseInput(m0Api.referentialWriteBodySchema, { data }),
      schema: z.object({ id: z.string() }).passthrough(),
    }),
  update: async (
    kind: ReferentialKind,
    id: string,
    data: Record<string, unknown>,
    reason: string,
  ) =>
    request('PATCH', `/referentials/${kind}/${encodeURIComponent(id)}`, {
      body: parseInput(m0Api.referentialWriteBodySchema, {
        data,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      }),
      schema: z.object({ id: z.string() }).passthrough(),
    }),
  addDesignation: async (id: string, body: z.input<typeof designationBody>) =>
    request('POST', `/referentials/person/${encodeURIComponent(id)}/designations`, {
      body: parseInput(designationBody, body),
      schema: referentialViewSchemas.person,
    }),
};
