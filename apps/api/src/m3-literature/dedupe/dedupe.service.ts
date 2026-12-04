/**
 * Dédoublonnage (lot M3-07 ; spec §3.3, REQ-M3-006) — règle codée `dedupe` :
 * 1. identité exacte : PMID, DOI normalisé (minuscules, préfixe `https://doi.org/` retiré), PUI ;
 * 2. empreinte `sha256(normalize(title) | premier auteur | année)` ;
 * 3. similarité de titre (trigrammes, même calcul que `pg_trgm`) ≥ 0,92 avec le même premier
 *    auteur : fusion **proposée** (jamais automatique), confirmée par un humain ;
 * 4. contrôle croisé avec M1 (`GET /api/v1/m1/cases/search`, DC-M3-02) ;
 * 5. notice déjà vue : `duplicate_prior` ; notice modifiée (résumé ajouté, rétractation,
 *    erratum) : `updated_prior`, nouvelle version des métadonnées et retour en file L1 ;
 *    doublon dans la même exécution : `duplicate_in_run`.
 *
 * Chaque nouvel article ouvre l'échéance `M3_LIT_L1_SCREEN` (jour 0 = première récupération).
 *
 * @packageDocumentation
 */
import type {
  IsoInstant,
  JsonValue,
  RequestContext,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  M3_TITLE_SIMILARITY_THRESHOLD,
  fingerprintSource,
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
  sha256Hex,
  write,
  type M3Platform,
} from '../common/platform.js';
import type { ParsedRecord } from '../connectors/record.js';
import type { IngestResult, M3RecordIngestor } from '../runs/ingest.js';
import type { ArticleRow, HitRow, RunRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';

/** Trigrammes d'une chaîne (algorithme de `pg_trgm`). */
export function trigrams(s: string): Set<string> {
  const out = new Set<string>();
  for (const word of normalizeTitle(s).split(' ').filter(Boolean)) {
    const w = `  ${word} `;
    for (let i = 0; i + 3 <= w.length; i++) out.add(w.slice(i, i + 3));
  }
  return out;
}

/** Similarité de trigrammes (|A ∩ B| / |A ∪ B|). */
export function similarity(a: string, b: string): number {
  const x = trigrams(a);
  const y = trigrams(b);
  if (x.size === 0 && y.size === 0) return 0;
  let inter = 0;
  for (const t of x) if (y.has(t)) inter += 1;
  return inter / (x.size + y.size - inter);
}

/** Empreinte SHA-256 d'une notice. */
export function fingerprintOf(r: Pick<ParsedRecord, 'title' | 'authors' | 'pubYear'>): string {
  return sha256Hex(fingerprintSource(r.title, r.authors[0]?.last ?? '', r.pubYear ?? 0));
}

/** Correspondance trouvée pour une notice. */
export interface DedupeMatch {
  article?: ArticleRow;
  matchedBy?: 'pmid' | 'doi' | 'pui' | 'fingerprint';
  proposal?: { articleId: UUID; similarity: number };
}

const articleRef = (id: UUID) => m3Ref('m3_article', id);

/** Service de dédoublonnage (ingestion des notices). */
export class DedupeService implements M3RecordIngestor {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
  ) {}

  /** Recherche l'article canonique d'une notice (étapes 1 à 3). */
  async match(
    r: Pick<ParsedRecord, 'pmid' | 'doi' | 'embasePui' | 'title' | 'authors' | 'pubYear'>,
  ): Promise<DedupeMatch> {
    if (r.pmid) {
      const [a] = await this.store.list('articles', { pmid: r.pmid });
      if (a) return { article: a, matchedBy: 'pmid' };
    }
    if (r.doi) {
      const [a] = await this.store.list('articles', { doi: normalizeDoi(r.doi) });
      if (a) return { article: a, matchedBy: 'doi' };
    }
    if (r.embasePui) {
      const [a] = await this.store.list('articles', { embasePui: r.embasePui });
      if (a) return { article: a, matchedBy: 'pui' };
    }
    const fp = fingerprintOf(r);
    const [byFp] = await this.store.list('articles', { fingerprint: fp });
    if (byFp && !conflictingIds(byFp, r)) return { article: byFp, matchedBy: 'fingerprint' };
    const first = normalizeTitle(r.authors[0]?.last ?? '');
    let best: { articleId: UUID; similarity: number } | undefined;
    for (const a of await this.store.list('articles')) {
      if (!first || normalizeTitle(a.authors[0]?.last ?? '') !== first) continue;
      const sim = similarity(a.title, r.title);
      if (sim >= M3_TITLE_SIMILARITY_THRESHOLD && (!best || sim > best.similarity)) {
        best = { articleId: a.id, similarity: Math.round(sim * 1000) / 1000 };
      }
    }
    return best ? { proposal: best } : {};
  }

  /** Ingestion des notices d'une exécution (dans sa transaction). */
  async ingest(
    tctx: TxRequestContext,
    run: RunRow,
    records: readonly ParsedRecord[],
    opts: { receivedByContractorAt?: string; contractorPartnerId?: string } = {},
  ): Promise<IngestResult> {
    let newCount = 0;
    let duplicateCount = 0;
    const seen = new Set<UUID>();
    const now = nowIso(this.p);
    for (const r of records) {
      const m = await this.match(r);
      if (m.article && seen.has(m.article.id)) {
        duplicateCount += 1;
        continue;
      }
      let article: ArticleRow;
      let status: HitRow['dedupeStatus'];
      if (m.article) {
        const updated = changed(m.article, r);
        status = updated ? 'updated_prior' : 'duplicate_prior';
        article = updated ? await this.refresh(tctx, m.article, r) : m.article;
        duplicateCount += 1;
      } else {
        article = await this.create(tctx, r, now, opts);
        status = 'new';
        newCount += 1;
      }
      seen.add(article.id);
      const raw: JsonValue = m.proposal
        ? json({ ...asObject(r.raw), mergeProposal: m.proposal })
        : r.raw;
      await this.store.insert(tctx, 'hits', {
        id: newId(this.p.clock),
        runId: run.id,
        articleId: article.id,
        rawRecord: raw,
        dedupeStatus: status,
        matchedBy: m.matchedBy ?? (m.proposal ? 'trigram' : null),
        createdAt: now,
      });
    }
    return { newCount, duplicateCount };
  }

  private async create(
    tctx: TxRequestContext,
    r: ParsedRecord,
    now: IsoInstant,
    opts: { receivedByContractorAt?: string; contractorPartnerId?: string },
  ): Promise<ArticleRow> {
    const a: ArticleRow = {
      id: newId(this.p.clock),
      pmid: r.pmid ?? null,
      doi: r.doi ? normalizeDoi(r.doi) : null,
      embasePui: r.embasePui ?? null,
      fingerprint: fingerprintOf(r),
      title: r.title,
      abstract: r.abstract ?? null,
      authors: r.authors,
      correspondingAuthorContact: null,
      journal: r.journal ?? null,
      journalAbbrev: r.journalAbbrev ?? null,
      pubYear: r.pubYear ?? null,
      pubDate: r.pubDate ?? null,
      volume: r.volume ?? null,
      issue: r.issue ?? null,
      pages: r.pages ?? null,
      language: r.language?.slice(0, 8) ?? null,
      publicationTypes: r.publicationTypes,
      isConferenceAbstract: r.isConferenceAbstract,
      retracted: r.retracted,
      firstRetrievedAt: now,
      receivedByContractorAt: (opts.receivedByContractorAt as IsoInstant | undefined) ?? null,
      contractorPartnerId: (opts.contractorPartnerId as UUID | undefined) ?? null,
      metadataVersion: 1,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.insert(tctx, 'articles', a);
    await audit(this.p, tctx, {
      action: 'create',
      entity: articleRef(a.id),
      after: json({ ...a, correspondingAuthorContact: null }),
    });
    await scheduleM3(
      this.p,
      tctx,
      'M3_LIT_L1_SCREEN',
      articleRef(a.id),
      torontoDateOf(a.receivedByContractorAt ?? now),
      {
        day0At: a.receivedByContractorAt ?? now,
        ownerRole: 'pv_specialist',
      },
    );
    return a;
  }

  private async refresh(
    tctx: TxRequestContext,
    before: ArticleRow,
    r: ParsedRecord,
  ): Promise<ArticleRow> {
    const after: ArticleRow = {
      ...before,
      abstract: r.abstract ?? before.abstract,
      // Métadonnées bibliographiques : complétées si elles manquaient, jamais écrasées.
      journalAbbrev: before.journalAbbrev ?? r.journalAbbrev ?? null,
      volume: before.volume ?? r.volume ?? null,
      issue: before.issue ?? r.issue ?? null,
      pages: before.pages ?? r.pages ?? null,
      retracted: before.retracted || r.retracted,
      publicationTypes: [...new Set([...before.publicationTypes, ...r.publicationTypes])],
      metadataVersion: before.metadataVersion + 1,
      updatedAt: nowIso(this.p),
    };
    await this.store.update(tctx, 'articles', after);
    await audit(this.p, tctx, {
      action: 'update',
      entity: articleRef(before.id),
      before: json({
        abstract: before.abstract !== null,
        retracted: before.retracted,
        metadataVersion: before.metadataVersion,
        journalAbbrev: before.journalAbbrev ?? null,
        volume: before.volume ?? null,
        issue: before.issue ?? null,
        pages: before.pages ?? null,
      }),
      after: json({
        abstract: after.abstract !== null,
        retracted: after.retracted,
        metadataVersion: after.metadataVersion,
        journalAbbrev: after.journalAbbrev,
        volume: after.volume,
        issue: after.issue,
        pages: after.pages,
      }),
      reason: 'notice mise à jour (dédoublonnage)',
    });
    return after;
  }

  /** Propositions de fusion par similarité en attente (notices `trigram`). */
  async mergeProposals(
    ctx: RequestContext,
  ): Promise<{ hitId: UUID; articleId: UUID; candidateId: UUID; similarity: number }[]> {
    await this.p.authz.assert(ctx, 'm3.article.read');
    return (await this.store.list('hits', { matchedBy: 'trigram' })).flatMap((h) => {
      const p = (h.rawRecord as { mergeProposal?: { articleId: UUID; similarity: number } } | null)
        ?.mergeProposal;
      return p
        ? [
            {
              hitId: h.id,
              articleId: h.articleId,
              candidateId: p.articleId,
              similarity: p.similarity,
            },
          ]
        : [];
    });
  }

  /**
   * Décision humaine sur une fusion proposée (auditée). La fusion confirmée rattache le tri à
   * l'article candidat : l'article en double est noté dans la piste d'audit (aucune suppression).
   */
  async decideMerge(
    ctx: RequestContext,
    hitId: UUID,
    accept: boolean,
    reason: string,
  ): Promise<void> {
    await write(this.p, ctx, 'm3.screening.decide', undefined, async (tctx) => {
      const hit = await this.store.get('hits', hitId);
      const proposal = (hit?.rawRecord as { mergeProposal?: { articleId: UUID } } | null)
        ?.mergeProposal;
      if (!hit || !proposal) m3Fail('NOT_FOUND', 'merge_proposal_not_found', { hitId });
      await audit(this.p, tctx, {
        action: 'update',
        entity: articleRef(hit.articleId),
        after: {
          mergeDecision: accept ? 'confirmed' : 'rejected',
          canonicalArticleId: proposal.articleId,
        },
        reason,
      });
    });
  }

  /** Contrôle croisé avec M1 (DC-M3-02) : cas existants pour l'article. */
  async m1Cases(ctx: RequestContext, article: Pick<ArticleRow, 'pmid' | 'doi'>) {
    if (!article.pmid && !article.doi) return [];
    return this.p.m1.searchCases(ctx, {
      ...(article.pmid ? { pmid: article.pmid } : {}),
      ...(article.doi ? { doi: article.doi } : {}),
    });
  }
}

function asObject(v: JsonValue): Record<string, JsonValue> {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : { value: v };
}

/** Identifiants exacts contradictoires (même empreinte, PMID ou DOI différents). */
function conflictingIds(a: ArticleRow, r: Pick<ParsedRecord, 'pmid' | 'doi'>): boolean {
  return (
    (!!a.pmid && !!r.pmid && a.pmid !== r.pmid) ||
    (!!a.doi && !!r.doi && a.doi !== normalizeDoi(r.doi))
  );
}

/** Modification importante d'une notice déjà vue (§3.3, étape 5). */
export function changed(
  a: ArticleRow,
  r: Pick<ParsedRecord, 'abstract' | 'retracted' | 'publicationTypes'>,
): boolean {
  if (!a.abstract && r.abstract) return true;
  if (!a.retracted && r.retracted) return true;
  const erratum = (types: string[]) => types.some((t) => /erratum|correction/i.test(t));
  return !erratum(a.publicationTypes) && erratum(r.publicationTypes);
}
