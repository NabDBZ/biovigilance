/**
 * Analyseur XML minimal et tolérant (éléments, attributs, texte, entités XML et numériques) pour
 * les formats d'export bibliographiques (XML PubMed, XML Embase). Pas de DTD ni d'entités
 * externes (aucune résolution réseau ; protection XXE par construction).
 *
 * @packageDocumentation
 */

/** Nœud élément. */
export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: (XmlElement | string)[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Décode les entités XML et les références numériques. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code =
        e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Analyse un document XML en arbre ; lève une erreur sur balise mal fermée. */
export function parseXml(xml: string): XmlElement {
  const root: XmlElement = { name: '#root', attrs: {}, children: [] };
  const stack: XmlElement[] = [root];
  const re =
    /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<![^>]*>|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1] as XmlElement;
    if (m[1] !== undefined) top.children.push(m[1]);
    else if (m[2] !== undefined) {
      if (top.name !== m[2]) throw new Error(`xml: </${m[2]}> inattendu`);
      stack.pop();
    } else if (m[3] !== undefined) {
      const attrs: Record<string, string> = {};
      for (const a of (m[4] ?? '').matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        attrs[a[1] as string] = decodeEntities(a[2] ?? a[3] ?? '');
      }
      const el: XmlElement = { name: m[3], attrs, children: [] };
      top.children.push(el);
      if (m[5] !== '/') stack.push(el);
    } else if (m[6] !== undefined) {
      top.children.push(decodeEntities(m[6]));
    }
  }
  if (stack.length !== 1) throw new Error('xml: élément non fermé');
  return root;
}

/** Enfants éléments d'un nom donné. */
export function children(el: XmlElement | undefined, name: string): XmlElement[] {
  return (el?.children ?? []).filter(
    (c): c is XmlElement => typeof c !== 'string' && c.name === name,
  );
}

/** Premier descendant suivant un chemin (`A/B/C`). */
export function find(el: XmlElement | undefined, path: string): XmlElement | undefined {
  let cur = el;
  for (const part of path.split('/')) {
    cur = children(cur, part)[0];
    if (!cur) return undefined;
  }
  return cur;
}

/** Tous les descendants suivant un chemin. */
export function findAll(el: XmlElement | undefined, path: string): XmlElement[] {
  const parts = path.split('/');
  let cur: XmlElement[] = el ? [el] : [];
  for (const part of parts) cur = cur.flatMap((c) => children(c, part));
  return cur;
}

/** Texte concaténé d'un élément (balises internes comprises), espaces réduits. */
export function text(el: XmlElement | undefined): string {
  if (!el) return '';
  const walk = (e: XmlElement): string =>
    e.children.map((c) => (typeof c === 'string' ? c : walk(c))).join('');
  return walk(el).replace(/\s+/g, ' ').trim();
}
