/**
 * Démonstration de la rédaction assistée du RSA (IA-01, lot L8) : RSA fictif `hc_asr` de
 * « Velquorastat » (FR et EN), compilé, avec son document de rapport, et sources IA (monographie
 * PDF de 10 pages, trois résumés d'articles retenus par M3, deux avis) lues dans le jeu
 * d'évaluation **synthétique** `docs/validation/ia/donnees-essai-ia.json`.
 *
 * - Le rapport et son instantané de compilation sont **insérés** (état `compiled`) : le planificateur
 *   exige un calendrier signé (réauthentification) et la compilation une version MedDRA activée
 *   par événement, hors de portée d'une démonstration ; les agrégats de l'instantané sont ceux du
 *   jeu (`snapshot`), sans identifiant de cas. Le document du rapport est créé par l'API réelle
 *   (`POST /m2/reports/{id}/document`, gabarit `TPL-M2-ASR-HC`).
 * - Les sources IA sont insérées comme le ferait l'ingestion (pages, passages, empreintes,
 *   extracteur `page-text-v1`) : l'ingestion n'a pas de route HTTP (`docs/validation/ia/ecarts-ia.md`
 *   E4) et exige le flag. Le PDF de la monographie est téléversé par `POST /m0/files` (la
 *   visionneuse le sert après contrôle d'empreinte).
 * - La monographie est rattachée au rapport par `rsiDocumentVersionId` (version d'un document M0
 *   de démonstration) ; aucun écran ne le fait encore (écart E3).
 * - **Le flag `m2.ai.asr_drafting.enabled` n'est pas touché** : il reste à sa valeur prudente.
 *   Pour la démonstration, il s'active localement par demande de changement (voir
 *   `docs/DEMARRAGE_LOCAL.md` et `tools/dev/demo/guide-captures.cjs`), avec `FakeProvider`.
 *
 * @packageDocumentation
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PrismaClient } from '@prisma/client';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** Jeu d'évaluation synthétique (IA-01 §9). */
export const AI_DATASET_PATH = path.resolve(
  HERE,
  '../../../docs/validation/ia/donnees-essai-ia.json',
);

/** Extracteurs (même convention que l'ingestion, `page-text-v1`). */
const EXTRACTOR = {
  monograph: 'pdfjs-dist@6.5.438;page-text-v1',
  abstract: 'pubmed-abstract;page-text-v1',
  notice: 'hc-notice;page-text-v1',
} as const;

/** Numéros des RSA de démonstration (série 9xxx, hors numérotation du planificateur). */
export const AI_DEMO_REPORT_NUMBERS = { fr: 'BIO-ASR-2026-9001', en: 'BIO-ASR-2026-9002' } as const;

interface DatasetPassage {
  key: string;
  page: number;
  sectionPath: string[];
  text: string;
}
interface DatasetProduct {
  key: string;
  name: string;
  period: { start: string; end: string };
  demo?: boolean;
  monograph: {
    title: string;
    revisedOn: string;
    language: string;
    pages: string[][];
    passages: DatasetPassage[];
  };
  articles: {
    key: string;
    title: string;
    journal: string;
    publishedOn: string;
    language: string;
    abstract: string;
  }[];
  notices: {
    key: string;
    ref: string;
    title: string;
    publishedOn: string;
    language: string;
    text: string;
  }[];
  snapshot: Record<string, number>;
}

/** Produit de démonstration du jeu (`demo: true`). */
export function demoProduct(file = AI_DATASET_PATH): DatasetProduct {
  const data = JSON.parse(readFileSync(file, 'utf8')) as { products: DatasetProduct[] };
  const p = data.products.find((x) => x.demo);
  if (!p) throw new Error('jeu IA sans produit de démonstration');
  return p;
}

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

/** Texte d'une page selon `page-text-v1` (lignes jointes par un saut de ligne). */
export const pageText = (lines: readonly string[]) => lines.join('\n');

/** PDF fictif minimal (Helvetica, ASCII, une ligne par `Tj`), comme la démonstration L6. */
export function buildSyntheticPdf(pages: readonly (readonly string[])[]): Uint8Array {
  const esc = (t: string) => t.replace(/[\\()]/g, (c) => `\\${c}`);
  const objects: string[] = [];
  const pageIds: number[] = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  pages.forEach((lines, i) => {
    const pageId = 4 + i * 2;
    pageIds.push(pageId);
    const body = [
      'BT',
      '/F1 11 Tf',
      '72 720 Td',
      ...lines.flatMap((line, n) => [...(n > 0 ? ['0 -18 Td'] : []), `(${esc(line)}) Tj`]),
      'ET',
    ].join('\n');
    objects[pageId] =
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ' +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  });
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

/** Passage prêt à insérer (décalages UTF-16 dans le texte de sa page). */
export interface PassageRow {
  ordinal: number;
  sectionPath: string[];
  pageStart: number;
  pageEnd: number;
  charStart: number;
  charEnd: number;
  text: string;
  sha256: string;
}

/** Localise chaque passage dans sa page ; un passage introuvable est une erreur du jeu. */
export function locatePassages(
  pages: readonly string[],
  passages: readonly { page: number; sectionPath: string[]; text: string }[],
): PassageRow[] {
  return passages.map((p, ordinal) => {
    const page = pages[p.page - 1] ?? '';
    const charStart = page.indexOf(p.text);
    if (charStart < 0) throw new Error(`passage absent de la page ${p.page}`);
    return {
      ordinal,
      sectionPath: p.sectionPath,
      pageStart: p.page,
      pageEnd: p.page,
      charStart,
      charEnd: charStart + p.text.length,
      text: p.text,
      sha256: sha256(p.text),
    };
  });
}

/** Passages d'un texte structuré (« RUBRIQUE: texte » par ligne ; la 1re ligne d'un avis est son titre). */
export function textPassages(
  text: string,
  root: string,
  skipFirst = false,
): { page: number; sectionPath: string[]; text: string }[] {
  const lines = text.split('\n');
  return lines.flatMap((line, i) => {
    if (skipFirst && i === 0) return [];
    const m = /^([A-Z][A-Z ]+):\s+(.+)$/.exec(line);
    const head = m?.[1];
    const body = m?.[2];
    if (head === undefined || body === undefined)
      return [{ page: 1, sectionPath: [root], text: line }];
    const label = head.charAt(0) + head.slice(1).toLowerCase();
    return [{ page: 1, sectionPath: [root, label], text: body }];
  });
}

/** Instantané de compilation fictif (agrégats du jeu, aucun identifiant de cas). */
export function demoSnapshot(reportId: string, createdById: string, product: DatasetProduct) {
  const k = product.snapshot;
  const content = {
    m1Query: {
      substanceId: null,
      receivedFrom: product.period.start,
      receivedTo: product.period.end,
      asOf: `${product.period.end}T23:59:59-04:00`,
    },
    m1CaseIds: [] as string[],
    intervalCaseCount: k.interval_case_count ?? 0,
    cumulativeCaseCount: k.cumulative_case_count ?? 0,
    tabulations: {
      rows: [],
      totals: {
        interval: {
          cases: k.interval_case_count ?? 0,
          serious: k.serious_interval ?? 0,
          fatal: 0,
          canadian: k.canadian_spontaneous ?? 0,
        },
        cumulative: { cases: k.cumulative_case_count ?? 0, serious: 0, fatal: 0, canadian: 0 },
      },
      lineListing: [],
      exposure: {
        datasets: [],
        unavailableJustification: 'SYNTHÉTIQUE — données de ventes fictives non disponibles.',
      },
    },
    specialSituations: {},
    exposureDatasetIds: [] as string[],
    literatureSummary: {
      available: true,
      casesIdentified: k.literature_canadian ?? 0,
      findings: product.articles.map((a) => ({ citation: `${a.journal}. ${a.publishedOn}` })),
      secondaryStudies: 0,
    },
    signalsSummary: [],
    foreignActionsSummary: { foreignActions: [], significantChangeNotices: [] },
    meddraVersion: '29.1',
  };
  return {
    id: randomUUID(),
    reportId,
    createdById,
    ...content,
    sha256: sha256(JSON.stringify(content)),
  };
}

/** Ports de l'étape (API de démonstration et base). */
export interface AiDemoApi {
  users: ReadonlyMap<string, string>;
  ok(role: string, method: string, p: string, body?: unknown): Promise<Record<string, unknown>>;
  upload(role: string, fileName: string, mime: string, bytes: Uint8Array): Promise<string>;
}

type Db = PrismaClient;

async function insertSource(
  db: Db,
  doc: {
    type: 'monograph' | 'pubmed_abstract' | 'hc_public_notice';
    title: string;
    language: string;
    licence: string;
    sha256: string;
    extractor: string;
    createdBy: string;
    documentVersionId?: string;
    m3ArticleId?: string;
    m5NoticeRef?: string;
    fileId?: string;
    revisedOn?: string;
    publishedOn?: string;
    bibJournal?: string;
  },
  pages: readonly string[],
  passages: readonly PassageRow[],
): Promise<string> {
  const found = await db.aiSourceDocument.findUnique({
    where: { type_sha256: { type: doc.type, sha256: doc.sha256 } },
    select: { id: true },
  });
  if (found) return found.id;
  const created = await db.aiSourceDocument.create({
    data: {
      ...doc,
      pageCount: pages.length,
      retrievedAt: new Date(),
      pages: {
        create: pages.map((text, i) => ({ pageNumber: i + 1, text, sha256: sha256(text) })),
      },
      passages: { create: passages.map((p) => ({ ...p })) },
    },
    select: { id: true },
  });
  return created.id;
}

/** Document M0 de la monographie, PDF téléversé et source IA ; renvoie la version (RSI). */
async function createMonograph(
  api: AiDemoApi,
  db: Db,
  product: DatasetProduct,
  pdf: Uint8Array,
  author: string,
): Promise<string> {
  const rsi = await api.ok('pv_specialist', 'POST', '/m0/documents', {
    type: 'publication',
    title: `SYNTHÉTIQUE — ${product.monograph.title}`,
    module: 'm2',
    language: 'en',
    classificationCode: 'PV-03-02',
    source: {
      kind: 'generated',
      tiptapJson: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Synthetic product monograph (demonstration only).' }],
          },
        ],
      },
    },
  });
  const version = await db.documentVersion.findFirst({
    where: { documentId: String(rsi.id) },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
  if (!version) throw new Error('version de la monographie introuvable');
  const fileId = await api.upload(
    'pv_specialist',
    'velquorastat-monograph-synthetic.pdf',
    'application/pdf',
    pdf,
  );
  const monoPages = product.monograph.pages.map(pageText);
  await insertSource(
    db,
    {
      type: 'monograph',
      title: product.monograph.title,
      language: product.monograph.language,
      licence: 'synthetic',
      sha256: sha256(pdf),
      extractor: EXTRACTOR.monograph,
      createdBy: author,
      documentVersionId: version.id,
      fileId,
      revisedOn: product.monograph.revisedOn,
    },
    monoPages,
    locatePassages(monoPages, product.monograph.passages),
  );
  return version.id;
}

/**
 * Crée la démonstration IA (idempotent : rien si la substance fictive a déjà un RSA `hc_asr`).
 * Renvoie le nombre d'objets créés (rapports + sources).
 */
export async function seedAiDemo(api: AiDemoApi, db: Db, file = AI_DATASET_PATH): Promise<number> {
  const product = demoProduct(file);
  const author = api.users.get('pv_specialist');
  if (!author) throw new Error('compte pv_specialist absent');
  const innEn = product.name.toLowerCase();
  const substance = await db.substance.upsert({
    where: { innFr: innEn },
    update: {},
    create: { innFr: innEn, innEn, rsdSchedule: 'none', symbol: 'none', atcCode: null },
  });
  const existing = await db.m2PeriodicReport.count({
    where: { substanceId: substance.id, format: 'hc_asr', deletedAt: null },
  });
  if (existing > 0) return 0;

  // 1. Monographie : document M0 de démonstration (sa version = information de référence).
  const pdf = buildSyntheticPdf(product.monograph.pages);
  const existingMono = await db.aiSourceDocument.findUnique({
    where: { type_sha256: { type: 'monograph', sha256: sha256(pdf) } },
    select: { documentVersionId: true },
  });
  const rsiVersionId =
    existingMono?.documentVersionId ?? (await createMonograph(api, db, product, pdf, author));
  let n = 1;

  // 2. Articles retenus par M3 (issue « pertinent pour le RSA » confirmée dans la période).
  for (const a of product.articles) {
    const fingerprint = sha256(`synthetic:${a.key}`);
    if (await db.m3Article.findFirst({ where: { fingerprint }, select: { id: true } })) continue;
    const articleId = randomUUID();
    await db.m3Article.create({
      data: {
        id: articleId,
        fingerprint,
        title: a.title,
        abstract: a.abstract,
        authors: [{ last: 'SYNTH Consortium' }],
        journal: a.journal,
        journalAbbrev: a.journal,
        pubYear: Number(a.publishedOn.slice(0, 4)),
        pubDate: a.publishedOn,
        language: a.language,
        publicationTypes: ['Journal Article'],
        firstRetrievedAt: new Date(),
      },
    });
    await db.m3ArticleOutcome.create({
      data: {
        id: randomUUID(),
        articleId,
        substanceId: substance.id,
        presentationIds: [],
        type: 'asr_relevant',
        day0: new Date(`${a.publishedOn}T00:00:00Z`),
        summary: 'SYNTHÉTIQUE — article retenu pour le RSA (démonstration).',
        proposedById: author,
        confirmedById: api.users.get('pv_head') ?? author,
        confirmedAt: new Date(`${a.publishedOn}T12:00:00Z`),
      },
    });
    const page = a.abstract;
    await insertSource(
      db,
      {
        type: 'pubmed_abstract',
        title: a.title,
        language: a.language,
        licence: 'synthetic',
        sha256: sha256(page),
        extractor: EXTRACTOR.abstract,
        createdBy: author,
        m3ArticleId: articleId,
        publishedOn: a.publishedOn,
        bibJournal: a.journal,
      },
      [page],
      locatePassages([page], textPassages(page, 'Abstract')),
    );
    n++;
  }

  // 3. Avis (référence M5 fictive).
  for (const notice of product.notices) {
    await insertSource(
      db,
      {
        type: 'hc_public_notice',
        title: notice.title,
        language: notice.language,
        licence: 'synthetic',
        sha256: sha256(notice.text),
        extractor: EXTRACTOR.notice,
        createdBy: author,
        m5NoticeRef: notice.ref,
        publishedOn: notice.publishedOn,
      },
      [notice.text],
      locatePassages([notice.text], textPassages(notice.text, 'Notice', true)),
    );
    n++;
  }

  // 4. RSA `hc_asr` (FR et EN), gelés à la DLP, puis compilés et dotés de leur document.
  for (const language of ['fr', 'en'] as const) {
    const id = randomUUID();
    await db.m2PeriodicReport.create({
      data: {
        id,
        number: AI_DEMO_REPORT_NUMBERS[language],
        type: 'asr',
        substanceId: substance.id,
        presentationIds: [],
        format: 'hc_asr',
        periodStart: new Date(`${product.period.start}T00:00:00Z`),
        periodEnd: new Date(`${product.period.end}T00:00:00Z`),
        dataLockedAt: new Date(`${product.period.end}T23:59:59-04:00`),
        status: 'compiled',
        rsiDocumentVersionId: rsiVersionId,
        language,
      },
    });
    await db.m2CompilationSnapshot.create({ data: demoSnapshot(id, author, product) });
    await api.ok('pv_specialist', 'POST', `/m2/reports/${id}/document`, {
      templateCode: 'TPL-M2-ASR-HC',
      language,
    });
    n++;
  }
  return n;
}
