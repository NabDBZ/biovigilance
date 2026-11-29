/**
 * Avis aux parties prenantes d'une pénurie, d'une cessation ou d'un rappel (REQ-M4-035, « à
 * confirmer ») : par prudence, M4 prévoit un avis à la **RAMQ** (transmis par M6 en mode paquet,
 * courriel, adresse à confirmer : QO-45) et aux **clients** (grossistes et CAG des hôpitaux :
 * tâches de M0 `m4.stakeholder.notify`, aucun envoi réel) pour tout DIN touché. Le mode d'avis
 * des fabricants et l'effet contractuel restent des questions ouvertes ; le comportement est
 * désactivable par la destination (`ramq_supply_notice`).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { m4StakeholderNoticeBodySchema } from '@biovigil/contracts/m4';
import {
  audit,
  m4Fail,
  m4Ref,
  parseM4Input,
  write,
  type M4Platform,
} from '../../common/platform.js';
import { m4Destination } from '../../common/submissions.js';
import type { M4Store } from '../../store/store.js';

/** Permission par type de dossier. */
const PERMISSION = {
  shortage: 'm4.shortage.manage',
  discontinuation: 'm4.discontinuation.manage',
  recall: 'm4.recall.communicate',
} as const;

const TABLE = {
  shortage: 'm4Shortage',
  discontinuation: 'm4Discontinuation',
  recall: 'm4Recall',
} as const;

/** Destinataires « clients » (tâches ; aucun envoi réel). */
export const M4_STAKEHOLDER_AUDIENCES = ['wholesalers', 'cag_hospitals'] as const;

/** Service des avis aux parties prenantes. */
export class StakeholderNoticeService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
  ) {}

  /** `POST /stakeholder-notices` : avis RAMQ (M6) et tâches d'avis aux clients (idempotent). */
  async notify(ctx: RequestContext, raw: unknown) {
    const b = parseM4Input(m4StakeholderNoticeBodySchema, raw);
    const entity = m4Ref(b.entityType, b.entityId as UUID);
    await this.p.authz.assert(ctx, PERMISSION[b.entityType], { entity });
    const row = await this.store.get(TABLE[b.entityType], b.entityId as UUID);
    if (!row) m4Fail('M4_NOT_FOUND', { table: TABLE[b.entityType], id: b.entityId });
    const dest = m4Destination('ramq_supply_notice');
    const ramq = dest.enabled
      ? await this.p.submissions.request({
          sourceModule: 'm4',
          sourceRef: `m4:${b.entityType}:${b.entityId}:ramq_notice`,
          sourceEntity: entity,
          authority: dest.authority,
          ...(dest.channel ? { channelHint: dest.channel } : {}),
          documentVersionIds: [b.documentVersionId as UUID],
        })
      : undefined;
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const tasks: UUID[] = [];
      if (!ramq?.replayed) {
        for (const audience of M4_STAKEHOLDER_AUDIENCES) {
          const t = await this.p.tasks.create(tctx, {
            type: 'm4.stakeholder.notify',
            entity,
            titleParams: { audience },
            assigneeRole: 'regulatory_affairs',
            priority: 'high',
          });
          tasks.push(t.id as UUID);
        }
      }
      await audit(this.p, tctx, {
        action: 'submit',
        entity,
        after: {
          ramqSubmissionId: ramq?.submissionId ?? null,
          audiences: [...M4_STAKEHOLDER_AUDIENCES],
          openQuestion: dest.openQuestion ?? null,
        },
        reason: 'avis aux parties prenantes (REQ-M4-035, prudence)',
      });
      return {
        ramqSubmissionId: ramq?.submissionId ?? null,
        replayed: ramq?.replayed ?? false,
        taskIds: tasks,
      };
    });
  }
}
