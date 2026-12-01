/**
 * Procès-verbal de transfert du premier lot (lot M0-54) : compare le plan aux éléments importés
 * (hachages), liste les écarts et les exclusions motivées, et produit le texte du PV que l'AQ
 * signe dans BioVigil (signature M0, signification « approuvé »). Le lot est `completed` seulement
 * si chaque fichier du plan est importé à l'identique ou exclu avec motif.
 *
 * @packageDocumentation
 */
import type { BatchPlan } from './plan.js';

/** Élément constaté après l'import. */
export interface ImportedItem {
  relativePath: string;
  sha256: string;
  status: 'confirmed' | 'excluded';
  exclusionReason?: string;
  documentNumber?: string;
}

/** Résultat de la réconciliation. */
export interface Reconciliation {
  completed: boolean;
  confirmed: number;
  excluded: number;
  missing: string[];
  hashMismatches: string[];
  unplanned: string[];
  excludedWithoutReason: string[];
}

/** Réconcilie le plan et l'import. */
export function reconcile(plan: BatchPlan, imported: readonly ImportedItem[]): Reconciliation {
  const planned = new Map(plan.items.map((i) => [i.relativePath, i]));
  const seen = new Set<string>();
  const out: Reconciliation = {
    completed: false,
    confirmed: 0,
    excluded: 0,
    missing: [],
    hashMismatches: [],
    unplanned: [],
    excludedWithoutReason: [],
  };
  for (const it of imported) {
    const p = planned.get(it.relativePath);
    if (!p) {
      out.unplanned.push(it.relativePath);
      continue;
    }
    seen.add(it.relativePath);
    if (it.status === 'excluded') {
      out.excluded++;
      if (!it.exclusionReason?.trim()) out.excludedWithoutReason.push(it.relativePath);
    } else {
      out.confirmed++;
      if (it.sha256 !== p.sha256) out.hashMismatches.push(it.relativePath);
    }
  }
  out.missing = [...planned.keys()].filter((k) => !seen.has(k));
  out.completed =
    plan.missingSources.length === 0 &&
    out.missing.length === 0 &&
    out.hashMismatches.length === 0 &&
    out.unplanned.length === 0 &&
    out.excludedWithoutReason.length === 0;
  return out;
}

/** Texte du procès-verbal (Markdown), prêt pour la signature de l'AQ. */
export function renderTransferRecord(
  plan: BatchPlan,
  rec: Reconciliation,
  meta: { batchNumber: string; at: string },
): string {
  const list = (title: string, xs: readonly string[]): string[] =>
    xs.length ? [`- ${title} : ${xs.join(', ')}`] : [];
  return [
    `# Procès-verbal de transfert — lot ${meta.batchNumber}`,
    '',
    `- Date : ${meta.at}`,
    `- Source : ${plan.sourceDescription}`,
    '- Classement : AR-LEGACY ; confidentialité : confidential',
    `- Fichiers planifiés : ${plan.items.length} ; confirmés : ${rec.confirmed} ; exclus : ${rec.excluded}`,
    ...list('Sources attendues absentes', plan.missingSources),
    ...list('Fichiers non importés', rec.missing),
    ...list('Hachages divergents', rec.hashMismatches),
    ...list('Fichiers hors plan', rec.unplanned),
    ...list('Exclusions sans motif', rec.excludedWithoutReason),
    `- Résultat : ${rec.completed ? 'lot complet (completed)' : 'lot incomplet : à corriger avant signature'}`,
    '',
    'Signature de l’assurance qualité (BioVigil, réauthentification) : ________________',
    '',
  ].join('\n');
}
