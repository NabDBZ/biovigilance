/**
 * Surlignage du passage cité dans la couche texte de pdf.js (IA-01 §6, lot L6).
 *
 * `TextLayer` crée un `div` (élément `span`) par élément texte de `getTextContent()`, dans
 * l'ordre : `textDivs[i]` correspond à `items[i]` (hors contenu balisé). Chaque portion à surligner
 * remplace le texte de son `span` par « avant / marque / après » ; la marque garde le flux du
 * `span` et donc sa position sur la page.
 *
 * @packageDocumentation
 */
import type { ItemRange } from './model';

/** Libellés traduits annoncés aux lecteurs d'écran. */
export interface HighlightLabels {
  start: string;
  end: string;
}

function srOnly(text: string): HTMLSpanElement {
  const el = document.createElement('span');
  el.className = 'bv-sr-only';
  el.textContent = text;
  return el;
}

/**
 * Surligne les portions données dans les `span` de la couche texte ; renvoie la première marque
 * (pour la faire défiler à l'écran) ou `null` si rien n'est surligné.
 */
export function applyTextLayerHighlight(
  textDivs: readonly HTMLElement[],
  ranges: readonly ItemRange[],
  labels: HighlightLabels,
): HTMLElement | null {
  let first: HTMLElement | null = null;
  let last: HTMLElement | null = null;
  for (const r of ranges) {
    const div = textDivs[r.index];
    if (!div) continue;
    const text = div.textContent ?? '';
    const mark = document.createElement('span');
    mark.className = 'bv-passage-mark';
    mark.dataset['passageMark'] = '';
    mark.textContent = text.slice(r.start, r.end);
    const nodes: Node[] = [];
    if (r.start > 0) nodes.push(document.createTextNode(text.slice(0, r.start)));
    nodes.push(mark);
    if (r.end < text.length) nodes.push(document.createTextNode(text.slice(r.end)));
    div.replaceChildren(...nodes);
    first ??= mark;
    last = mark;
  }
  if (first && last) {
    first.before(srOnly(labels.start));
    last.after(srOnly(labels.end));
  }
  return first;
}
