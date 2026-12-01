/**
 * Contrat commun des **API d'agrégats** des modules sources, lues par M8 (décision DC-M8-02,
 * `docs/contract-requests/2026-11-28-m8-api-agregats.md`).
 *
 * Règles communes :
 * - **aucune PII** : seules des dimensions déclarées (codes, identifiants d'entités communes,
 *   dates civiles HE, booléens, nombres) et des comptes ; un nom de dimension interdit
 *   (`FORBIDDEN_EVENT_PAYLOAD_FIELDS`) est refusé par {@link aggregateIssues} ;
 * - **`asOf` reproductible** : seuls les enregistrements créés au plus tard à `asOf` sont lus ;
 *   les dates postérieures à `asOf` sont masquées (un état fermé après `asOf` est rendu ouvert) ;
 *   le module indique son niveau de reproductibilité (`reproducibility`) ;
 * - **permission technique** du module source (`core.aggregate.read`, `m<n>.aggregate.read`),
 *   attribuée au compte de service de M8 seulement (aucun rôle humain) ;
 * - lignes triées de façon déterministe (même `asOf` ⇒ même réponse, même empreinte).
 *
 * L'API de M1 (`GET /api/v1/m1/aggregate/cases`, DC-M2-03) garde son propre contrat
 * (`aggregateCasesResponseSchema`) : M8 la lit par {@link M8_M1_CASES_ENDPOINT}.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema, isoInstantSchema, type ModuleCode } from '../common.js';
import { FORBIDDEN_EVENT_PAYLOAD_FIELDS } from '../events/define.js';

/** Valeur d'une dimension d'agrégat (jamais de texte libre). */
export const aggregateDimValueSchema = z.union([
  z.string().max(120),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.string().max(120)).max(200),
]);
/** Valeur d'une dimension. */
export type AggregateDimValue = z.infer<typeof aggregateDimValueSchema>;

/** Chaîne de requête commune : instant de gel et période facultative (dates civiles HE). */
export const aggregateQuerySchema = z
  .object({
    asOf: isoInstantSchema,
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .strict();
/** Requête d'agrégat. */
export type AggregateQuery = z.infer<typeof aggregateQuerySchema>;

/** Ligne d'agrégat : valeurs des dimensions, compte, somme facultative (unités, CAD, années). */
export const aggregateRowSchema = z
  .object({
    dims: z.record(z.string(), aggregateDimValueSchema),
    count: z.number().int().nonnegative(),
    sum: z.number().optional(),
  })
  .strict();
/** Ligne d'agrégat. */
export type AggregateRow = z.infer<typeof aggregateRowSchema>;

/**
 * Niveau de reproductibilité : `versioned` (lecture des versions verrouillées à `asOf`) ;
 * `created_before_as_of` (enregistrements créés avant `asOf`, dates ultérieures masquées).
 */
export const AGGREGATE_REPRODUCIBILITY = ['versioned', 'created_before_as_of'] as const;

/** Réponse commune d'une API d'agrégats. */
export const aggregateResponseSchema = z
  .object({
    module: z.enum(['m0', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']),
    endpoint: z.string().regex(/^[a-z][a-z0-9-]*$/),
    asOf: isoInstantSchema,
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    dimensions: z.array(z.string().regex(/^[a-z][A-Za-z0-9]*$/)),
    /** Nom de la somme (`sum`) le cas échéant (ex. `units`, `cad`, `patientYears`). */
    sumOf: z.string().optional(),
    reproducibility: z.enum(AGGREGATE_REPRODUCIBILITY),
    rows: z.array(aggregateRowSchema),
    total: z.number().int().nonnegative(),
  })
  .strict();
/** Réponse d'une API d'agrégats. */
export type AggregateResponse = z.infer<typeof aggregateResponseSchema>;

/** Déclaration d'un endpoint d'agrégats (consommé par M8). */
export interface AggregateEndpointDef {
  module: Exclude<ModuleCode, 'm1' | 'm8'>;
  endpoint: string;
  /** Chemin complet (`/api/v1/m<n>/aggregate/<endpoint>`). */
  path: string;
  /** Permission technique du module source. */
  permission: string;
  dimensions: readonly string[];
  sumOf?: string;
  /** Clé des faits produits chez M8 (`<module>.<endpoint>`). */
  factKind: string;
  summary: string;
}

function agg(
  module: AggregateEndpointDef['module'],
  endpoint: string,
  dimensions: readonly string[],
  summary: string,
  sumOf?: string,
): AggregateEndpointDef {
  const m = module === 'm0' ? 'core' : module;
  return {
    module,
    endpoint,
    path: `/api/v1/${module}/aggregate/${endpoint}`,
    permission: `${m}.aggregate.read`,
    dimensions,
    ...(sumOf ? { sumOf } : {}),
    factKind: `${module}.${endpoint.replace(/-/g, '_')}`,
    summary,
  };
}

/** Catalogue des endpoints d'agrégats (M8 §7 ; DC-M8-02). */
export const AGGREGATE_ENDPOINTS: readonly AggregateEndpointDef[] = [
  agg(
    'm0',
    'deadlines',
    [
      'ruleCode',
      'module',
      'status',
      'dueDay',
      'metDay',
      'late',
      'internal',
      'transmission',
      'day0ToMetHours',
      'lateByMinutes',
    ],
    'Échéances par règle, statut et date (M0)',
  ),
  agg(
    'm0',
    'signatures',
    ['status', 'meaning', 'module', 'openedDay', 'ageDays'],
    'Étapes de signature ouvertes (M0)',
  ),
  agg(
    'm0',
    'documents',
    ['type', 'module', 'lifecycle', 'versionStatus'],
    'Documents par type et état (M0)',
  ),
  agg(
    'm2',
    'signals',
    ['substanceId', 'status', 'validated', 'sourceType', 'openedDay', 'closedDay'],
    'Signaux (M2)',
  ),
  agg(
    'm2',
    'foreign-actions',
    ['substanceId', 'country', 'status', 'awarenessDay', 'notifiedDay', 'delayDays'],
    'Mesures étrangères (M2)',
  ),
  agg(
    'm2',
    'risk-communications',
    ['substanceId', 'type', 'status', 'disseminatedDay'],
    'Communications sur les risques (M2)',
  ),
  agg(
    'm2',
    'rmp-commitments',
    ['kind', 'status', 'dueDay', 'completedDay'],
    'Engagements des PGR (M2)',
  ),
  agg(
    'm2',
    'exposure',
    ['substanceId', 'periodStart', 'periodEnd', 'validated', 'method'],
    'Jeux d’exposition (patients-années, M2-05)',
    'patientYears',
  ),
  agg(
    'm3',
    'runs',
    [
      'strategyId',
      'substanceId',
      'frequencyDays',
      'strategyStatus',
      'runStatus',
      'scheduledDay',
      'completedDay',
    ],
    'Exécutions de la veille bibliographique (M3)',
  ),
  agg('m3', 'screening', ['substanceId', 'kind', 'day'], 'Articles triés et cas créés (M3)'),
  agg(
    'm4',
    'complaints',
    ['presentationId', 'category', 'status', 'critical', 'receivedDay', 'closedDay'],
    'Plaintes qualité (M4)',
  ),
  agg('m4', 'recalls', ['recallClass', 'status', 'decisionDay', 'closedDay'], 'Rappels (M4)'),
  agg(
    'm4',
    'shortages',
    ['presentationId', 'kind', 'status', 'startDay', 'endDay', 'durationDays'],
    'Pénuries et cessations (M4)',
  ),
  agg('m4', 'rsd-incidents', ['type', 'status', 'day0Day', 'closedDay'], 'Incidents RSD (M4)'),
  agg(
    'm4',
    'sales',
    ['presentationId', 'month'],
    'Unités vendues (mouvements `sale`, hors échantillons ; import M4 §11.3)',
    'units',
  ),
  agg(
    'm5',
    'authorizations',
    ['subtype', 'status', 'authority', 'decisionDay', 'withinStandard'],
    'Autorisations par type et statut (M5)',
  ),
  agg(
    'm5',
    'milestones',
    ['kind', 'status', 'critical', 'baseEndDay', 'actualEndDay', 'slipDays'],
    'Jalons du plan de référence (M5)',
  ),
  agg('m5', 'fees', ['feeCode', 'day', 'paid'], 'Frais engagés (CAD, M5)', 'cad'),
  agg(
    'm5',
    'market',
    ['presentationId', 'type', 'status'],
    'Marché : inscriptions RAMQ et droits de vendre (M5)',
  ),
  agg(
    'm6',
    'submissions',
    ['authority', 'channel', 'status', 'sourceModule', 'sentDay', 'receiptDay'],
    'Soumissions (M6)',
  ),
  agg(
    'm6',
    'acks',
    ['type', 'negative', 'environment', 'receivedDay'],
    'Accusés de réception (M6)',
  ),
  agg(
    'm7',
    'sops',
    ['family', 'status', 'reviewState', 'effectiveDay', 'nextReviewDay'],
    'PNF et revues (M7)',
  ),
  agg(
    'm7',
    'training',
    ['sopCode', 'status', 'dueDay', 'completedDay', 'overdue'],
    'Assignations de formation (M7)',
  ),
  agg('m7', 'deviations', ['source', 'status', 'detectedDay', 'closedDay'], 'Déviations (M7)'),
  agg('m7', 'capa', ['sourceType', 'status', 'dueDay', 'implementedDay'], 'CAPA (M7)'),
  agg(
    'm7',
    'validation',
    ['kind', 'result', 'reqStatus', 'covered'],
    'Validation : exécutions de tests et couverture des REQ (M7)',
  ),
  agg(
    'm7',
    'gui0063',
    ['code', 'category', 'numerator', 'denominator', 'alert'],
    'Préparation à l’inspection GUI-0063 (repris de M7-23 sans recalcul)',
  ),
];

/**
 * Dimension qui date chaque fait chez M8 (`at`) et, le cas échéant, sa fin (`until`) ; sans
 * `at`, le fait est daté du jour de la lecture (`pulledDay` : indicateurs « à date »).
 */
export const AGGREGATE_FACT_TIME: Readonly<Record<string, { at?: string; until?: string }>> = {
  'm0.deadlines': { at: 'dueDay' },
  'm0.signatures': {},
  'm0.documents': {},
  'm2.signals': { at: 'openedDay', until: 'closedDay' },
  'm2.foreign_actions': { at: 'awarenessDay' },
  'm2.risk_communications': { at: 'disseminatedDay' },
  'm2.rmp_commitments': {},
  'm2.exposure': { at: 'periodStart', until: 'periodEnd' },
  'm3.runs': { at: 'completedDay' },
  'm3.screening': { at: 'day' },
  'm4.complaints': { at: 'receivedDay', until: 'closedDay' },
  'm4.recalls': { at: 'decisionDay', until: 'closedDay' },
  'm4.shortages': { at: 'startDay', until: 'endDay' },
  'm4.rsd_incidents': { at: 'day0Day', until: 'closedDay' },
  'm4.sales': { at: 'month' },
  'm5.authorizations': {},
  'm5.milestones': {},
  'm5.fees': { at: 'day' },
  'm5.market': {},
  'm6.submissions': { at: 'sentDay' },
  'm6.acks': { at: 'receivedDay' },
  'm7.sops': {},
  'm7.training': {},
  'm7.deviations': { at: 'detectedDay', until: 'closedDay' },
  'm7.capa': { at: 'implementedDay' },
  'm7.validation': {},
  'm7.gui0063': {},
  'm1.cases': { at: 'day0' },
};

/** API agrégée de M1 (DC-M2-03), lue par M8 sous `m1.aggregate.read`. */
export const M8_M1_CASES_ENDPOINT = {
  module: 'm1',
  path: '/api/v1/m1/aggregate/cases',
  permission: 'm1.aggregate.read',
  factKind: 'm1.cases',
} as const;

/** Endpoint d'agrégats par module et nom. */
export function findAggregateEndpoint(
  module: string,
  endpoint: string,
): AggregateEndpointDef | undefined {
  return AGGREGATE_ENDPOINTS.find((e) => e.module === module && e.endpoint === endpoint);
}

const norm = (s: string) => s.toLowerCase().replace(/[_-]/g, '');
const FORBIDDEN = new Set(FORBIDDEN_EVENT_PAYLOAD_FIELDS.map(norm));

/** Problèmes d'une réponse d'agrégats (dimension non déclarée ou interdite, ordre, total). */
export function aggregateIssues(res: AggregateResponse, def?: AggregateEndpointDef): string[] {
  const issues: string[] = [];
  const declared = new Set(def?.dimensions ?? res.dimensions);
  for (const d of res.dimensions) {
    if (FORBIDDEN.has(norm(d))) issues.push(`dimension interdite (PII) : ${d}`);
    if (!declared.has(d)) issues.push(`dimension non déclarée : ${d}`);
  }
  const total = res.rows.reduce((n, r) => n + r.count, 0);
  if (total !== res.total) issues.push(`total ${res.total} ≠ somme des lignes ${total}`);
  for (const r of res.rows) {
    for (const k of Object.keys(r.dims)) {
      if (!res.dimensions.includes(k)) issues.push(`ligne : dimension inattendue ${k}`);
    }
  }
  return issues;
}

/** Date civile HE (`YYYY-MM-DD`) d'un instant, ou `null`. */
export function torontoDay(at: Date | null | undefined): string | null {
  if (!at) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** Masque une date postérieure à `asOf` (reproductibilité). */
export function dayAsOf(at: Date | null | undefined, asOf: Date): string | null {
  if (!at || at.getTime() > asOf.getTime()) return null;
  return torontoDay(at);
}

/** Élément brut à regrouper : dimensions (sans PII) et somme facultative. */
export interface AggregateItem {
  dims: Record<string, AggregateDimValue>;
  sum?: number;
}

/**
 * Regroupe des éléments par valeurs de dimensions, en ordre déterministe (clé canonique), et
 * construit la réponse commune. Aucune PII : seules les dimensions déclarées sont gardées.
 */
export function buildAggregateResponse(
  def: AggregateEndpointDef,
  query: AggregateQuery,
  items: readonly AggregateItem[],
  reproducibility: (typeof AGGREGATE_REPRODUCIBILITY)[number] = 'created_before_as_of',
): AggregateResponse {
  const groups = new Map<string, AggregateRow>();
  for (const it of items) {
    const dims: Record<string, AggregateDimValue> = {};
    for (const d of def.dimensions) {
      const v = it.dims[d];
      dims[d] = Array.isArray(v) ? [...v].sort() : (v ?? null);
    }
    const key = JSON.stringify(def.dimensions.map((d) => dims[d]));
    const row = groups.get(key);
    if (row) {
      row.count += 1;
      if (it.sum !== undefined) row.sum = round6((row.sum ?? 0) + it.sum);
    } else {
      groups.set(key, {
        dims,
        count: 1,
        ...(def.sumOf ? { sum: round6(it.sum ?? 0) } : {}),
      });
    }
  }
  const rows = [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, r]) => r);
  return {
    module: def.module,
    endpoint: def.endpoint,
    asOf: query.asOf,
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
    dimensions: [...def.dimensions],
    ...(def.sumOf ? { sumOf: def.sumOf } : {}),
    reproducibility,
    rows,
    total: rows.reduce((n, r) => n + r.count, 0),
  };
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}
