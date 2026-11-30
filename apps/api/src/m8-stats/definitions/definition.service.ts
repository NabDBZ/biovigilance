/**
 * Cycle de vie des définitions d'indicateurs (REQ-M8-003) : rédaction d'une nouvelle version du
 * texte (formule, exclusions, méthode ; l'expression machine reste celle du catalogue validé),
 * soumission, approbation par signature `approved` de la QA. Une définition approuvée est
 * immuable (déclencheur SQL) ; une version approuvée remplace la précédente (qui devient
 * `retired`).
 *
 * @packageDocumentation
 */
import type { RequestContext, SignatureChallenge, UUID } from '@biovigil/contracts';
import {
  m8DefinitionDraftSchema,
  m8SignSchema,
  statsMetricDefinitionApproved,
  type M8MetricDefinitionView,
} from '@biovigil/contracts/m8';
import { createM8Document, signChallenge } from '../common/docs.js';
import {
  audit,
  fail,
  m8Ref,
  newId,
  parseInput,
  publish,
  read,
  toJson,
  write,
  type M8Platform,
} from '../common/platform.js';
import { definitionHash, definitionView, effectiveDefinition } from '../metrics/definitions.js';
import type { DefinitionRow, M8Store } from '../store/store.js';
import { M8_METRIC_CATALOGUE } from '@biovigil/contracts/m8';

/** Définition effective d'une ligne : catalogue (expression) + textes de la version. */
function effective(row: DefinitionRow) {
  const base = M8_METRIC_CATALOGUE.find((d) => d.code === row.code);
  if (!base) fail('NOT_FOUND', 'metric_not_found', { code: row.code });
  return effectiveDefinition(base, row);
}

/** Service des définitions. */
export class DefinitionService {
  constructor(
    private readonly p: M8Platform,
    private readonly store: M8Store,
  ) {}

  private view(row: DefinitionRow): M8MetricDefinitionView {
    return definitionView(effective(row), row.status, row.approvedAt?.toISOString());
  }

  private async require(id: string): Promise<DefinitionRow> {
    const r = await this.store.definitions.get(id);
    if (!r) fail('NOT_FOUND', 'definition_not_found', { id });
    return r;
  }

  /** `POST /metric-definitions` : nouvelle version (brouillon) du texte d'un indicateur. */
  async draft(ctx: RequestContext, body: unknown): Promise<M8MetricDefinitionView> {
    const b = parseInput(m8DefinitionDraftSchema, body);
    await this.p.authz.assert(ctx, 'm8.definition.author');
    const base = M8_METRIC_CATALOGUE.find((d) => d.code === b.code);
    if (!base) fail('NOT_FOUND', 'metric_not_found', { code: b.code });
    const rows = (await this.store.definitions.list()).filter((r) => r.code === b.code);
    if (rows.some((r) => r.status === 'draft' || r.status === 'in_review')) {
      fail('CONFLICT', 'definition_draft_exists', { code: b.code });
    }
    const version = Math.max(base.version, ...rows.map((r) => r.version)) + 1;
    const now = this.p.clock.now();
    const row: DefinitionRow = {
      id: newId(this.p.clock),
      code: b.code,
      version,
      status: 'draft',
      hashSha256: '',
      texts: {
        title: b.title,
        formula: b.formula,
        exclusions: b.exclusions,
        ...(b.method ? { method: b.method } : {}),
      },
      createdBy: ctx.actor.id,
      createdAt: now,
    };
    row.hashSha256 = definitionHash(effective(row));
    return write(this.p, ctx, null, undefined, async (tctx) => {
      await this.store.definitions.save(tctx, row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m8Ref('metric_definition', row.id),
        after: toJson({ code: row.code, version: row.version, hashSha256: row.hashSha256 }),
      });
      return this.view(row);
    });
  }

  /** `POST /metric-definitions/:id/submit` : soumet à la QA (document et plan de signature). */
  async submit(ctx: RequestContext, id: string): Promise<M8MetricDefinitionView> {
    await this.p.authz.assert(ctx, 'm8.definition.author');
    const row = await this.require(id);
    if (row.status !== 'draft') fail('INVALID_STATE', 'definition_not_draft', { id });
    const e = effective(row);
    const doc = await createM8Document(this.p, ctx, {
      title: `${row.code} v${row.version} — ${e.title.fr}`,
      lines: [
        `Formule : ${e.formula.fr}`,
        `Source : ${e.source.fr}`,
        `Période : ${e.periodKind}`,
        `Exclusions : ${e.exclusions.fr}`,
        `Unité : ${e.unit}`,
        `Empreinte : ${row.hashSha256}`,
      ],
      entityType: 'metric_definition',
      entityId: row.id,
      plan: [{ order: 1, meaning: 'approved', assigneeRole: 'qa' }],
    });
    const version = await this.p.documents.submitForReview(ctx, doc.currentVersion.id);
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const next: DefinitionRow = { ...row, status: 'in_review', documentVersionId: version.id };
      await this.store.definitions.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m8Ref('metric_definition', id),
        before: { status: row.status },
        after: { status: next.status, documentVersionId: version.id },
      });
      return this.view(next);
    });
  }

  /** Défi de signature de l'approbation (QA). */
  async challenge(ctx: RequestContext, id: string): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm8.definition.approve');
    const row = await this.require(id);
    if (row.status !== 'in_review' || !row.documentVersionId) {
      fail('INVALID_STATE', 'definition_not_in_review', { id });
    }
    return signChallenge(this.p, ctx, row.documentVersionId as UUID, 'approved');
  }

  /** `POST /metric-definitions/:id/approve` : signature `approved` de la QA (≠ auteur). */
  async approve(ctx: RequestContext, id: string, body: unknown): Promise<M8MetricDefinitionView> {
    const b = parseInput(m8SignSchema, body);
    await this.p.authz.assert(ctx, 'm8.definition.approve');
    const row = await this.require(id);
    if (row.status !== 'in_review') fail('INVALID_STATE', 'definition_not_in_review', { id });
    if (row.createdBy === ctx.actor.id) fail('INVALID_STATE', 'self_approval', { id });
    return this.p.transactions.run(ctx, async (tctx) => {
      const sig = await this.p.esign.sign(tctx, b.esign);
      if (sig.meaning !== 'approved') fail('INVALID_STATE', 'wrong_signature_meaning', { id });
      const now = this.p.clock.now();
      // Retire la version approuvée précédente (une seule active par code).
      for (const prev of await this.store.definitions.list()) {
        if (prev.code === row.code && prev.id !== row.id && prev.status === 'approved') {
          await this.store.definitions.save(tctx, { ...prev, status: 'retired' });
        }
      }
      const next: DefinitionRow = { ...row, status: 'approved', approvedAt: now };
      await this.store.definitions.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m8Ref('metric_definition', id),
        before: { status: row.status },
        after: { status: 'approved', signatureId: sig.id },
      });
      await publish(this.p, tctx, statsMetricDefinitionApproved, {
        code: row.code,
        version: row.version,
        hashSha256: row.hashSha256,
      });
      return this.view(next);
    });
  }

  /** Lecture d'une définition (outils internes et tests). */
  async get(ctx: RequestContext, id: string): Promise<M8MetricDefinitionView> {
    await read(this.p, ctx, 'm8.definition.read');
    return this.view(await this.require(id));
  }
}
