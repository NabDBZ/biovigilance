/**
 * Plan du premier lot d'import (lot M0-54 ; spec M0 §10.5) : la documentation antérieure de Biomed
 * (`annexes/CONTEXTE_BIOMED.md`) devient un lot d'import `AR-LEGACY`, confidentialité
 * `confidential`, rattaché aux 10 produits. Cet outil **prépare** le lot (plan, hachages,
 * rattachement, procès-verbal de transfert) ; le téléversement passe par l'API d'import de M0
 * (antivirus, doublons, OCR, revue humaine). Aucune donnée réelle dans le dépôt : les fichiers
 * sont lus d'un dossier fourni à l'exécution.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

/** Nœud de classement et confidentialité du premier lot. */
export const LEGACY_CLASSIFICATION = 'AR-LEGACY';
export const LEGACY_CONFIDENTIALITY = 'confidential';

/** Les 10 produits du projet RSD (`CONTEXTE_BIOMED.md`). */
export const BIOMED_PRODUCTS = [
  'Bio-Sémaglutide',
  'Bio-Méthylphénidate ER',
  'Bio-Lisdexamfétamine',
  'Bio-Amphétamine XR',
  'Bio-Buprénorphine/naloxone',
  'Bio-Méthadone',
  'Bio-Tapentadol',
  'Bio-Oxycodone',
  'Bio-Testostérone cypionate inj.',
  'Bio-Hydromorphone inj.',
] as const;

/** Sources attendues, relatives à la racine fournie (révision, feuille de route, paliers, modèle, trousse, vérification). */
export const EXPECTED_SOURCES = [
  { id: 'revision', path: 'revision.md', role: 'Faits réglementaires vérifiés' },
  { id: 'feuille_de_route', path: 'agent2_etapes.md', role: 'Feuille de route' },
  { id: 'paliers', path: 'timeline.json', role: 'Échéancier (paliers)' },
  { id: 'modele_financier', path: 'roi2/model_d.json', role: 'Modèle financier' },
  {
    id: 'trousse',
    path: 'trousse_src/Trousse-Nabil-Biomed',
    role: 'Trousse produits',
    directory: true,
  },
  { id: 'verification', path: 'review2/R1_exactitude.md', role: 'Vérification des sources' },
] as const;

/** Élément du plan. */
export interface PlanItem {
  relativePath: string;
  sourceId: string;
  sizeBytes: number;
  sha256: string;
  mime: string;
  classification: typeof LEGACY_CLASSIFICATION;
  confidentiality: typeof LEGACY_CONFIDENTIALITY;
  /** Produits rattachés (nom cité dans le chemin ou dans le texte). Vide : revue manuelle. */
  products: string[];
  /** Un fichier sans rattachement certain est rattaché aux 10 produits par défaut (lot « transversal »). */
  scope: 'product' | 'all_products';
}

/** Plan du lot. */
export interface BatchPlan {
  sourceDescription: string;
  items: PlanItem[];
  missingSources: string[];
}

const MIME: Record<string, string> = {
  '.md': 'text/markdown',
  '.txt': 'text/plain',
  '.json': 'application/json',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.tiff': 'image/tiff',
  '.eml': 'message/rfc822',
};

function strip(s: string): string {
  return s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Produits cités dans un texte (insensible à la casse et aux accents). */
export function detectProducts(text: string): string[] {
  const hay = strip(text);
  return BIOMED_PRODUCTS.filter((p) => hay.includes(strip(p)));
}

function walk(dir: string, base = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full, base) : [path.relative(base, full)];
  });
}

/** Construit le plan à partir du dossier racine des sources. */
export function buildBatchPlan(root: string): BatchPlan {
  const items: PlanItem[] = [];
  const missing: string[] = [];
  for (const s of EXPECTED_SOURCES) {
    const abs = path.join(root, s.path);
    let st;
    try {
      st = statSync(abs);
    } catch {
      missing.push(s.path);
      continue;
    }
    const files = st.isDirectory() ? walk(abs, root) : [s.path];
    for (const rel of files.sort()) {
      const bytes = readFileSync(path.join(root, rel));
      const ext = path.extname(rel).toLowerCase();
      const text = ['.md', '.txt', '.json'].includes(ext) ? bytes.toString('utf8') : '';
      const products = detectProducts(`${rel}\n${text}`);
      items.push({
        relativePath: rel.split(path.sep).join('/'),
        sourceId: s.id,
        sizeBytes: bytes.byteLength,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        mime: MIME[ext] ?? 'application/octet-stream',
        classification: LEGACY_CLASSIFICATION,
        confidentiality: LEGACY_CONFIDENTIALITY,
        products,
        scope: products.length > 0 ? 'product' : 'all_products',
      });
    }
  }
  return {
    sourceDescription:
      'Documentation antérieure de Biomed : révision, feuille de route, échéancier, trousse produits, vérification des sources',
    items,
    missingSources: missing,
  };
}
