/**
 * Analyseur RAMQ (S15, lot M5-23) : liens des infolettres
 * (`…/SiteCollectionDocuments/professionnels/infolettres/AAAA/infoNNN-AA.pdf`), numéros
 * croissants ; liens de la Liste des médicaments (mises à jour). Les formats des fichiers de la
 * RAMQ sont **à confirmer** (QO-5) : la source est en mode manuel par défaut (`configs/s15.json`).
 *
 * @packageDocumentation
 */

/** Élément extrait d'une page de la RAMQ ou de l'INESSS. */
export interface ParsedEntry {
  url: string;
  title: string;
  publishedAt: string | null;
  docKind?: string;
}

/** Infolettres et mises à jour de la Liste, du plus récent au plus ancien. */
export function parseRamq(html: string, baseUrl: string): ParsedEntry[] {
  const out: ParsedEntry[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1] as string;
    const label = (m[2] ?? '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const info = /infolettres\/(\d{4})\/info(\d{3})-(\d{2})\.pdf$/i.exec(href);
    const list = /liste-med[^"]*\.(pdf|aspx)$/i.test(href);
    if (!info && !list) continue;
    const url = new URL(href, baseUrl).toString();
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({
      url,
      title: info
        ? `Infolettre ${info[2]} (${info[1]}) — ${label}`
        : `Liste des médicaments — ${label}`,
      publishedAt: info ? `${info[1]}-01-01` : null,
      docKind: info ? 'notice' : 'list_update',
    });
  }
  return out.sort((a, b) => {
    const n = (u: string) => Number(/info(\d{3})-/.exec(u)?.[1] ?? 0);
    return n(b.url) - n(a.url);
  });
}
