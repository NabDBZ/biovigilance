/**
 * Veille des versions des modèles REP (lot M6-27 ; §6 `M6_REP_VERSION_WATCH`, §7 `/rep-versions`).
 *
 * Le travailleur lit chaque lundi la page des versions (seulement si `m6.rep_watch.fetch_enabled`
 * est approuvé et qu'une adresse est configurée : aucune adresse par défaut) et appelle
 * {@link RepWatchService.observe}. Une version différente de la dernière observée crée une
 * observation `changed` et une tâche de revue `m6.rep.review_versions` pour `regulatory_affairs` ;
 * la version n'est **jamais** acceptée automatiquement (`options.rep.acceptedVersions` reste une
 * décision humaine). Une version constatée à la main passe par `POST /rep-versions`.
 *
 * Observations en ajout seulement (une ligne à la première observation et à chaque changement).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  m6RecordRepVersionBodySchema,
  m6RepVersionObservationSchema,
} from '@biovigil/contracts/m6';
import type { z } from 'zod';
import { audit, m6Ref, newId, parseM6Input, type M6Platform } from '../common/platform.js';
import type { RepVersionRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';

/** Modèle REP suivi. */
export type M6RepWatchedTemplate = RepVersionRow['template'];

/** Observation de version (contrat). */
export type M6RepVersionView = z.infer<typeof m6RepVersionObservationSchema>;

/** Résultat d'une observation. */
export interface RepObservationResult {
  /** Vrai si une observation a été enregistrée. */
  recorded: boolean;
  /** Vrai si la version diffère de la dernière observée (alerte créée). */
  changed: boolean;
  version: string;
  /** Observation enregistrée. */
  row?: RepVersionRow;
}

/** Vue contractuelle d'une observation. */
export function repVersionView(r: RepVersionRow): M6RepVersionView {
  return m6RepVersionObservationSchema.parse({
    id: r.id,
    template: r.template,
    version: r.version,
    observedAt: r.observedAt.toISOString(),
    source: r.source,
    ...(r.sourceSha256 ? { sourceSha256: r.sourceSha256 } : {}),
    changed: r.changed,
    ...(r.taskId ? { taskId: r.taskId } : {}),
  });
}

/** Veille des versions REP. */
export class RepWatchService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
  ) {}

  /** `GET /rep-versions`. */
  async list(ctx: RequestContext): Promise<M6RepVersionView[]> {
    await this.p.authz.assert(ctx, 'm6.profile.read');
    return (await this.store.listRepVersions()).map(repVersionView);
  }

  private async last(template: M6RepWatchedTemplate): Promise<RepVersionRow | undefined> {
    return (await this.store.listRepVersions()).filter((r) => r.template === template).at(-1);
  }

  private async record(
    ctx: RequestContext,
    input: {
      template: M6RepWatchedTemplate;
      version: string;
      source: RepVersionRow['source'];
      sourceSha256?: string;
      reason?: string;
    },
  ): Promise<RepObservationResult> {
    const last = await this.last(input.template);
    const same = last?.version === input.version;
    // Observation automatique identique à la précédente : rien à consigner.
    if (same && input.source !== 'manual') {
      return { recorded: false, changed: false, version: input.version };
    }
    const changed = Boolean(last) && !same;
    const row: RepVersionRow = {
      id: newId(this.p.clock),
      template: input.template,
      version: input.version,
      observedAt: this.p.clock.now(),
      source: input.source,
      ...(input.sourceSha256 ? { sourceSha256: input.sourceSha256 } : {}),
      changed,
    };
    await this.p.transactions.run(ctx, async (tctx) => {
      if (changed) {
        const task = await this.p.tasks.create(tctx, {
          type: 'm6.rep.review_versions',
          entity: m6Ref('rep_version', row.id),
          assigneeRole: 'regulatory_affairs',
          titleParams: { template: row.template, version: row.version },
        });
        row.taskId = task.id as UUID;
      }
      await this.store.insertRepVersion(tctx, row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m6Ref('rep_version', row.id),
        after: {
          template: row.template,
          version: row.version,
          source: row.source,
          changed: row.changed,
          previous: last?.version ?? null,
        },
        ...(input.reason ? { reason: input.reason } : {}),
      });
    });
    return { recorded: true, changed, version: row.version, row };
  }

  /**
   * Observation par la veille (travailleur : compte système) : première observation = base ;
   * changement = alerte. Un lecteur humain peut aussi l'appeler avec `m6.profile.manage`.
   */
  async observe(
    ctx: RequestContext,
    input: { template: M6RepWatchedTemplate; version: string; sourceSha256?: string },
  ): Promise<RepObservationResult> {
    if (ctx.actor.kind !== 'system') await this.p.authz.assert(ctx, 'm6.profile.manage');
    return this.record(ctx, { ...input, source: 'watch' });
  }

  /** Tâche de vérification manuelle (lecture automatique désactivée, en échec ou illisible). */
  async manualCheckTask(
    ctx: RequestContext,
    reason: 'fetch_disabled' | 'fetch_failed' | 'unparsed',
  ): Promise<UUID> {
    return this.p.transactions.run(ctx, async (tctx) => {
      const task = await this.p.tasks.create(tctx, {
        type: 'm6.rep.review_versions',
        entity: m6Ref('rep_version', newId(this.p.clock)),
        assigneeRole: 'regulatory_affairs',
        titleParams: { reason },
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m6Ref('rep_version', task.entity.id),
        after: { manualCheck: reason },
      });
      return task.id as UUID;
    });
  }

  /** `POST /rep-versions` : version constatée manuellement (raison obligatoire). */
  async recordManual(ctx: RequestContext, raw: unknown): Promise<M6RepVersionView> {
    const body = parseM6Input(m6RecordRepVersionBodySchema, raw);
    await this.p.authz.assert(ctx, 'm6.profile.manage');
    const result = await this.record(ctx, {
      template: body.template,
      version: body.version,
      source: 'manual',
      reason: body.reason,
    });
    return repVersionView(result.row as RepVersionRow);
  }
}
