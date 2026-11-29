/**
 * Plan de continuité (M7-26, spec §3.6 ; REQ-M7-020, REQ-M7-024, REQ-M7-031).
 *
 * - Activation N1 à N3 (une seule activation ouverte à la fois ; `continuity.plan.activated`) et
 *   fermeture (`continuity.plan.deactivated`) ; au retour d'un N2 ou N3, une déviation de source
 *   `continuity` est ouverte d'office.
 * - Saisie rétrospective : chaque enregistrement saisi après la panne est marqué `retro_entry`
 *   et vérifié par une **seconde personne** (Annexe 11 §6, PI 041-1 §9.10) ; le rapport de
 *   rapprochement n'est signé que lorsque toutes les saisies sont vérifiées.
 * - Trousse hors ligne : manifeste daté et haché (formulaires, canaux de repli de M6, liste de
 *   travail des échéances ouvertes, PNF applicables) ; export audité. Le rendu PDF/A chiffré est
 *   produit par M0 à partir du manifeste.
 * - Test annuel du plan (`M7_CONTINUITY_TEST`, 365 j).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { IsoInstant, RequestContext, UUID } from '@biovigil/contracts';
import {
  continuityPlanActivated,
  continuityPlanDeactivated,
  m7ContinuityActivationBodySchema,
  m7ContinuityCloseBodySchema,
  m7ContinuityTestBodySchema,
  m7ReconciliationBodySchema,
  m7RetroEntryBodySchema,
  type M7ContinuityLevel,
} from '@biovigil/contracts/m7';
import type { DeviationsService } from '../deviations/deviations.service.js';
import {
  audit,
  iso,
  m7Fail,
  m7Ref,
  newId,
  parseM7Input,
  publish,
  write,
  type M7Platform,
} from '../common/platform.js';
import { isoOrNull, meetRule, scheduleRule, signWith } from '../common/records.js';
import type { M7Store } from '../store/store.js';

/** Programme de test annuel (porte l'échéance roulante `M7_CONTINUITY_TEST`). */
export const M7_CONTINUITY_PROGRAM_ID = '01900000-0000-7000-8000-00000000a704' as UUID;

/** Formulaires de la trousse (§3.6 N2). */
export const M7_OFFLINE_FORMS = [
  'CIOMS-I',
  'FRM-0356',
  'RSD-pertes-vols',
  'registre-receptions-manuel',
] as const;
/** Canaux de repli de M6 (codes ; coordonnées tenues par M6). */
export const M7_FALLBACK_CHANNELS = ['email', 'fax', 'courier', 'portal_manual'] as const;
/** PNF de la trousse. */
const KIT_SOPS = ['PNF-CSV-006', 'PNF-RA-002', 'PNF-PV-003', 'PNF-RSD-001'];

interface ActivationRow extends Record<string, unknown> {
  id: string;
  level: M7ContinuityLevel;
  startedAt: Date;
  endedAt: Date | null;
  declaredById: string;
  reason: string;
  offlineKitVersion: string | null;
  backlogCount: number | null;
  reconciliationVersionId: string | null;
  reconciliationSignedAt: Date | null;
  deviationId: string | null;
}

interface RetroRow extends Record<string, unknown> {
  id: string;
  activationId: string;
  entityRef: string;
  enteredById: string;
  enteredAt: Date;
  originalScanVersionId: string | null;
  verifiedById: string | null;
  verifiedAt: Date | null;
}

const view = (r: ActivationRow) => ({
  id: r.id,
  level: r.level,
  startedAt: iso(r.startedAt),
  endedAt: isoOrNull(r.endedAt),
  declaredById: r.declaredById,
  reason: r.reason,
  offlineKitVersion: r.offlineKitVersion,
  backlogCount: r.backlogCount,
  reconciliationVersionId: r.reconciliationVersionId,
  deviationId: r.deviationId,
});

const retroView = (r: RetroRow) => ({
  id: r.id,
  activationId: r.activationId,
  entityRef: r.entityRef,
  enteredById: r.enteredById,
  enteredAt: iso(r.enteredAt),
  originalScanVersionId: r.originalScanVersionId,
  verifiedById: r.verifiedById,
  verifiedAt: isoOrNull(r.verifiedAt),
});

/** Service de continuité. */
export class ContinuityService {
  private lastKit: string | null = null;

  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
    private readonly deviations: DeviationsService,
  ) {}

  private async require(id: string): Promise<ActivationRow> {
    const r = await this.store.get<ActivationRow>('m7ContinuityActivation', id);
    if (!r) m7Fail('not_found', { entity: 'continuity_activation' });
    return r;
  }

  async list(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const rows = await this.store.list<ActivationRow>('m7ContinuityActivation');
    return {
      items: rows.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).map(view),
      nextCursor: null,
    };
  }

  /** État courant (N0 si aucune activation ouverte). */
  async status() {
    const open = (await this.store.list<ActivationRow>('m7ContinuityActivation')).find(
      (a) => !a.endedAt,
    );
    return {
      level: open?.level ?? 'N0',
      activationId: open?.id ?? null,
      offlineKitVersion: this.lastKit,
    };
  }

  /** `POST /continuity/activations`. */
  async activate(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7ContinuityActivationBodySchema, raw);
    if ((await this.status()).activationId) m7Fail('activation_active');
    return write(this.p, ctx, 'm7.continuity.manage', async (tctx) => {
      const row = await this.store.insert<ActivationRow>(tctx, 'm7ContinuityActivation', {
        id: newId(this.p.clock),
        level: body.level,
        startedAt: this.p.clock.now(),
        endedAt: null,
        declaredById: ctx.actor.id,
        reason: body.reason,
        offlineKitVersion: this.lastKit,
        backlogCount: null,
        reconciliationVersionId: null,
        reconciliationSignedAt: null,
        deviationId: null,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('continuity_activation', row.id),
        after: { level: row.level },
      });
      await publish(this.p, tctx, continuityPlanActivated, {
        activationId: row.id as UUID,
        level: row.level,
      });
      return view(row);
    });
  }

  /** `PATCH /continuity/activations/:id/close` : retour ; déviation d'office pour N2/N3. */
  async close(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(m7ContinuityCloseBodySchema, raw);
    const cur = await this.require(id);
    if (cur.endedAt) m7Fail('activation_closed');
    return write(this.p, ctx, 'm7.continuity.manage', async (tctx) => {
      let deviationId: string | null = body.deviationId ?? null;
      if (!deviationId && cur.level !== 'N1') {
        deviationId = (
          await this.deviations.openFromSystem(tctx, {
            source: 'continuity',
            description: `Activation ${cur.level} du plan de continuité : retour en mode normal, ${body.backlogCount} saisie(s) rétrospective(s)`,
            ownerId: ctx.actor.id,
          })
        ).id;
      }
      const next = await this.store.update<ActivationRow>(tctx, 'm7ContinuityActivation', id, {
        endedAt: this.p.clock.now(),
        backlogCount: body.backlogCount,
        deviationId,
        ...(body.reconciliationVersionId
          ? { reconciliationVersionId: body.reconciliationVersionId }
          : {}),
      });
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m7Ref('continuity_activation', id),
        before: { endedAt: null },
        after: { endedAt: isoOrNull(next.endedAt), backlogCount: body.backlogCount, deviationId },
        reason: 'plateforme rétablie et vérifiée (IQ abrégée)',
      });
      await publish(this.p, tctx, continuityPlanDeactivated, {
        activationId: id as UUID,
        level: cur.level,
      });
      return view(next);
    });
  }

  /** `POST /continuity/activations/:id/retro-entries` : saisie marquée `retro_entry`. */
  async recordRetro(ctx: RequestContext, activationId: string, raw: unknown) {
    const body = parseM7Input(m7RetroEntryBodySchema, raw);
    await this.require(activationId);
    return write(this.p, ctx, 'm7.continuity.manage', async (tctx) => {
      const row = await this.store.insert<RetroRow>(tctx, 'm7RetroEntry', {
        id: newId(this.p.clock),
        activationId,
        entityRef: body.entityRef,
        enteredById: ctx.actor.id,
        enteredAt: this.p.clock.now(),
        originalScanVersionId: body.originalScanVersionId ?? null,
        verifiedById: null,
        verifiedAt: null,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('retro_entry', row.id),
        after: { activationId, entityRef: row.entityRef, retro_entry: true },
      });
      return retroView(row);
    });
  }

  /** `POST /continuity/retro-entries/:id/verify` : seconde personne seulement. */
  async verifyRetro(ctx: RequestContext, id: string) {
    const cur = await this.store.get<RetroRow>('m7RetroEntry', id);
    if (!cur) m7Fail('not_found', { entity: 'retro_entry' });
    if (cur.verifiedAt) m7Fail('invalid_transition', { verified: true });
    if (cur.enteredById === ctx.actor.id) m7Fail('second_person_required');
    return write(this.p, ctx, 'm7.continuity.manage', async (tctx) => {
      const next = await this.store.update<RetroRow>(tctx, 'm7RetroEntry', id, {
        verifiedById: ctx.actor.id,
        verifiedAt: this.p.clock.now(),
      });
      await audit(this.p, tctx, {
        action: 'verify_second_person',
        entity: m7Ref('retro_entry', id),
        after: { verifiedById: ctx.actor.id },
      });
      return retroView(next);
    });
  }

  async listRetro(ctx: RequestContext, activationId: string) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    return {
      items: (await this.store.list<RetroRow>('m7RetroEntry', { activationId })).map(retroView),
      nextCursor: null,
    };
  }

  /** `POST /continuity/activations/:id/reconciliation` : toutes les saisies vérifiées. */
  async signReconciliation(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(m7ReconciliationBodySchema, raw);
    const cur = await this.require(id);
    if (!cur.endedAt) m7Fail('invalid_transition', { cause: 'activation_open' });
    const entries = await this.store.list<RetroRow>('m7RetroEntry', { activationId: id });
    const pending = entries.filter((e) => !e.verifiedAt).length;
    if (pending > 0) m7Fail('retro_not_verified', { pending });
    return write(this.p, ctx, 'm7.continuity.manage', async (tctx) => {
      const sig = await signWith(this.p, tctx, body.esign, ['reviewed', 'approved']);
      const next = await this.store.update<ActivationRow>(tctx, 'm7ContinuityActivation', id, {
        reconciliationVersionId: body.reconciliationVersionId,
        reconciliationSignedAt: this.p.clock.now(),
      });
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m7Ref('continuity_activation', id),
        after: {
          reconciliationVersionId: body.reconciliationVersionId,
          entries: entries.length,
          signatureId: sig.id,
        },
      });
      return view(next);
    });
  }

  /** `POST /continuity/tests` : test du plan (`M7_CONTINUITY_TEST` marquée `met` et replanifiée). */
  async recordTest(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7ContinuityTestBodySchema, raw);
    return write(this.p, ctx, 'm7.continuity.manage', async (tctx) => {
      const now = this.p.clock.now();
      const row = await this.store.insert(tctx, 'm7ContinuityTest', {
        id: newId(this.p.clock),
        performedAt: now,
        type: body.type,
        result: body.result,
        reportVersionId: body.reportVersionId ?? null,
      });
      const ref = m7Ref('continuity_test', M7_CONTINUITY_PROGRAM_ID);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('continuity_test', String(row.id)),
        after: { type: body.type, result: body.result },
      });
      if (body.result === 'fail') {
        await this.deviations.openFromSystem(tctx, {
          source: 'continuity',
          description: `Test ${body.type} du plan de continuité en échec`,
          ownerId: ctx.actor.id,
        });
      } else {
        await meetRule(this.p, tctx, ref, 'M7_CONTINUITY_TEST', {
          kind: 'document_signed',
          ref: `continuity_test:${String(row.id)}`,
        });
      }
      await scheduleRule(this.p, tctx, 'M7_CONTINUITY_TEST', ref, now, { owner: { role: 'qa' } });
      return { id: String(row.id) as UUID };
    });
  }

  /** Trousse hors ligne (manifeste daté et haché) ; export audité. */
  async offlineKit(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm7.offline_kit.read');
    const now = this.p.clock.now();
    let openDeadlines = 0;
    try {
      openDeadlines = (await this.p.deadlines.query(ctx, { status: ['open'] }, { limit: 200 }))
        .items.length;
    } catch {
      openDeadlines = 0;
    }
    const sops = (await this.store.list<{ code: string; status: string }>('m7Sop'))
      .filter((s) => KIT_SOPS.includes(s.code))
      .map((s) => s.code)
      .sort();
    const core = {
      generatedAt: iso(now) as IsoInstant,
      forms: [...M7_OFFLINE_FORMS],
      fallbackChannels: [...M7_FALLBACK_CHANNELS],
      worklist: { openDeadlines },
      sopCodes: sops,
    };
    const sha256 = createHash('sha256').update(JSON.stringify(core)).digest('hex');
    const version = `KIT-${core.generatedAt.slice(0, 10)}-${sha256.slice(0, 8)}`;
    this.lastKit = version;
    await write(this.p, ctx, null, (tctx) =>
      audit(this.p, tctx, {
        action: 'export',
        entity: m7Ref('continuity_activation', M7_CONTINUITY_PROGRAM_ID),
        metadata: { kind: 'offline_kit', version, sha256 },
      }),
    );
    return { version, sha256, ...core };
  }
}
