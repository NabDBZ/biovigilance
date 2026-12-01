/**
 * Lecture des numéros AER d'un extrait Canada Vigilance déposé par M5 (REQ-M1-012). Le format exact
 * de l'extrait est une question ouverte (Q-04) : valeur prudente, CSV ou TSV avec une colonne
 * d'en-tête contenant `aer` (insensible à la casse) ; les autres colonnes sont ignorées et jamais
 * conservées (aucune donnée de patient). Un fichier sans cette colonne donne une liste vide.
 *
 * @packageDocumentation
 */

/** Extrait les numéros AER (uniques) d'un texte CSV ou TSV. */
export function parseCvAerNumbers(text: string): string[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const header = lines[0];
  if (!header) return [];
  const sep = header.includes('\t') ? '\t' : header.includes(';') ? ';' : ',';
  const col = header.split(sep).findIndex((h) => /aer/i.test(h.replace(/"/g, '')));
  if (col < 0) return [];
  const out = new Set<string>();
  for (const l of lines.slice(1)) {
    const v = l.split(sep)[col]?.replace(/"/g, '').trim();
    if (v) out.add(v);
  }
  return [...out];
}
