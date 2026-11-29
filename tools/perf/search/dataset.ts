/**
 * Jeu synthétique de 10 ans pour l'index de recherche (lot M0-44) : entrées `search_entries`
 * générées en SQL (`generate_series`), réparties sur 10 ans, en français (70 %) et en anglais,
 * sur 10 produits fictifs (DIN `99000001` à `99000010`), avec plusieurs modules, types, états,
 * niveaux de confidentialité et permissions. Aucune donnée réelle : vocabulaire générique.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';

/** Vocabulaire français (sans PII). */
export const FR_WORDS = [
  'pharmacovigilance',
  'méthylphénidate',
  'réaction',
  'indésirable',
  'grave',
  'déclaration',
  'procédure',
  'signal',
  'évaluation',
  'rapport',
  'périodique',
  'innocuité',
  'étiquetage',
  'monographie',
  'fabricant',
  'lot',
  'rappel',
  'qualité',
  'conformité',
  'inspection',
  'formation',
  'révision',
  'approbation',
  'délai',
  'jours',
  'santé',
  'Canada',
  'Québec',
  'produit',
  'générique',
  'comprimé',
  'libération',
  'prolongée',
  'dose',
  'posologie',
  'analyse',
  'causalité',
  'littérature',
  'veille',
  'réglementaire',
  'homologation',
  'présentation',
  'substance',
  'contrôlée',
  'registre',
  'archive',
  'conservation',
  'hôpital',
] as const;

/** Vocabulaire anglais (sans PII). */
export const EN_WORDS = [
  'pharmacovigilance',
  'methylphenidate',
  'adverse',
  'reaction',
  'serious',
  'report',
  'procedure',
  'signal',
  'assessment',
  'periodic',
  'safety',
  'labelling',
  'monograph',
  'manufacturer',
  'batch',
  'recall',
  'quality',
  'compliance',
  'inspection',
  'training',
  'revision',
  'approval',
  'deadline',
  'days',
  'health',
  'product',
  'generic',
  'tablet',
  'extended',
  'release',
  'dose',
  'analysis',
  'causality',
  'literature',
  'regulatory',
  'submission',
  'substance',
  'controlled',
  'register',
  'archive',
  'retention',
] as const;

/** Options du jeu de données. */
export interface DatasetOptions {
  /** Nombre d'entrées (défaut 200 000, soit environ 20 000 par an sur 10 ans). */
  rows?: number;
  /** Début de la période (défaut 2017-01-01). */
  from?: string;
  /** Nombre de mots du texte de chaque entrée (défaut 60). */
  bodyWords?: number;
}

function sqlArray(words: readonly string[]): string {
  return `ARRAY[${words.map((w) => `'${w.replace(/'/g, "''")}'`).join(',')}]::text[]`;
}

/** Insère le jeu synthétique ; renvoie le nombre d'entrées. */
export async function seedSearchDataset(
  db: Pick<PrismaClient, '$executeRawUnsafe'>,
  options: DatasetOptions = {},
): Promise<number> {
  const rows = options.rows ?? 200_000;
  const from = options.from ?? '2017-01-01T00:00:00Z';
  const words = options.bodyWords ?? 60;
  const fr = sqlArray(FR_WORDS);
  const en = sqlArray(EN_WORDS);
  // Par lots de 20 000 : mémoire bornée et progression régulière.
  const batch = 20_000;
  for (let start = 1; start <= rows; start += batch) {
    const end = Math.min(rows, start + batch - 1);
    await db.$executeRawUnsafe(`
      INSERT INTO search_entries (id, source_module, source_type, source_id, title, body, language,
        product_ids, dins, doc_type, status, confidentiality, required_permission, occurred_at,
        url_path, updated_at)
      SELECT gen_random_uuid(), m.module::"ModuleCode", m.type, s.sid,
             initcap(v.w[1 + (g * 7) % array_length(v.w, 1)]) || ' ' || v.w[1 + (g * 13) % array_length(v.w, 1)]
               || ' ' || to_char(g, 'FM000000'),
             b.body,
             (CASE WHEN g % 10 < 7 THEN 'fr' ELSE 'en' END)::"DocLanguage",
             ARRAY[]::uuid[],
             ARRAY['990000' || to_char(1 + g % 10, 'FM00')],
             m.type,
             (ARRAY['draft','in_review','signed','signed','signed','superseded'])[1 + g % 6],
             (ARRAY['internal','internal','confidential','restricted_pii'])[1 + g % 4]::"Confidentiality",
             m.perm,
             '${from}'::timestamptz + ((g::float8 / ${rows}) * interval '3650 days'),
             '/' || m.module || '/' || s.sid, now()
        FROM generate_series(${start}, ${end}) g
        CROSS JOIN LATERAL (SELECT gen_random_uuid() AS sid WHERE g > 0) s
        CROSS JOIN LATERAL (SELECT CASE WHEN g % 10 < 7 THEN ${fr} ELSE ${en} END AS w) v
        CROSS JOIN LATERAL (
          -- k * 0 : l'agrégat appartient à la sous-requête (et non à la requête externe).
          SELECT string_agg(v.w[1 + floor(random() * array_length(v.w, 1) + k * 0)::int], ' ') AS body
            FROM generate_series(1, ${words}) k WHERE g > 0
        ) b
        CROSS JOIN LATERAL (
          SELECT (ARRAY['m0','m0','m0','m1','m1','m2','m3','m4','m5','m7'])[1 + g % 10] AS module,
                 (ARRAY['sop','report','form','icsr_case','icsr_case','signal','review','recall','literature','change'])[1 + g % 10] AS type,
                 (ARRAY['core.document.read','core.document.read','core.document.read','m1.case.read','m1.case.read','m2.signal.read','m3.review.read','m4.recall.read','m5.literature.read','m7.change.read'])[1 + g % 10] AS perm
        ) m`);
  }
  await db.$executeRawUnsafe('ANALYZE search_entries');
  return rows;
}

/** Percentile (méthode du rang le plus proche). */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1] as number;
}
