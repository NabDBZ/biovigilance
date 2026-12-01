/**
 * Analyseur INESSS (S16, lot M5-24) : avis au ministre publiés en PDF
 * (`…/Inscription_medicaments/Avis_au_ministre/<Mois_Année>/….pdf`) et avis aux fabricants. Le
 * titre du lien sert de texte de recherche : l'API classe `high` un avis qui cite une de nos
 * molécules (liste de veille, rôle `our_molecule`).
 *
 * @packageDocumentation
 */
import type { ParsedEntry } from './ramq.js';

/** Avis au ministre et avis aux fabricants. */
export function parseInesss(html: string, baseUrl: string): ParsedEntry[] {
  const out: ParsedEntry[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a[^>]+href="([^"]+\.pdf)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1] as string;
    const avis = /Avis_au_ministre\/([A-Za-zéû]+)_(\d{4})\//i.exec(href);
    const fabricants = /Avis_fabricants\/(\d{4})(\d{2})(\d{2})_/i.exec(href);
    if (!avis && !fabricants) continue;
    const url = new URL(href, baseUrl).toString();
    if (seen.has(url)) continue;
    seen.add(url);
    const label = (m[2] ?? '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    out.push({
      url,
      title: avis
        ? `Avis au ministre (${avis[1]} ${avis[2]}) — ${label}`
        : `Avis aux fabricants — ${label}`,
      publishedAt: fabricants ? `${fabricants[1]}-${fabricants[2]}-${fabricants[3]}` : null,
      docKind: avis ? 'list_update' : 'notice',
    });
  }
  return out;
}
