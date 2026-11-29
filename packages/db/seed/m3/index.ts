/**
 * Amorçage des sources bibliographiques de M3 (lot M3-01) : PubMed (API, désactivée par défaut
 * côté connecteur), Embase (import manuel, QO-55) et liste **provisoire** de revues locales et de
 * congrès (`M3_veille_bibliographique.md` §11, liste à confirmer par Biomed ; indexation à
 * vérifier). Identifiants déterministes, insertion idempotente (`ON CONFLICT DO NOTHING`).
 * Aucune donnée personnelle.
 */

/** Ligne de source à amorcer. */
export interface M3SeedSource {
  id: string;
  code: 'pubmed' | 'embase' | 'local_journal' | 'conference' | 'licensor_feed' | 'other';
  name: string;
  accessMode: 'api' | 'manual_import' | 'manual_review';
  importFormats: string[];
  reviewEveryDays: number | null;
  indexedInPubmed: boolean | null;
}

const id = (n: number) => `019ad300-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

/** Sources amorcées (identifiants stables `019ad300-…`). */
export const M3_SEED_SOURCES: readonly M3SeedSource[] = [
  {
    id: id(1),
    code: 'pubmed',
    name: 'PubMed',
    accessMode: 'api',
    importFormats: ['pubmed_xml'],
    reviewEveryDays: null,
    indexedInPubmed: null,
  },
  {
    id: id(2),
    code: 'embase',
    name: 'Embase',
    accessMode: 'manual_import',
    importFormats: ['ris', 'csv', 'embase_xml'],
    reviewEveryDays: null,
    indexedInPubmed: null,
  },
  ...(
    [
      'Québec Pharmacie',
      "L'actualité pharmaceutique",
      'Canadian Pharmacists Journal',
      'Canadian Journal of Hospital Pharmacy',
      'Le Médecin du Québec',
    ] as const
  ).map((name, i) => ({
    id: id(0x10 + i),
    code: 'local_journal' as const,
    name,
    accessMode: 'manual_review' as const,
    importFormats: [],
    reviewEveryDays: 30,
    indexedInPubmed: null,
  })),
  ...(['Congrès de la SCPH (résumés)', "Congrès de l'AQPP (résumés)"] as const).map((name, i) => ({
    id: id(0x20 + i),
    code: 'conference' as const,
    name,
    accessMode: 'manual_review' as const,
    importFormats: [],
    reviewEveryDays: 30,
    indexedInPubmed: null,
  })),
];

/** Client minimal (pg ou Prisma `$executeRawUnsafe`). */
export interface M3SeedSql {
  query(sql: string, params: unknown[]): Promise<unknown>;
}

/** Insère les sources absentes ; renvoie le nombre de sources du jeu. */
export async function seedM3Sources(sql: M3SeedSql, now = new Date()): Promise<number> {
  for (const s of M3_SEED_SOURCES) {
    await sql.query(
      `INSERT INTO m3_lit_source (id, code, name, access_mode, import_formats, review_every_days,
         indexed_in_pubmed, active, updated_at)
       VALUES ($1, $2::"M3SourceCode", $3, $4::"M3AccessMode", $5, $6, $7, true, $8)
       ON CONFLICT (id) DO NOTHING`,
      [
        s.id,
        s.code,
        s.name,
        s.accessMode,
        s.importFormats,
        s.reviewEveryDays,
        s.indexedInPubmed,
        now,
      ],
    );
  }
  return M3_SEED_SOURCES.length;
}
