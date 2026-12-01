/**
 * Instantanés signés (lot M8-09, REQ-M8-005, REQ-M8-010) : un instantané fige les valeurs, les
 * définitions (code, version, empreinte), les filtres, le seuil de petits nombres et l'horodatage
 * `asOf`, puis est signé via `@biovigil/esign` (défi + jeton OIDC frais) sur la version du
 * document M0 qui le porte.
 *
 * États : `draft` → `frozen` (calcul côté serveur, empreinte SHA-256) → `in_review` (soumis à la
 * signature) → `signed` ; `return` ramène à `frozen` avec motif ; `supersede` (QA) crée un
 * nouvel instantané lié et marque l'ancien `superseded`. Le contenu figé est immuable (service,
 * dépôt et déclencheur SQL) ; toute tentative de modification est refusée et auditée.
 *
 * @packageDocumentation
 */
import type {
  RequestContext,
  SignatureChallenge,
  SignaturePlanStep,
  UUID,
} from '@biovigil/contracts';
import {
  M8_METRIC_CATALOGUE,
  m8IdParamsSchema,
  m8ReasonSchema,
  m8SignSchema,
  m8SnapshotCreateSchema,
  statsSnapshotFrozen,
  statsSnapshotSigned,
  statsSnapshotSuperseded,
  type M8MetricSeries,
  type M8SnapshotView,
} from '@biovigil/contracts/m8';
import { createM8Document, signChallenge } from '../common/docs.js';
import {
  audit,
  canonicalJson,
  fail,
  isExecutiveOnly,
  m8Ref,
  newId,
  parseInput,
  publish,
  read,
  sha256Hex,
  toJson,
  toJsonRecord,
  type M8Platform,
} from '../common/platform.js';
import { tableLines } from '../exports/formats.js';
import { definitionHash, resolveDefinition } from '../metrics/definitions.js';
import type { QueryService } from '../query/query.service.js';
import type { M8Store, SnapshotRow } from '../store/store.js';

/** Service des instantanés. */
export class SnapshotService {
  constructor(
    private readonly p: M8Platform,
    private readonly store: M8Store,
    private readonly query: QueryService,
  ) {}

  private async require(id: string): Promise<SnapshotRow> {
    const r = await this.store.snapshots.get(id);
    if (!r) fail('NOT_FOUND', 'snapshot_not_found', { id });
    return r;
  }

  /** Vue d'un instantané (signature résolue auprès de `@biovigil/esign`). */
  async view(ctx: RequestContext, r: SnapshotRow): Promise<M8SnapshotView> {
    let signatureId: string | undefined;
    if (r.documentId) {
      try {
        const doc = await this.p.documents.get(ctx, r.documentId as UUID);
        const sigs = await this.p.esign.listForTarget({ documentVersionId: doc.currentVersion.id });
        signatureId = sigs.find((s) => s.meaning === 'approved' && !s.invalidatedAt)?.id;
      } catch {
        // Lecteur sans accès au document (ex. direction) : la signature n'est pas détaillée.
      }
    }
    return {
      id: r.id as UUID,
      number: r.number,
      title: r.title,
      kind: r.kind,
      audience: r.audience,
      status: r.status,
      periodFrom: r.periodFrom,
      periodTo: r.periodTo,
      ...(r.compareFrom ? { compareFrom: r.compareFrom } : {}),
      ...(r.compareTo ? { compareTo: r.compareTo } : {}),
      asOf: r.asOf.toISOString(),
      smallCellThreshold: r.smallCellThreshold,
      metrics: r.metrics,
      ...(r.hashSha256 ? { hashSha256: r.hashSha256 } : {}),
      ...(signatureId ? { signatureId: signatureId as UUID } : {}),
      ...(r.supersededById ? { supersededById: r.supersededById as UUID } : {}),
      createdBy: r.createdBy as UUID,
      createdAt: r.createdAt.toISOString(),
      ...(r.frozenPayload ? { payload: r.frozenPayload as M8MetricSeries[] } : {}),
      ...(r.definitionsManifest ? { definitionsManifest: r.definitionsManifest } : {}),
    };
  }

  /** `GET /snapshots` : `executive_reader` ne voit que les instantanés signés ou diffusés. */
  async list(ctx: RequestContext) {
    await read(this.p, ctx, 'm8.dashboard.read');
    const execOnly = isExecutiveOnly(ctx);
    const rows = (await this.store.snapshots.list())
      .filter((r) => !execOnly || ['signed', 'distributed'].includes(r.status))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return { items: await Promise.all(rows.map((r) => this.view(ctx, r))) };
  }

  /** `GET /snapshots/:id`. */
  async get(ctx: RequestContext, params: unknown): Promise<M8SnapshotView> {
    await read(this.p, ctx, 'm8.dashboard.read');
    const { id } = parseInput(m8IdParamsSchema, params);
    const r = await this.require(id);
    if (isExecutiveOnly(ctx) && !['signed', 'distributed'].includes(r.status)) {
      fail('FORBIDDEN', 'snapshot_not_signed', { id });
    }
    return this.view(ctx, r);
  }

  /** `POST /snapshots` : brouillon (paramètres seulement, rien n'est encore calculé). */
  async create(ctx: RequestContext, body: unknown): Promise<M8SnapshotView> {
    const b = parseInput(m8SnapshotCreateSchema, body);
    await this.p.authz.assert(ctx, 'm8.snapshot.manage');
    for (const code of b.metrics) this.query.baseDefinition(code);
    const settings = await this.query.smallCellSettings();
    const now = this.p.clock.now();
    const asOf = this.query.resolveAsOf(b.filters);
    return this.p.transactions.run(ctx, async (tctx) => {
      const row: SnapshotRow = {
        id: newId(this.p.clock),
        number: await this.store.snapshots.nextNumber(tctx, now.getUTCFullYear()),
        title: b.title,
        kind: b.kind,
        metrics: b.metrics,
        filters: b.filters as Record<string, unknown>,
        periodFrom: b.filters.from,
        periodTo: b.filters.to,
        compareFrom: b.filters.compareFrom,
        compareTo: b.filters.compareTo,
        asOf: new Date(asOf),
        audience: b.audience,
        smallCellThreshold: settings.threshold,
        status: 'draft',
        createdBy: ctx.actor.id,
        createdAt: now,
        updatedAt: now,
      };
      await this.store.snapshots.save(tctx, row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m8Ref('snapshot', row.id),
        after: toJsonRecord({
          number: row.number,
          kind: row.kind,
          metrics: row.metrics,
          audience: row.audience,
        }),
      });
      return this.view(ctx, row);
    });
  }

  /** Tentative de modification d'un instantané : refusée et auditée (REQ-M8-005). */
  async modify(
    ctx: RequestContext,
    params: unknown,
    changes: Record<string, unknown>,
  ): Promise<never> {
    const { id } = parseInput(m8IdParamsSchema, params);
    const row = await this.require(id);
    await this.p.transactions.run(ctx, (tctx) =>
      audit(this.p, tctx, {
        action: 'update',
        entity: m8Ref('snapshot', id),
        reason: 'Tentative de modification refusée',
        metadata: toJsonRecord({ denied: true, status: row.status, fields: Object.keys(changes) }),
      }),
    );
    return fail('LOCKED', 'snapshot_frozen', { id });
  }

  /** `POST /snapshots/:id/freeze` : calcul côté serveur, définitions, empreinte, document M0. */
  async freeze(ctx: RequestContext, params: unknown): Promise<M8SnapshotView> {
    const { id } = parseInput(m8IdParamsSchema, params);
    await this.p.authz.assert(ctx, 'm8.snapshot.manage');
    const row = await this.require(id);
    if (row.createdBy !== ctx.actor.id) fail('FORBIDDEN', 'snapshot_creator_only', { id });
    if (row.status !== 'draft') return this.modify(ctx, { id }, { status: 'frozen' });
    return this.freezeRow(ctx, row);
  }

  /**
   * Gel d'un brouillon (valeurs, définitions, empreinte, document M0). Appelé par `freeze` (créateur)
   * et par le rapport mensuel, qui porte son propre plan de signatures (`docOptions`).
   */
  async freezeRow(
    ctx: RequestContext,
    row: SnapshotRow,
    docOptions?: {
      entityType: string;
      entityId: string;
      plan: SignaturePlanStep[];
      title?: string;
    },
  ): Promise<M8SnapshotView> {
    // Les définitions doivent être approuvées (REQ-M8-003) : aucune formule non validée n'est figée.
    const defRows = await this.store.definitions.list();
    const facts = await this.store.facts(row.asOf);
    const settings = {
      ...(await this.query.smallCellSettings()),
      threshold: row.smallCellThreshold,
    };
    const disclosure = {
      audience: row.audience,
      committee: row.kind === 'committee',
      ...(row.kind === 'exec_monthly' ? { executive: true } : {}),
    };
    const filters = this.query.parseFilters(row.filters);
    const manifest: NonNullable<SnapshotRow['definitionsManifest']> = [];
    const payload: M8MetricSeries[] = [];
    for (const code of row.metrics) {
      const base = this.query.baseDefinition(code);
      const { def, status } = resolveDefinition(base, defRows);
      if (status !== 'approved') fail('INVALID_STATE', 'definition_not_approved', { code });
      manifest.push({ code, version: def.version, hashSha256: definitionHash(def) });
      payload.push(
        await this.query.computeMetric(
          def,
          status,
          facts,
          filters,
          row.asOf.toISOString(),
          disclosure,
          settings,
        ),
      );
    }
    const hashSha256 = sha256Hex(
      canonicalJson({
        number: row.number,
        kind: row.kind,
        filters: row.filters,
        period: [row.periodFrom, row.periodTo, row.compareFrom, row.compareTo],
        asOf: row.asOf.toISOString(),
        audience: row.audience,
        threshold: row.smallCellThreshold,
        manifest,
        payload,
      }),
    );
    const doc = await createM8Document(this.p, ctx, {
      title: docOptions?.title ?? `${row.number} — ${row.title}`,
      lines: [
        `Période : ${row.periodFrom} au ${row.periodTo} (asOf ${row.asOf.toISOString()})`,
        `Audience : ${row.audience} ; seuil de petits nombres : ${row.smallCellThreshold}`,
        `Empreinte : ${hashSha256}`,
        ...manifest.map((m) => `Définition ${m.code} v${m.version} (${m.hashSha256.slice(0, 12)})`),
        ...tableLines({
          headers: ['Indicateur', 'Série', 'Intervalle', 'Valeur'],
          rows: payload.flatMap((m) =>
            m.series.flatMap((s) =>
              s.points.map((pt) => [
                m.definition.code,
                s.key,
                pt.bucket,
                pt.suppressed ? (pt.display ?? '< N') : pt.value,
              ]),
            ),
          ),
        }),
      ],
      entityType: docOptions?.entityType ?? 'snapshot',
      entityId: docOptions?.entityId ?? row.id,
      plan: docOptions?.plan ?? [{ order: 1, meaning: 'approved', assigneeRole: 'qa' }],
    });
    return this.p.transactions.run(ctx, async (tctx) => {
      const next: SnapshotRow = {
        ...row,
        status: 'frozen',
        frozenPayload: JSON.parse(JSON.stringify(payload)),
        definitionsManifest: manifest,
        hashSha256,
        documentId: doc.id,
        updatedAt: this.p.clock.now(),
      };
      await this.store.snapshots.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m8Ref('snapshot', row.id),
        before: { status: 'draft' },
        after: toJson({ status: 'frozen', hashSha256, documentId: doc.id }),
      });
      await publish(this.p, tctx, statsSnapshotFrozen, {
        snapshotId: row.id as UUID,
        number: row.number,
        asOf: row.asOf.toISOString(),
        hashSha256,
      });
      return this.view(ctx, next);
    });
  }

  /** `POST /snapshots/:id/submit` : soumet le document à la signature (étape `approved`, QA). */
  async submit(ctx: RequestContext, params: unknown): Promise<M8SnapshotView> {
    const { id } = parseInput(m8IdParamsSchema, params);
    await this.p.authz.assert(ctx, 'm8.snapshot.manage');
    const row = await this.require(id);
    if (row.status !== 'frozen' || !row.documentId)
      fail('INVALID_STATE', 'snapshot_not_frozen', { id });
    const doc = await this.p.documents.get(ctx, row.documentId as UUID);
    if (doc.currentVersion.status === 'draft') {
      await this.p.documents.submitForReview(ctx, doc.currentVersion.id);
    }
    return this.p.transactions.run(ctx, async (tctx) => {
      const next: SnapshotRow = { ...row, status: 'in_review', updatedAt: this.p.clock.now() };
      await this.store.snapshots.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'submit',
        entity: m8Ref('snapshot', id),
        before: { status: 'frozen' },
        after: { status: 'in_review' },
      });
      return this.view(ctx, next);
    });
  }

  /** `POST /snapshots/:id/return` : la QA renvoie l'instantané (motif) ; le contenu reste figé. */
  async returnToAuthor(
    ctx: RequestContext,
    params: unknown,
    body: unknown,
  ): Promise<M8SnapshotView> {
    const { id } = parseInput(m8IdParamsSchema, params);
    const { reason } = parseInput(m8ReasonSchema, body);
    await this.p.authz.assert(ctx, 'm8.snapshot.sign');
    const row = await this.require(id);
    if (row.status !== 'in_review' || !row.documentId)
      fail('INVALID_STATE', 'snapshot_not_in_review', { id });
    const doc = await this.p.documents.get(ctx, row.documentId as UUID);
    await this.p.documents.reject(ctx, doc.currentVersion.id, reason);
    return this.p.transactions.run(ctx, async (tctx) => {
      const next: SnapshotRow = { ...row, status: 'frozen', updatedAt: this.p.clock.now() };
      await this.store.snapshots.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m8Ref('snapshot', id),
        before: { status: 'in_review' },
        after: { status: 'frozen' },
        reason,
      });
      return this.view(ctx, next);
    });
  }

  /** `POST /snapshots/:id/sign-challenge`. */
  async signChallenge(ctx: RequestContext, params: unknown): Promise<SignatureChallenge> {
    const { id } = parseInput(m8IdParamsSchema, params);
    await this.p.authz.assert(ctx, 'm8.snapshot.sign');
    const row = await this.require(id);
    if (row.status !== 'in_review' || !row.documentId)
      fail('INVALID_STATE', 'snapshot_not_in_review', { id });
    const doc = await this.p.documents.get(ctx, row.documentId as UUID);
    return signChallenge(this.p, ctx, doc.currentVersion.id, 'approved');
  }

  /** `POST /snapshots/:id/sign` : signature `approved` ; le document devient `signed` (immuable). */
  async sign(ctx: RequestContext, params: unknown, body: unknown): Promise<M8SnapshotView> {
    const { id } = parseInput(m8IdParamsSchema, params);
    const b = parseInput(m8SignSchema, body);
    await this.p.authz.assert(ctx, 'm8.snapshot.sign');
    const row = await this.require(id);
    if (row.status !== 'in_review' || !row.documentId)
      fail('INVALID_STATE', 'snapshot_not_in_review', { id });
    return this.p.transactions.run(ctx, async (tctx) => {
      const sig = await this.p.esign.sign(tctx, b.esign);
      if (sig.meaning !== 'approved') fail('INVALID_STATE', 'wrong_signature_meaning', { id });
      const doc = await this.p.documents.get(ctx, row.documentId as UUID);
      if (doc.currentVersion.status !== 'signed')
        fail('INVALID_STATE', 'signature_incomplete', { id });
      const next: SnapshotRow = { ...row, status: 'signed', updatedAt: this.p.clock.now() };
      await this.store.snapshots.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m8Ref('snapshot', id),
        before: { status: 'in_review' },
        after: { status: 'signed', signatureId: sig.id },
      });
      await publish(this.p, tctx, statsSnapshotSigned, {
        snapshotId: id as UUID,
        number: row.number,
        signatureId: sig.id,
      });
      return this.view(ctx, next);
    });
  }

  /** `POST /snapshots/:id/supersede` : nouvel instantané lié (brouillon), l'ancien est remplacé. */
  async supersede(ctx: RequestContext, params: unknown, body: unknown): Promise<M8SnapshotView> {
    const { id } = parseInput(m8IdParamsSchema, params);
    const { reason } = parseInput(m8ReasonSchema, body);
    await this.p.authz.assert(ctx, 'm8.snapshot.supersede');
    const old = await this.require(id);
    if (!['frozen', 'in_review', 'signed', 'distributed'].includes(old.status)) {
      fail('INVALID_STATE', 'snapshot_not_supersedable', { id });
    }
    const now = this.p.clock.now();
    return this.p.transactions.run(ctx, async (tctx) => {
      const fresh: SnapshotRow = {
        id: newId(this.p.clock),
        number: await this.store.snapshots.nextNumber(tctx, now.getUTCFullYear()),
        title: old.title,
        kind: old.kind,
        metrics: old.metrics,
        filters: old.filters,
        periodFrom: old.periodFrom,
        periodTo: old.periodTo,
        compareFrom: old.compareFrom,
        compareTo: old.compareTo,
        // Nouvel instantané de gel : `asOf` à maintenant (les données ont pu être corrigées).
        asOf: now,
        audience: old.audience,
        smallCellThreshold: old.smallCellThreshold,
        status: 'draft',
        createdBy: ctx.actor.id,
        createdAt: now,
        updatedAt: now,
      };
      await this.store.snapshots.save(tctx, fresh);
      await this.store.snapshots.save(tctx, {
        ...old,
        status: 'superseded',
        supersededById: fresh.id,
        updatedAt: now,
      });
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m8Ref('snapshot', id),
        before: { status: old.status },
        after: toJson({ status: 'superseded', supersededById: fresh.id }),
        reason,
      });
      await publish(this.p, tctx, statsSnapshotSuperseded, {
        snapshotId: id as UUID,
        supersededById: fresh.id as UUID,
      });
      return this.view(ctx, fresh);
    });
  }

  /** Catalogue des codes valides (aide pour les écrans). */
  static metricCodes(): string[] {
    return M8_METRIC_CATALOGUE.map((d) => d.code);
  }
}
