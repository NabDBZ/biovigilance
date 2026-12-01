/**
 * Résolution du fil d'Ariane : rubrique du registre de navigation, puis sous-pages connues des
 * modules (listes et écrans nommés), puis « Détail » pour un identifiant. Une page de liste sous
 * une rubrique (ex. `/m3/strategies`, `/submissions/profile`, `/quality/capa`) porte son propre
 * libellé, et non « Détail ».
 *
 * @packageDocumentation
 */

/** Entrée de navigation utile au fil d'Ariane. */
export interface TrailEntry {
  href: string;
  label: string;
}

/** Élément du fil (sans `href` : page courante). */
export interface TrailItem {
  href?: string;
  label: string;
}

/**
 * Sous-pages connues → clé i18n complète de leur libellé (clés existantes des modules) ; `*`
 * remplace un identifiant. Une sous-page absente reste résolue prudemment : identifiant →
 * « Détail ».
 */
export const SUBPAGE_LABEL_KEYS: Readonly<Record<string, string>> = {
  // M3
  '/m3/strategies': 'm3.nav.strategies',
  '/m3/runs': 'm3.nav.runs',
  '/m3/screening/l1': 'm3.nav.screeningL1',
  '/m3/cases': 'm3.nav.cases',
  '/m3/period-summary': 'm3.nav.periodSummary',
  // M4
  '/m4/shortages': 'm4.screens.shortage.title',
  '/m4/complaints': 'm4.screens.complaint.title',
  '/m4/complaints/new': 'm4.full.links.complaintNew',
  '/m4/hha/new': 'm4.full.links.hhaNew',
  '/m4/rsd': 'm4.screens.rsd_incident.title',
  '/m4/rsd/new': 'm4.full.links.incidentNew',
  '/m4/rsd/counts': 'm4.full.links.counts',
  '/m4/rsd/registers': 'm4.full.links.registers',
  '/m4/forecast': 'm4.full.links.forecast',
  '/m4/no-sale': 'm4.full.links.noSale',
  '/m4/imports': 'm4.full.links.imports',
  '/m4/settings': 'm4.full.links.settings',
  '/m4/recalls/*/consignees': 'm4.full.consignees.title',
  // M6
  '/submissions/profile': 'm6.nav.profile',
  '/submissions/dossiers': 'm6.nav.dossiers',
  '/submissions/enrollments': 'm6.nav.enrollments',
  '/submissions/transmissions': 'm6.nav.transmissions',
  '/submissions/queue': 'm6.nav.queue',
  '/submissions/outages': 'm6.nav.outages',
  '/submissions/reconciliation': 'm6.nav.reconciliation',
  '/submissions/dashboard': 'm6.nav.dashboard',
  // M7
  '/quality/validation': 'm7.quality.sections.validation',
  '/quality/changes': 'm7.quality.sections.changes',
  '/quality/deviations': 'm7.quality.sections.deviations',
  '/quality/capa': 'm7.quality.sections.capa',
  '/quality/sops': 'm7.quality.sections.sops',
  '/quality/training': 'm7.quality.sections.training',
  '/quality/suppliers': 'm7.quality.sections.suppliers',
  '/quality/audits': 'm7.quality.sections.audits',
  '/quality/inspections': 'm7.quality.sections.inspections',
  '/quality/privacy': 'm7.quality.sections.privacy',
  '/quality/continuity': 'm7.quality.sections.continuity',
  // M8
  '/stats/products': 'm8.nav.products',
  '/stats/protocols': 'm8.nav.protocols',
  '/stats/compliance': 'm8.nav.compliance',
  '/stats/snapshots': 'm8.nav.snapshots',
  '/stats/definitions': 'm8.nav.definitions',
};

/** Segment qui désigne un enregistrement (UUID, numéro, numéro métier du type `BIO-…-000123`). */
export function isIdentifierSegment(segment: string): boolean {
  return (
    /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(segment) ||
    /^\d+$/.test(segment) ||
    /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*-\d+$/.test(segment)
  );
}

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Fil d'Ariane de `pathname` (sans la langue), ou `null` hors de toute rubrique connue.
 * `subpageLabel` traduit une clé de {@link SUBPAGE_LABEL_KEYS}.
 */
export function resolveTrail(input: {
  pathname: string;
  entries: readonly TrailEntry[];
  home: string;
  detail: string;
  subpageLabel: (key: string) => string;
}): TrailItem[] | null {
  const { pathname, home, detail } = input;
  if (pathname === '/') return null;
  const entries = input.entries.filter((e) => e.href !== '/');
  const exact = entries
    .filter((e) => isActive(pathname, e.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const items: TrailItem[] = [{ href: '/', label: home }];
  if (!exact) {
    const section = pathname.split('/')[1];
    const sibling = entries.find((e) => e.href.split('/')[1] === section);
    if (!sibling) return null;
    items.push({ href: sibling.href, label: sibling.label });
    return items;
  }
  if (exact.href === pathname) {
    items.push({ label: exact.label });
    return items;
  }
  items.push({ href: exact.href, label: exact.label });
  const segments = pathname.slice(exact.href.length).split('/').filter(Boolean);
  let path = exact.href;
  let pattern = exact.href;
  let current = false;
  segments.forEach((segment, i) => {
    path = `${path}/${segment}`;
    pattern = `${pattern}/${isIdentifierSegment(segment) ? '*' : segment}`;
    const last = i === segments.length - 1;
    const key = SUBPAGE_LABEL_KEYS[path] ?? SUBPAGE_LABEL_KEYS[pattern];
    const label = key ? input.subpageLabel(key) : isIdentifierSegment(segment) ? detail : null;
    if (label === null) return; // segment de structure sans page propre (ex. `hha`, `screening`)
    // Un seul « Détail », au niveau le plus profond (ex. rappel › destinataires).
    if (label === detail && items[items.length - 1]?.label === detail) items.pop();
    items.push(last ? { label } : { href: path, label });
    if (last) current = true;
  });
  // Dernier segment inconnu et sans identifiant : page de détail ou d'action, comme avant.
  if (!current) {
    const prev = items[items.length - 1];
    if (prev?.label === detail) delete prev.href;
    else items.push({ label: detail });
  }
  return items;
}
