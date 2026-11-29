/**
 * Réunions d'innocuité (lot M2-14 ; M2 §3.3 étape 7 ; REQ-M2-016) :
 *
 * - **ordre du jour généré** : signaux ouverts (détectés à décision), signaux décidés ou clos
 *   depuis la dernière réunion (communication aux intervenants), en retard en tête ;
 * - **réunion** : participants et signaux revus (existants), échéance du cycle
 *   `M2_SAFETY_MEETING_CYCLE` (30 j, interne, à confirmer par SOP) satisfaite par la réunion
 *   suivante, puis replanifiée depuis la réunion ;
 * - **procès-verbal** `TPL-M2-MINUTES` : document à signer `approved` par le pv_head, lié à la
 *   réunion et à chaque signal revu ; la vue indique s'il est signé.
 *
 * @packageDocumentation
 */
import type { JsonValue, Locale, RequestContext, UUID } from '@biovigil/contracts';
import {
  m2SafetyMeetingBodySchema,
  m2SafetyMeetingMinutesBodySchema,
} from '@biovigil/contracts/m2';
import {
  audit,
  easternDate,
  fail,
  m2Ref,
  newId,
  nowIso,
  paginate,
  parseInput,
  write,
  type M2Platform,
} from '../common/platform.js';
import { fillTemplate, loadTemplate, type TiptapNode } from '../reports/merge-fields.js';
import type { M2Rec, SignalRecord } from '../store/model.js';
import type { M2Store } from '../store/store.js';

type MeetingRecord = M2Rec<'meeting'>;

const meetingRef = (id: string) => m2Ref('m2_safety_meeting', id);

/** Plan de signature du procès-verbal (§10 : `approved`). */
export const MINUTES_SIGNATURE_PLAN = [
  { order: 1, meaning: 'approved' as const, assigneeRole: 'pv_head' },
];

const OPEN: readonly string[] = [
  'detected',
  'in_validation',
  'validated',
  'in_assessment',
  'assessed',
  'action_in_progress',
];

const fmt = (iso: string, lang: Locale) =>
  new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', {
    timeZone: 'America/Toronto',
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date(iso));

/** Service des réunions d'innocuité. */
export class SafetyMeetingService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
  ) {}

  private async minutesSigned(ctx: RequestContext, m: MeetingRecord): Promise<boolean | undefined> {
    if (!m.minutesDocumentId) return undefined;
    try {
      const doc = await this.p.documents.get(ctx, m.minutesDocumentId as UUID);
      return doc.currentVersion.status === 'signed' || doc.currentVersion.status === 'approved';
    } catch {
      return undefined;
    }
  }

  private async view(ctx: RequestContext, m: MeetingRecord) {
    const signed = await this.minutesSigned(ctx, m);
    return {
      id: m.id,
      heldAt: m.heldAt,
      attendeeIds: m.attendeeIds,
      signalIds: m.signalIds,
      minutesDocumentId: m.minutesDocumentId,
      ...(signed !== undefined ? { minutesSigned: signed } : {}),
      createdAt: m.createdAt,
      updatedAt: m.createdAt,
    };
  }

  private async meetings(): Promise<MeetingRecord[]> {
    return (await this.store.find('meeting')).sort((a, b) => (a.heldAt < b.heldAt ? -1 : 1));
  }

  async list(ctx: RequestContext, query: unknown = {}) {
    await this.p.authz.assert(ctx, 'm2.meeting.read');
    const q = (query ?? {}) as { cursor?: string; limit?: number };
    const all = (await this.meetings()).reverse();
    const page = paginate(all, q);
    return { ...page, items: await Promise.all(page.items.map((m) => this.view(ctx, m))) };
  }

  /** Ordre du jour généré (signaux à revoir). */
  async agenda(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm2.meeting.read');
    const last = (await this.meetings()).at(-1);
    const since = last?.heldAt;
    const now = nowIso(this.p.clock);
    const items: {
      signalId: string;
      number: string;
      title: string;
      status: SignalRecord['status'];
      priority: SignalRecord['priority'];
      reason: 'open' | 'decided_since_last' | 'closed_since_last' | 'overdue';
    }[] = [];
    for (const s of await this.store.find('signal')) {
      let reason: (typeof items)[number]['reason'] | undefined;
      if (OPEN.includes(s.status)) {
        const overdue = (await this.p.deadlines.listForEntity(m2Ref('m2_signal', s.id))).some(
          (d) => d.status === 'missed' || (d.status === 'open' && d.dueAt < now),
        );
        reason = overdue
          ? 'overdue'
          : s.decidedAt && (!since || s.decidedAt > since)
            ? 'decided_since_last'
            : 'open';
      } else if (s.status === 'closed' && s.closedAt && (!since || s.closedAt > since)) {
        reason = 'closed_since_last';
      }
      if (!reason) continue;
      items.push({
        signalId: s.id,
        number: s.number,
        title: s.title,
        status: s.status,
        priority: s.priority,
        reason,
      });
    }
    const rank = { overdue: 0, decided_since_last: 1, open: 2, closed_since_last: 3 } as const;
    items.sort((a, b) => rank[a.reason] - rank[b.reason] || (a.number < b.number ? -1 : 1));
    const cycle = last
      ? (await this.p.deadlines.listForEntity(meetingRef(last.id))).find(
          (d) => d.rule === 'M2_SAFETY_MEETING_CYCLE',
        )
      : undefined;
    return {
      asOf: now,
      lastMeetingAt: last?.heldAt ?? null,
      nextMeetingDueAt: cycle?.dueAt ?? null,
      items,
    };
  }

  /** `POST /safety-meetings` : réunion tenue ; cycle précédent satisfait, suivant planifié. */
  async create(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2SafetyMeetingBodySchema, body);
    if (input.heldAt > nowIso(this.p.clock)) fail('VALIDATION', 'meeting_in_future', {});
    return write(this.p, ctx, 'm2.meeting.manage', undefined, async (tctx) => {
      for (const id of input.signalIds) {
        const s = await this.store.get('signal', id);
        if (!s || s.deletedAt) fail('NOT_FOUND', 'signal_not_found', { id });
      }
      const previous = (await this.meetings()).at(-1);
      const rec: MeetingRecord = {
        id: newId(this.p.clock),
        heldAt: new Date(input.heldAt).toISOString(),
        attendeeIds: input.attendeeIds,
        signalIds: [...new Set(input.signalIds)],
        minutesDocumentId: input.minutesDocumentId ?? null,
        createdAt: nowIso(this.p.clock),
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'meeting', rec);
      await audit(this.p, tctx, {
        action: 'create',
        entity: meetingRef(rec.id),
        after: {
          heldAt: rec.heldAt,
          attendees: rec.attendeeIds.length,
          signalIds: rec.signalIds,
        } as JsonValue,
      });
      if (previous) {
        for (const d of await this.p.deadlines.listForEntity(meetingRef(previous.id))) {
          if (
            d.rule === 'M2_SAFETY_MEETING_CYCLE' &&
            (d.status === 'open' || d.status === 'missed')
          ) {
            await this.p.deadlines.markMet(tctx, d.id, {
              kind: 'entity_state',
              ref: `m2_safety_meeting:${rec.id}`,
            });
          }
        }
      }
      await this.p.deadlines.schedule(tctx, {
        rule: 'M2_SAFETY_MEETING_CYCLE',
        entity: meetingRef(rec.id),
        day0: easternDate(rec.heldAt),
        day0At: rec.heldAt,
        owner: { role: 'pv_head' },
      });
      // Les signaux revus sont inscrits à la réunion (trace de communication, §3.3 étape 7).
      for (const id of rec.signalIds) {
        await audit(this.p, tctx, {
          action: 'update',
          entity: m2Ref('m2_signal', id),
          after: { reviewedAtMeeting: rec.id },
          reason: 'safety_meeting_review',
        });
      }
      return this.view(tctx, rec);
    });
  }

  /** `POST /safety-meetings/:id/minutes` : procès-verbal à signer, lié aux signaux revus. */
  async createMinutes(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2SafetyMeetingMinutesBodySchema, body);
    const m = await this.store.get('meeting', id);
    if (!m || m.deletedAt) fail('NOT_FOUND', 'meeting_not_found', { id });
    if (m.minutesDocumentId) fail('INVALID_STATE', 'meeting_minutes_exist', { id });
    const lang = input.language;
    const signals = (await Promise.all(m.signalIds.map((s) => this.store.get('signal', s)))).filter(
      (s): s is SignalRecord => !!s,
    );
    const header =
      lang === 'fr'
        ? ['Numéro', 'Titre', 'Statut', 'Priorité']
        : ['Number', 'Title', 'Status', 'Priority'];
    const { content } = fillTemplate(loadTemplate('TPL-M2-MINUTES', lang), {
      'meeting.held_at': `${fmt(m.heldAt, lang)} (America/Toronto)`,
      'meeting.attendees': String(m.attendeeIds.length),
      'meeting.signals': signals.length
        ? {
            table: [header, ...signals.map((s) => [s.number, s.title, s.status, s.priority ?? ''])],
          }
        : null,
      'meeting.decisions': input.decisions,
    });
    return write(this.p, ctx, 'm2.meeting.manage', { entity: meetingRef(id) }, async (tctx) => {
      const doc = await this.p.documents.create(tctx, {
        type: 'report',
        title: `TPL-M2-MINUTES — ${easternDate(m.heldAt)}`,
        module: 'm2',
        language: lang,
        classificationCode: 'PV-M2-MEETINGS',
        links: [
          { entity: meetingRef(id), role: 'subject' },
          ...signals.map((s) => ({ entity: m2Ref('m2_signal', s.id), role: 'reference' as const })),
        ],
        source: { kind: 'generated', tiptapJson: content as TiptapNode as unknown as JsonValue },
        signaturePlanOverride: MINUTES_SIGNATURE_PLAN,
      });
      await this.store.update(tctx, 'meeting', { ...m, minutesDocumentId: doc.id });
      await audit(this.p, tctx, {
        action: 'update',
        entity: meetingRef(id),
        before: { minutesDocumentId: null },
        after: { minutesDocumentId: doc.id },
        reason: 'meeting_minutes_created',
      });
      return { documentId: doc.id };
    });
  }
}
