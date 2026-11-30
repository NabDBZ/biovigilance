/**
 * Définitions des indicateurs (REQ-M8-003) : empreinte canonique d'une version de définition et
 * vue publiée. Tant qu'aucune version n'est approuvée en base, la version 1 du catalogue est
 * publiée « proposée » (`draft`) et refusée dans un instantané (§3).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import {
  M8_METRIC_CATALOGUE,
  type M8DefinitionStatus,
  type M8MetricDefinitionDef,
  type M8MetricDefinitionView,
} from '@biovigil/contracts/m8';

/** JSON canonique (clés triées) : même définition = même empreinte. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Empreinte SHA-256 d'une version de définition (hors valeurs attendues du jeu fixe). */
export function definitionHash(def: M8MetricDefinitionDef): string {
  const { fixture: _fixture, ...rest } = def;
  void _fixture;
  return createHash('sha256').update(canonicalJson(rest)).digest('hex');
}

/** Vue publiée d'une définition du catalogue. */
export function definitionView(
  def: M8MetricDefinitionDef,
  status: M8DefinitionStatus = 'draft',
  approvedAt?: string,
): M8MetricDefinitionView {
  return {
    code: def.code,
    version: def.version,
    status,
    title: def.title,
    formula: def.formula,
    source: def.source,
    sourceKind: def.sourceKind,
    sourceRefs: def.sourceRefs,
    periodKind: def.periodKind,
    exclusions: def.exclusions,
    unit: def.unit,
    dimensions: def.dimensions,
    ownerRole: def.ownerRole,
    dashboard: def.dashboard,
    section: def.section,
    ...(def.method ? { method: def.method } : {}),
    hashSha256: definitionHash(def),
    fixtureRef: def.fixture.ref,
    expected: def.fixture.expected,
    ...(approvedAt ? { approvedAt } : {}),
    hasDrilldown: !!def.drilldown,
  };
}

/** Catalogue publié (une entrée par indicateur, dernière version). */
export function catalogueViews(
  approved: ReadonlyMap<string, { status: M8DefinitionStatus; approvedAt?: string }> = new Map(),
): M8MetricDefinitionView[] {
  return M8_METRIC_CATALOGUE.map((def) => {
    const a = approved.get(`${def.code}@${def.version}`);
    return definitionView(def, a?.status ?? 'draft', a?.approvedAt);
  });
}

/** Texte et version d'une ligne de définition en base (l'expression reste celle du catalogue). */
export interface DefinitionTexts {
  code: string;
  version: number;
  status: M8DefinitionStatus;
  approvedAt?: Date | undefined;
  texts: {
    title: { fr: string; en: string };
    formula: { fr: string; en: string };
    exclusions: { fr: string; en: string };
    method?: { fr: string; en: string } | undefined;
  };
}

/** Définition effective : catalogue (expression) + textes de la version de la ligne. */
export function effectiveDefinition(
  base: M8MetricDefinitionDef,
  row: DefinitionTexts,
): M8MetricDefinitionDef {
  return {
    ...base,
    version: row.version,
    title: row.texts.title,
    formula: row.texts.formula,
    exclusions: row.texts.exclusions,
    ...(row.texts.method ? { method: row.texts.method } : {}),
  };
}

/**
 * Définition publiée d'un indicateur : la version approuvée en base (textes de cette version),
 * sinon la version 1 du catalogue, « proposée » (`draft`).
 */
export function resolveDefinition(
  base: M8MetricDefinitionDef,
  rows: readonly DefinitionTexts[],
): { def: M8MetricDefinitionDef; status: M8DefinitionStatus; approvedAt?: string } {
  const approved = rows
    .filter((r) => r.code === base.code && r.status === 'approved')
    .sort((a, b) => b.version - a.version)[0];
  if (approved) {
    return {
      def: effectiveDefinition(base, approved),
      status: 'approved',
      ...(approved.approvedAt ? { approvedAt: approved.approvedAt.toISOString() } : {}),
    };
  }
  return { def: base, status: 'draft' };
}
