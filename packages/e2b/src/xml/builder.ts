/** Arbre XML minimal, sérialisation déterministe (indentation fixe, attributs dans l'ordre donné). */

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
}
export type XmlNode = XmlElement | string;
export type XmlChild = XmlNode | XmlChild[] | undefined | null | false;

export function el(
  name: string,
  attrs: Record<string, string | number | boolean | undefined> = {},
  ...children: XmlChild[]
): XmlElement {
  const a: Record<string, string> = {};
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) a[k] = String(v);
  return { name, attrs: a, children: flatten(children) };
}

function flatten(children: XmlChild[]): XmlNode[] {
  const out: XmlNode[] = [];
  for (const c of children) {
    if (c === undefined || c === null || c === false) continue;
    if (Array.isArray(c)) out.push(...flatten(c));
    else out.push(c);
  }
  return out;
}

export function escapeXml(s: string, attr = false): string {
  let r = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (attr) r = r.replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;');
  return r;
}

export function toXml(root: XmlElement, declaration = true): string {
  const lines: string[] = [];
  if (declaration) lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  write(root, 0, lines);
  return `${lines.join('\n')}\n`;
}

function write(e: XmlElement, depth: number, lines: string[]): void {
  const pad = '  '.repeat(depth);
  const attrs = Object.entries(e.attrs)
    .map(([k, v]) => ` ${k}="${escapeXml(v, true)}"`)
    .join('');
  if (e.children.length === 0) {
    lines.push(`${pad}<${e.name}${attrs}/>`);
    return;
  }
  if (e.children.every((c) => typeof c === 'string')) {
    lines.push(`${pad}<${e.name}${attrs}>${escapeXml(e.children.join(''))}</${e.name}>`);
    return;
  }
  lines.push(`${pad}<${e.name}${attrs}>`);
  for (const c of e.children) {
    if (typeof c === 'string') lines.push(`${pad}  ${escapeXml(c)}`);
    else write(c, depth + 1, lines);
  }
  lines.push(`${pad}</${e.name}>`);
}
