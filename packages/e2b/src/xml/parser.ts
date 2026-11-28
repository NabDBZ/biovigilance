/**
 * Analyse XML vers l'arbre minimal de `builder.ts` (noms locaux, préfixes d'espace de noms
 * retirés des éléments ; attributs conservés tels quels, ex. `xsi:type`).
 * Les DTD externes ne sont jamais chargées (pas de XXE) ; les messages d'erreur ne reprennent
 * pas le contenu du document (aucune PII dans les erreurs).
 */
import { DOMParser, type Element as DomElement, type Node as DomNode } from '@xmldom/xmldom';
import type { XmlElement, XmlNode } from './builder.js';

export class XmlParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XmlParseError';
  }
}

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const CDATA_NODE = 4;

function convert(e: DomElement): XmlElement {
  const attrs: Record<string, string> = {};
  for (let i = 0; i < e.attributes.length; i++) {
    const a = e.attributes.item(i);
    if (a && !a.name.startsWith('xmlns')) attrs[a.name] = a.value;
  }
  const children: XmlNode[] = [];
  let text = '';
  for (let n: DomNode | null = e.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === ELEMENT_NODE) children.push(convert(n as DomElement));
    else if (n.nodeType === TEXT_NODE || n.nodeType === CDATA_NODE) text += n.nodeValue ?? '';
  }
  const hasElements = children.length > 0;
  if (!hasElements && text.length > 0) children.push(text);
  return { name: e.localName ?? e.nodeName, attrs, children };
}

export function parseXml(xml: string): XmlElement {
  if (/<!ENTITY/i.test(xml)) throw new XmlParseError('entités XML non autorisées');
  const errors: string[] = [];
  let root: DomElement | null = null;
  try {
    const doc = new DOMParser({
      onError: (level: string) => {
        if (level !== 'warning') errors.push(level);
      },
    }).parseFromString(xml, 'text/xml');
    root = doc.documentElement;
  } catch {
    errors.push('fatalError');
  }
  if (errors.length || !root) throw new XmlParseError('document XML mal formé');
  return convert(root);
}

// --- Navigation ---------------------------------------------------------------------------------

export function kids(e: XmlElement | undefined, name?: string): XmlElement[] {
  if (!e) return [];
  return e.children.filter(
    (c): c is XmlElement => typeof c !== 'string' && (name === undefined || c.name === name),
  );
}

export function kid(e: XmlElement | undefined, name: string): XmlElement | undefined {
  return kids(e, name)[0];
}

/** Chemin d'éléments enfants (premier de chaque nom). */
export function path(e: XmlElement | undefined, ...names: string[]): XmlElement | undefined {
  let cur = e;
  for (const n of names) cur = kid(cur, n);
  return cur;
}

export function text(e: XmlElement | undefined): string | undefined {
  if (!e) return undefined;
  const t = e.children.filter((c): c is string => typeof c === 'string').join('');
  return e.children.length === 0 ? undefined : t;
}

export function attr(e: XmlElement | undefined, name: string): string | undefined {
  return e?.attrs[name];
}
