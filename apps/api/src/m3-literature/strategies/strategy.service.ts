/**
 * Stratégies de recherche versionnées (lot M3-03 ; spec §3.1 étape 1, §3.6, §7) : brouillon,
 * termes, requêtes par source, différences entre versions, soumission, approbation par le
 * `pv_head` (e-sign `approved`, signataire ≠ auteur), activation à `effectiveFrom` avec retrait
 * de la version précédente la veille (aucun écart ni chevauchement), revue « sans changement »
 * signée, document `TPL-M3-STRATEGY`, échéance `M3_LIT_STRATEGY_REVIEW`.
 *
 * REQ-M3-001 (fréquence ≤ 14 j sauf justification), REQ-M3-003 (termes par catégorie),
 * REQ-M3-004 (processus documenté : fréquence, stratégie, critères de pertinence).
 *
 * @packageDocumentation
 */
import type {
  EsignProof,
  IsoDate,
  JsonValue,
  RequestContext,
  SignatureChallenge,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  M3_SEARCH_FREQUENCY_DAYS,
  M3_STRATEGY_REVIEW_DAYS,
  addDays,
  literatureStrategyApproved,
  m3PreviewCountBodySchema,
  m3QueryBodySchema,
  m3StrategyApproveBodySchema,
  m3StrategyCreateBodySchema,
  m3StrategyPatchBodySchema,
  m3StrategyReviewNoChangeBodySchema,
  m3TermSchema,
  type M3TermCategory,
} from '@biovigil/contracts/m3';
import { meetM3, scheduleM3 } from '../common/deadlines.js';
import {
  audit,
  json,
  jsonObject,
  m3Fail,
  m3Ref,
  newId,
  nowIso,
  parseM3Input,
  publish,
  sha256Hex,
  todayHe,
  write,
  type M3Platform,
} from '../common/platform.js';
import type { QueryRow, StrategyRow, TermRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';

/** Catégories de termes obligatoires à la soumission (§3.6). */
export const M3_MANDATORY_TERM_CATEGORIES: readonly M3TermCategory[] = [
  'inn',
  'indexed_term',
  'brand_name',
  'drug_class',
];

/** Stratégie et ses termes et requêtes. */
export interface StrategyBundle {
  strategy: StrategyRow;
  terms: TermRow[];
  queries: QueryRow[];
}

const ref = (id: UUID) => m3Ref('m3_lit_strategy', id);

/** Service des stratégies. */
export class StrategyService {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
  ) {}

  async get(id: UUID): Promise<StrategyBundle> {
    const strategy = await this.store.get('strategies', id);
    if (!strategy || strategy.deletedAt) m3Fail('NOT_FOUND', 'strategy_not_found', { id });
    const [terms, queries] = await Promise.all([
      this.store.list('terms', { strategyId: id }),
      this.store.list('queries', { strategyId: id }),
    ]);
    return {
      strategy,
      terms: terms.filter((t) => !t.deletedAt),
      queries: queries.filter((q) => !q.deletedAt),
    };
  }

  async list(
    ctx: RequestContext,
    filter: { substanceId?: UUID; status?: StrategyRow['status'] } = {},
  ): Promise<StrategyBundle[]> {
    await this.p.authz.assert(ctx, 'm3.strategy.read');
    const rows = (
      await this.store.list('strategies', {
        ...(filter.substanceId ? { substanceId: filter.substanceId } : {}),
        ...(filter.status ? { status: filter.status } : {}),
      })
    ).filter((s) => !s.deletedAt);
    rows.sort((a, b) => a.substanceId.localeCompare(b.substanceId) || a.version - b.version);
    return Promise.all(rows.map((r) => this.get(r.id)));
  }

  /** Stratégie active d'une substance à une date (ou `undefined`). */
  async activeFor(substanceId: UUID): Promise<StrategyRow | undefined> {
    return (await this.store.list('strategies', { substanceId, status: 'active' })).find(
      (s) => !s.deletedAt,
    );
  }

  /** `POST /strategies` : nouveau brouillon, éventuellement copié d'une version. */
  async create(ctx: RequestContext, body: unknown): Promise<StrategyBundle> {
    const input = parseM3Input(m3StrategyCreateBodySchema, body);
    const id = await write(this.p, ctx, 'm3.strategy.edit', undefined, async (tctx) => {
      const existing = await this.store.list('strategies', { substanceId: input.substanceId });
      if (
        existing.some((s) => (s.status === 'draft' || s.status === 'in_review') && !s.deletedAt)
      ) {
        m3Fail('CONFLICT', 'strategy_draft_exists', { substanceId: input.substanceId });
      }
      const base = input.basedOnVersionId ? await this.get(input.basedOnVersionId) : undefined;
      if (base && base.strategy.substanceId !== input.substanceId) {
        m3Fail('VALIDATION', 'strategy_other_substance');
      }
      const now = nowIso(this.p);
      const row: StrategyRow = {
        id: newId(this.p.clock),
        substanceId: input.substanceId,
        version: Math.max(0, ...existing.map((s) => s.version)) + 1,
        status: 'draft',
        frequencyDays: base?.strategy.frequencyDays ?? (await this.defaultFrequency(ctx)),
        riskJustification: base?.strategy.riskJustification ?? null,
        relevanceCriteria: base?.strategy.relevanceCriteria ?? '',
        includeClass: base?.strategy.includeClass ?? true,
        effectiveFrom: null,
        effectiveTo: null,
        documentId: null,
        approvedVersionId: null,
        authorId: ctx.actor.id,
        approverId: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'strategies', row);
      for (const t of base?.terms ?? []) {
        await this.store.insert(tctx, 'terms', {
          ...t,
          id: newId(this.p.clock),
          strategyId: row.id,
          createdAt: now,
          deletedAt: null,
        });
      }
      for (const q of base?.queries ?? []) {
        await this.store.insert(tctx, 'queries', {
          ...q,
          id: newId(this.p.clock),
          strategyId: row.id,
          createdAt: now,
          deletedAt: null,
        });
      }
      await audit(this.p, tctx, {
        action: 'create',
        entity: ref(row.id),
        after: json(row),
        metadata: { basedOn: input.basedOnVersionId ?? null },
      });
      return row.id;
    });
    return this.get(id);
  }

  private async defaultFrequency(ctx: RequestContext): Promise<number> {
    // Paramètre `m3.search.default_frequency_days` : valeur approuvée (entier de 1 à 14 j), sinon
    // 7 j (valeur prudente, QO-22 ; demande 2026-11-29-m3-montage-api §8).
    void ctx;
    try {
      const v = await this.p.settings.value('m3.search.default_frequency_days');
      if (
        typeof v === 'number' &&
        Number.isInteger(v) &&
        v >= 1 &&
        v <= M3_SEARCH_FREQUENCY_DAYS.maxWithoutJustification
      ) {
        return v;
      }
    } catch {
      // Paramètre illisible : valeur prudente.
    }
    return M3_SEARCH_FREQUENCY_DAYS.default;
  }

  private async editable(ctx: RequestContext, id: UUID): Promise<StrategyRow> {
    const { strategy } = await this.get(id);
    if (strategy.status !== 'draft') {
      m3Fail('INVALID_STATE', 'strategy_not_draft', { id, status: strategy.status });
    }
    if (strategy.authorId !== ctx.actor.id) m3Fail('FORBIDDEN', 'strategy_not_author', { id });
    return strategy;
  }

  /** `PATCH /strategies/:id` (fréquence > 14 j : justification obligatoire, REQ-M3-001). */
  async patch(ctx: RequestContext, id: UUID, body: unknown): Promise<StrategyBundle> {
    const input = parseM3Input(m3StrategyPatchBodySchema, body);
    await write(this.p, ctx, 'm3.strategy.edit', undefined, async (tctx) => {
      const before = await this.editable(ctx, id);
      const after: StrategyRow = {
        ...before,
        ...(input.frequencyDays !== undefined ? { frequencyDays: input.frequencyDays } : {}),
        ...(input.riskJustification !== undefined
          ? { riskJustification: input.riskJustification }
          : {}),
        ...(input.relevanceCriteria !== undefined
          ? { relevanceCriteria: input.relevanceCriteria }
          : {}),
        ...(input.includeClass !== undefined ? { includeClass: input.includeClass } : {}),
        ...(input.effectiveFrom !== undefined ? { effectiveFrom: input.effectiveFrom } : {}),
        updatedAt: nowIso(this.p),
      };
      assertFrequency(after);
      await this.store.update(tctx, 'strategies', after);
      await audit(this.p, tctx, {
        action: 'update',
        entity: ref(id),
        before: json(before),
        after: json(after),
        reason: 'édition du brouillon',
      });
    });
    return this.get(id);
  }

  /** `PUT /strategies/:id/terms` (remplacement ; termes retirés : suppression logique). */
  async putTerms(ctx: RequestContext, id: UUID, body: unknown): Promise<TermRow[]> {
    const input = parseM3Input(m3TermSchema.array().max(500), body);
    await write(this.p, ctx, 'm3.strategy.edit', undefined, async (tctx) => {
      await this.editable(ctx, id);
      const before = (await this.store.list('terms', { strategyId: id })).filter(
        (t) => !t.deletedAt,
      );
      const now = nowIso(this.p);
      const wanted = new Map(
        input.map((t) => [termKey({ ...t, language: t.language ?? null }), t]),
      );
      for (const t of before) {
        if (!wanted.has(termKey(t))) {
          await this.store.update(tctx, 'terms', { ...t, deletedAt: now });
        }
      }
      for (const [key, t] of wanted) {
        if (before.some((b) => termKey(b) === key)) continue;
        await this.store.insert(tctx, 'terms', {
          id: newId(this.p.clock),
          strategyId: id,
          category: t.category,
          value: t.value,
          language: t.language ?? null,
          createdAt: now,
          deletedAt: null,
        });
      }
      await audit(this.p, tctx, {
        action: 'update',
        entity: ref(id),
        before: json({ terms: before.map(termKey) }),
        after: json({ terms: [...wanted.keys()] }),
        reason: 'termes de la stratégie',
      });
    });
    return (await this.get(id)).terms;
  }

  /** `PUT /strategies/:id/queries` (empreinte SHA-256 du texte exact). */
  async putQueries(ctx: RequestContext, id: UUID, body: unknown): Promise<QueryRow[]> {
    const input = parseM3Input(m3QueryBodySchema.array().max(50), body);
    await write(this.p, ctx, 'm3.strategy.edit', undefined, async (tctx) => {
      await this.editable(ctx, id);
      const before = await this.store.list('queries', { strategyId: id });
      const now = nowIso(this.p);
      for (const b of before) {
        if (!b.deletedAt && !input.some((q) => q.sourceId === b.sourceId)) {
          await this.store.update(tctx, 'queries', { ...b, deletedAt: now });
        }
      }
      for (const q of input) {
        const source = await this.store.get('sources', q.sourceId);
        if (!source) m3Fail('VALIDATION', 'source_not_found', { sourceId: q.sourceId });
        const row: QueryRow = {
          id: before.find((b) => b.sourceId === q.sourceId)?.id ?? newId(this.p.clock),
          strategyId: id,
          sourceId: q.sourceId,
          queryText: q.queryText,
          queryHash: sha256Hex(q.queryText),
          limits: (q.limits as JsonValue | undefined) ?? null,
          createdAt: now,
          deletedAt: null,
        };
        if (before.some((b) => b.id === row.id)) await this.store.update(tctx, 'queries', row);
        else await this.store.insert(tctx, 'queries', row);
      }
      await audit(this.p, tctx, {
        action: 'update',
        entity: ref(id),
        before: json(before.map((q) => ({ sourceId: q.sourceId, queryHash: q.queryHash }))),
        after: json(
          input.map((q) => ({ sourceId: q.sourceId, queryHash: sha256Hex(q.queryText) })),
        ),
        reason: 'requêtes de la stratégie',
      });
    });
    return (await this.get(id)).queries;
  }

  /** `POST /strategies/:id/preview-count` (ESearch, PubMed seulement). */
  async previewCount(ctx: RequestContext, id: UUID, body: unknown): Promise<{ count: number }> {
    const input = parseM3Input(m3PreviewCountBodySchema, body);
    await this.p.authz.assert(ctx, 'm3.strategy.edit');
    const { queries } = await this.get(id);
    const source = await this.store.get('sources', input.sourceId);
    if (!source || source.code !== 'pubmed') m3Fail('VALIDATION', 'preview_pubmed_only');
    const q = queries.find((x) => x.sourceId === input.sourceId);
    if (!q) m3Fail('VALIDATION', 'query_missing', { sourceId: input.sourceId });
    if (!this.p.pubmed.enabled) m3Fail('INVALID_STATE', 'pubmed_disabled');
    const r = await this.p.pubmed.esearch(q.queryText, {
      from: input.windowFrom,
      to: input.windowTo,
    });
    return { count: r.count };
  }

  /** `GET /strategies/:id/diff/:otherId`. */
  async diff(ctx: RequestContext, id: UUID, otherId: UUID) {
    await this.p.authz.assert(ctx, 'm3.strategy.read');
    const [a, b] = await Promise.all([this.get(id), this.get(otherId)]);
    return { fromId: id, toId: otherId, changes: diffBundles(a, b) };
  }

  /** `POST /strategies/:id/submit` (contrôles du §3.6). */
  async submit(ctx: RequestContext, id: UUID): Promise<StrategyBundle> {
    await write(this.p, ctx, 'm3.strategy.edit', undefined, async (tctx) => {
      const before = await this.editable(ctx, id);
      const { terms, queries } = await this.get(id);
      const present = new Set(terms.map((t) => t.category));
      const missing = M3_MANDATORY_TERM_CATEGORIES.filter((c) => !present.has(c));
      if (missing.length > 0) {
        m3Fail('VALIDATION', 'missingTermCategory', { missing: [...missing] });
      }
      const sources = (await this.store.list('sources', { active: true })).filter(
        (s) => s.accessMode !== 'manual_review',
      );
      const uncovered = sources.filter((s) => !queries.some((q) => q.sourceId === s.id));
      if (uncovered.length > 0) {
        m3Fail('VALIDATION', 'missingSourceQuery', { sources: uncovered.map((s) => s.code) });
      }
      if (!before.relevanceCriteria.trim()) m3Fail('VALIDATION', 'relevanceCriteriaRequired');
      if (!before.effectiveFrom) m3Fail('VALIDATION', 'effectiveFromRequired');
      assertFrequency(before);
      const after: StrategyRow = { ...before, status: 'in_review', updatedAt: nowIso(this.p) };
      await this.store.update(tctx, 'strategies', after);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: ref(id),
        before: { status: before.status },
        after: { status: after.status },
      });
    });
    return this.get(id);
  }

  /** Refus en revue (`in_review → draft`, commentaire du `pv_head`). */
  async reject(ctx: RequestContext, id: UUID, comment: string): Promise<StrategyBundle> {
    await write(this.p, ctx, 'm3.strategy.approve', undefined, async (tctx) => {
      const { strategy } = await this.get(id);
      if (strategy.status !== 'in_review') m3Fail('INVALID_STATE', 'strategy_not_in_review');
      if (!comment.trim()) m3Fail('REASON_REQUIRED', 'reason_required');
      await this.store.update(tctx, 'strategies', {
        ...strategy,
        status: 'draft',
        updatedAt: nowIso(this.p),
      });
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: ref(id),
        before: { status: 'in_review' },
        after: { status: 'draft' },
        reason: comment,
      });
    });
    return this.get(id);
  }

  /** Instantané signé (calculé côté serveur). */
  private async snapshot(id: UUID): Promise<JsonValue> {
    const { strategy, terms, queries } = await this.get(id);
    return json({
      id: strategy.id,
      substanceId: strategy.substanceId,
      version: strategy.version,
      frequencyDays: strategy.frequencyDays,
      riskJustification: strategy.riskJustification,
      relevanceCriteria: strategy.relevanceCriteria,
      includeClass: strategy.includeClass,
      effectiveFrom: strategy.effectiveFrom,
      terms: terms.map(termKey).sort(),
      queries: queries
        .map((q) => ({ sourceId: q.sourceId, queryHash: q.queryHash }))
        .sort((a, b) => a.sourceId.localeCompare(b.sourceId)),
    });
  }

  /** Défi de signature `approved` (approbation ou revue « sans changement »). */
  async signChallenge(ctx: RequestContext, id: UUID): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm3.strategy.approve');
    return this.p.esign.createChallenge(ctx, {
      target: { kind: 'entity_snapshot', entity: ref(id), snapshot: await this.snapshot(id) },
      meaning: 'approved',
    });
  }

  /** `POST /strategies/:id/approve` (pv_head, e-sign `approved`, signataire ≠ auteur). */
  async approve(ctx: RequestContext, id: UUID, body: unknown): Promise<StrategyBundle> {
    const input = parseM3Input(m3StrategyApproveBodySchema, body);
    await write(this.p, ctx, 'm3.strategy.approve', undefined, async (tctx) => {
      const { strategy, terms, queries } = await this.get(id);
      if (strategy.status !== 'in_review') m3Fail('INVALID_STATE', 'strategy_not_in_review');
      if (strategy.authorId === ctx.actor.id) {
        m3Fail('FORBIDDEN', 'segregation_of_duties', { rule: 'approver_not_author' });
      }
      const signature = await this.p.esign.sign(tctx, input.esign as EsignProof);
      const doc = await this.p.documents.publish(tctx, {
        template: 'TPL-M3-STRATEGY',
        title: `Stratégie de recherche v${strategy.version}`,
        language: 'fr',
        content: jsonObject({
          substanceId: strategy.substanceId,
          version: strategy.version,
          frequencyDays: strategy.frequencyDays,
          riskJustification: strategy.riskJustification,
          relevanceCriteria: strategy.relevanceCriteria,
          includeClass: strategy.includeClass,
          effectiveFrom: strategy.effectiveFrom,
          terms: terms.map((t) => ({ category: t.category, value: t.value })),
          queries: queries.map((q) => ({
            sourceId: q.sourceId,
            queryText: q.queryText,
            queryHash: q.queryHash,
          })),
        }),
        entity: ref(id),
      });
      const after: StrategyRow = {
        ...strategy,
        status: 'approved',
        approverId: ctx.actor.id,
        documentId: doc.documentId,
        approvedVersionId: doc.versionId,
        updatedAt: nowIso(this.p),
      };
      await this.store.update(tctx, 'strategies', after);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: ref(id),
        before: { status: strategy.status },
        after: { status: 'approved', signatureId: signature.id, documentVersionId: doc.versionId },
      });
      await publish(this.p, tctx, literatureStrategyApproved, {
        strategyId: id,
        substanceId: strategy.substanceId,
        version: strategy.version,
        effectiveFrom: strategy.effectiveFrom ?? todayHe(this.p),
        frequencyDays: strategy.frequencyDays,
      });
      await scheduleM3(this.p, tctx, 'M3_LIT_STRATEGY_REVIEW', ref(id), todayHe(this.p), {
        ownerRole: 'pv_head',
      });
    });
    await this.activateDue(ctx);
    return this.get(id);
  }

  /**
   * Active les versions approuvées dont `effectiveFrom` est atteint (système, chaque jour) : la
   * version active précédente est retirée la veille (`effectiveTo = effectiveFrom − 1 j`).
   */
  async activateDue(ctx: RequestContext, today: IsoDate = todayHe(this.p)): Promise<UUID[]> {
    const due = (await this.store.list('strategies', { status: 'approved' })).filter(
      (s) => !s.deletedAt && s.effectiveFrom !== null && s.effectiveFrom <= today,
    );
    const activated: UUID[] = [];
    for (const s of due.sort((a, b) => a.version - b.version)) {
      await this.p.transactions.run(ctx, async (tctx) => {
        const prev = await this.activeFor(s.substanceId);
        if (prev) {
          const retired: StrategyRow = {
            ...prev,
            status: 'retired',
            effectiveTo: addDays(s.effectiveFrom ?? today, -1),
            updatedAt: nowIso(this.p),
          };
          await this.store.update(tctx, 'strategies', retired);
          await audit(this.p, tctx, {
            action: 'status_change',
            entity: ref(prev.id),
            before: { status: 'active' },
            after: { status: 'retired', effectiveTo: retired.effectiveTo },
          });
        }
        await this.store.update(tctx, 'strategies', {
          ...s,
          status: 'active',
          updatedAt: nowIso(this.p),
        });
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: ref(s.id),
          before: { status: 'approved' },
          after: { status: 'active', effectiveFrom: s.effectiveFrom },
        });
      });
      activated.push(s.id);
    }
    return activated;
  }

  /** `POST /strategies/:id/review-no-change` (revue annuelle « sans changement » signée). */
  async reviewNoChange(ctx: RequestContext, id: UUID, body: unknown): Promise<StrategyBundle> {
    const input = parseM3Input(m3StrategyReviewNoChangeBodySchema, body);
    await write(this.p, ctx, 'm3.strategy.approve', undefined, async (tctx) => {
      const { strategy } = await this.get(id);
      if (strategy.status !== 'active') m3Fail('INVALID_STATE', 'strategy_not_active');
      const signature = await this.p.esign.sign(tctx, {
        ...(input.esign as EsignProof),
      });
      await meetM3(this.p, tctx, ref(id), 'M3_LIT_STRATEGY_REVIEW', {
        kind: 'document_signed',
        ref: signature.id,
      });
      await scheduleM3(this.p, tctx, 'M3_LIT_STRATEGY_REVIEW', ref(id), todayHe(this.p), {
        ownerRole: 'pv_head',
      });
      await audit(this.p, tctx, {
        action: 'sign',
        entity: ref(id),
        after: { review: 'no_change', signatureId: signature.id },
        reason: input.rationale,
      });
    });
    return this.get(id);
  }

  /**
   * `safety.signal.validated` sur la substance : revue de la stratégie active dans 30 j
   * (variante non représentable de `M3_LIT_STRATEGY_REVIEW`, `M3_RULE_VARIANTS` : jour 0 décalé
   * de −335 j, justifié dans la note de l'échéance).
   */
  async scheduleReviewAfterSignal(tctx: TxRequestContext, substanceId: UUID, signalId: UUID) {
    const active = await this.activeFor(substanceId);
    if (!active) return undefined;
    const offset = M3_STRATEGY_REVIEW_DAYS.default - M3_STRATEGY_REVIEW_DAYS.afterSignalValidated;
    return scheduleM3(
      this.p,
      tctx,
      'M3_LIT_STRATEGY_REVIEW',
      ref(active.id),
      addDays(todayHe(this.p), -offset),
      {
        ownerRole: 'pv_head',
        note: `signal validé ${signalId} : revue à 30 j (M3_RULE_VARIANTS)`,
      },
    );
  }
}

function termKey(t: Pick<TermRow, 'category' | 'value' | 'language'>): string {
  return `${t.category}|${t.value}|${t.language ?? ''}`;
}

/** Contrôle de fréquence (REQ-M3-001) : au plus 14 j sans justification fondée sur le risque. */
export function assertFrequency(s: Pick<StrategyRow, 'frequencyDays' | 'riskJustification'>) {
  if (s.frequencyDays < 1) m3Fail('VALIDATION', 'frequencyInvalid');
  if (
    s.frequencyDays > M3_SEARCH_FREQUENCY_DAYS.maxWithoutJustification &&
    !s.riskJustification?.trim()
  ) {
    m3Fail('VALIDATION', 'frequencyJustificationRequired', { frequencyDays: s.frequencyDays });
  }
}

/** Différences entre deux versions (champs, termes, requêtes). */
export function diffBundles(a: StrategyBundle, b: StrategyBundle) {
  const changes: {
    path: string;
    kind: 'added' | 'removed' | 'changed';
    before: string | null;
    after: string | null;
  }[] = [];
  for (const f of [
    'frequencyDays',
    'riskJustification',
    'relevanceCriteria',
    'includeClass',
    'effectiveFrom',
  ] as const) {
    const x = a.strategy[f];
    const y = b.strategy[f];
    if (x !== y)
      changes.push({
        path: f,
        kind: 'changed',
        before: x === null ? null : String(x),
        after: y === null ? null : String(y),
      });
  }
  const ta = new Set(a.terms.map(termKey));
  const tb = new Set(b.terms.map(termKey));
  for (const k of tb)
    if (!ta.has(k))
      changes.push({
        path: `terms.${k.split('|')[0]}`,
        kind: 'added',
        before: null,
        after: k.split('|')[1] ?? null,
      });
  for (const k of ta)
    if (!tb.has(k))
      changes.push({
        path: `terms.${k.split('|')[0]}`,
        kind: 'removed',
        before: k.split('|')[1] ?? null,
        after: null,
      });
  for (const q of b.queries) {
    const o = a.queries.find((x) => x.sourceId === q.sourceId);
    if (!o)
      changes.push({
        path: `queries.${q.sourceId}`,
        kind: 'added',
        before: null,
        after: q.queryText,
      });
    else if (o.queryHash !== q.queryHash)
      changes.push({
        path: `queries.${q.sourceId}`,
        kind: 'changed',
        before: o.queryText,
        after: q.queryText,
      });
  }
  for (const q of a.queries) {
    if (!b.queries.some((x) => x.sourceId === q.sourceId))
      changes.push({
        path: `queries.${q.sourceId}`,
        kind: 'removed',
        before: q.queryText,
        after: null,
      });
  }
  return changes;
}
