/**
 * Revue et rattachement des items importés (lot M0-39) : heuristiques **PII** (dates de
 * naissance, numéros d'assurance maladie et d'assurance sociale, mentions « patient ») et
 * **suggestions** de rattachement (DIN `\b\d{8}\b` comparés au référentiel, noms de produits,
 * DCI, partenaires). Les suggestions sont des propositions : seule la personne qui revoit
 * l'item décide (confirmation ou exclusion motivée).
 *
 * @packageDocumentation
 */

/** Résultat des heuristiques PII. */
export interface PiiHeuristics {
  suspected: boolean;
  reasons: ('birth_date' | 'health_number' | 'sin' | 'patient_mention' | 'postal_address')[];
}

/** Heuristiques PII (valeurs prudentes : un doute suffit). */
export function piiHeuristics(text: string): PiiHeuristics {
  const t = text.normalize('NFC');
  const reasons: PiiHeuristics['reasons'] = [];
  if (/\b(n[ée]e?\s+le|date\s+de\s+naissance|ddn|dob|date\s+of\s+birth|born\s+on)\b/i.test(t)) {
    reasons.push('birth_date');
  }
  if (/\b[A-Z]{4}\s?\d{4}\s?\d{4}\b/.test(t)) reasons.push('health_number');
  if (/\b\d{3}[ -]\d{3}[ -]\d{3}\b/.test(t)) reasons.push('sin');
  if (/\b(patient|patiente|patients|patientes)\b/i.test(t)) reasons.push('patient_mention');
  if (/\b[A-CEGHJ-NPR-TVXY]\d[A-CEGHJ-NPR-TV-Z]\s?\d[A-CEGHJ-NPR-TV-Z]\d\b/i.test(t)) {
    reasons.push('postal_address');
  }
  return { suspected: reasons.length > 0, reasons };
}

/** Référentiel minimal pour les suggestions. */
export interface SuggestionSources {
  presentations: { id: string; din: string | null; productId: string }[];
  products: { id: string; brandName: string }[];
  substances: { id: string; innFr: string; innEn: string }[];
  organizations: { id: string; legalName: string }[];
}

/** Suggestion de rattachement. */
export interface LinkSuggestion {
  kind: 'din' | 'product' | 'substance' | 'organization';
  value: string;
  refId?: string;
  confidence: number;
}

function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** Suggestions de rattachement d'un texte. */
export function suggestLinks(text: string, src: SuggestionSources): LinkSuggestion[] {
  const out: LinkSuggestion[] = [];
  const seen = new Set<string>();
  const add = (s: LinkSuggestion) => {
    const k = `${s.kind}:${s.refId ?? s.value}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(s);
  };
  for (const m of text.matchAll(/\b\d{8}\b/g)) {
    const din = m[0];
    const p = src.presentations.find((x) => x.din === din);
    add({ kind: 'din', value: din, ...(p ? { refId: p.id } : {}), confidence: p ? 0.95 : 0.3 });
  }
  const t = norm(text);
  for (const p of src.products) {
    const name = norm(p.brandName.replace(/\(.*?\)/g, '').trim());
    if (name.length >= 4 && t.includes(name))
      add({ kind: 'product', value: p.brandName, refId: p.id, confidence: 0.8 });
  }
  for (const s of src.substances) {
    for (const inn of [s.innFr, s.innEn]) {
      const n = norm(inn);
      if (n.length >= 4 && t.includes(n))
        add({ kind: 'substance', value: inn, refId: s.id, confidence: 0.7 });
    }
  }
  for (const o of src.organizations) {
    const n = norm(o.legalName.replace(/\(.*?\)/g, '').trim());
    if (n.length >= 5 && t.includes(n))
      add({ kind: 'organization', value: o.legalName, refId: o.id, confidence: 0.6 });
  }
  return out.sort((a, b) => b.confidence - a.confidence);
}
