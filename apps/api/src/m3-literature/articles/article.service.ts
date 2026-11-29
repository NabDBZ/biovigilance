/**
 * Articles (lot M3-08) : recherche sur le titre et le résumé seulement (`m3.fulltext.indexing =
 * false`, droits d'auteur), fiche avec tris, issues et copies (contact de l'auteur correspondant
 * **masqué**), saisie manuelle d'un article reçu hors exécution (tiers sous contrat : date de
 * réception obligatoire, base du jour 0 ; coordonnées de l'auteur chiffrées, PII).
 *
 * @packageDocumentation
 */
import type { IsoDate, RequestContext, UUID } from '@biovigil/contracts';
import {
  m3ArticleListQuerySchema,
  m3ManualArticleBodySchema,
  normalizeDoi,
  normalizeTitle,
  torontoDateOf,
} from '@biovigil/contracts/m3';
import { scheduleM3 } from '../common/deadlines.js';
import {
  audit,
  json,
  m3Fail,
  m3Ref,
  newId,
  nowIso,
  parseM3Input,
  write,
  type M3Platform,
} from '../common/platform.js';
import { fingerprintOf, type DedupeService } from '../dedupe/dedupe.service.js';
import type { ArticleRow, CopyRow, OutcomeRow, ScreeningRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';

/** Fiche article. */
export interface ArticleDetail {
  article: ArticleRow;
  screenings: ScreeningRow[];
  outcomes: OutcomeRow[];
  copies: CopyRow[];
  /** Substances auxquelles l'article est rattaché (exécutions ou termes). */
  substanceIds: UUID[];
  runIds: UUID[];
}

const ref = (id: UUID) => m3Ref('m3_article', id);

/** Service des articles. */
export class ArticleService {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
    private readonly dedupe: DedupeService,
  ) {}

  async require(id: UUID): Promise<ArticleRow> {
    const a = await this.store.get('articles', id);
    if (!a) m3Fail('NOT_FOUND', 'article_not_found', { id });
    return a;
  }

  /** Substances d'un article : stratégies des exécutions qui l'ont récupéré, sinon termes. */
  async substancesOf(article: ArticleRow): Promise<UUID[]> {
    const out = new Set<UUID>();
    for (const h of await this.store.list('hits', { articleId: article.id })) {
      const run = await this.store.get('runs', h.runId);
      const s = run ? await this.store.get('strategies', run.strategyId) : undefined;
      if (s) out.add(s.substanceId);
    }
    if (out.size === 0) {
      const title = ` ${normalizeTitle(`${article.title} ${article.abstract ?? ''}`)} `;
      for (const s of await this.store.list('strategies', { status: 'active' })) {
        const terms = await this.store.list('terms', { strategyId: s.id });
        if (
          terms.some(
            (t) =>
              !t.deletedAt &&
              (t.category === 'inn' || t.category === 'brand_name' || t.category === 'synonym') &&
              title.includes(` ${normalizeTitle(t.value)} `),
          )
        ) {
          out.add(s.substanceId);
        }
      }
    }
    return [...out];
  }

  /** `GET /articles` (recherche titre + résumé ; jamais le texte intégral). */
  async list(ctx: RequestContext, query: unknown): Promise<ArticleRow[]> {
    const q = parseM3Input(m3ArticleListQuerySchema, query);
    await this.p.authz.assert(ctx, 'm3.article.read');
    const needle = q.q ? normalizeTitle(q.q) : undefined;
    const out: ArticleRow[] = [];
    for (const a of await this.store.list('articles')) {
      if (needle && !normalizeTitle(`${a.title} ${a.abstract ?? ''}`).includes(needle)) continue;
      const day = torontoDateOf(a.firstRetrievedAt);
      if ((q.from && day < q.from) || (q.to && day > q.to)) continue;
      if (q.substanceId && !(await this.substancesOf(a)).includes(q.substanceId as UUID)) continue;
      if (q.decision) {
        const s = await this.store.list('screenings', { articleId: a.id, level: 'L1' });
        if (!s.some((x) => x.supersededById === null && x.l1Decision === q.decision)) continue;
      }
      out.push(a);
    }
    return out.sort((a, b) => b.firstRetrievedAt.localeCompare(a.firstRetrievedAt));
  }

  /** `GET /articles/:id`. */
  async detail(ctx: RequestContext, id: UUID): Promise<ArticleDetail> {
    await this.p.authz.assert(ctx, 'm3.article.read');
    const article = await this.require(id);
    const [screenings, outcomes, copies, hits] = await Promise.all([
      this.store.list('screenings', { articleId: id }),
      this.store.list('outcomes', { articleId: id }),
      this.store.list('copies', { articleId: id }),
      this.store.list('hits', { articleId: id }),
    ]);
    return {
      article,
      screenings: screenings.sort((a, b) => a.decidedAt.localeCompare(b.decidedAt)),
      outcomes: outcomes.filter((o) => !o.deletedAt),
      copies,
      substanceIds: await this.substancesOf(article),
      runIds: [...new Set(hits.map((h) => h.runId))],
    };
  }

  /** `POST /articles/manual` (revue locale, tiers sous contrat, article transmis). */
  async createManual(ctx: RequestContext, body: unknown): Promise<ArticleRow> {
    const input = parseM3Input(m3ManualArticleBodySchema, body);
    return write(this.p, ctx, 'm3.article.create', undefined, async (tctx) => {
      const title = input.title ?? input.citation;
      const probe = {
        ...(input.pmid ? { pmid: input.pmid } : {}),
        ...(input.doi ? { doi: input.doi } : {}),
        ...(input.embasePui ? { embasePui: input.embasePui } : {}),
        title,
        authors: [] as ArticleRow['authors'],
      };
      const m = await this.dedupe.match(probe);
      if (m.article) return m.article;
      const now = nowIso(this.p);
      const id = newId(this.p.clock);
      const contact = input.correspondingAuthorContact
        ? Buffer.from(await this.p.pii.encrypt(ref(id), input.correspondingAuthorContact)).toString(
            'base64',
          )
        : null;
      const a: ArticleRow = {
        id,
        pmid: input.pmid ?? null,
        doi: probe.doi ? normalizeDoi(probe.doi) : null,
        embasePui: input.embasePui ?? null,
        fingerprint: fingerprintOf({ title, authors: [], pubYear: undefined }),
        title,
        abstract: null,
        authors: [],
        correspondingAuthorContact: contact,
        journal: null,
        pubYear: null,
        pubDate: null,
        language: null,
        publicationTypes: [],
        isConferenceAbstract: input.isConferenceAbstract,
        retracted: false,
        firstRetrievedAt: now,
        receivedByContractorAt:
          (input.receivedByContractorAt as ArticleRow['receivedByContractorAt']) ?? null,
        contractorPartnerId: (input.contractorPartnerId as UUID | undefined) ?? null,
        metadataVersion: 1,
        createdAt: now,
        updatedAt: now,
      };
      await this.store.insert(tctx, 'articles', a);
      await audit(this.p, tctx, {
        action: 'create',
        entity: ref(id),
        after: json({ ...a, correspondingAuthorContact: contact ? '[chiffré]' : null }),
        metadata: { source: input.source },
      });
      const day0At = a.receivedByContractorAt ?? now;
      await scheduleM3(
        this.p,
        tctx,
        'M3_LIT_L1_SCREEN',
        ref(id),
        torontoDateOf(day0At) as IsoDate,
        {
          day0At,
          ownerRole: 'pv_specialist',
        },
      );
      return a;
    });
  }
}
