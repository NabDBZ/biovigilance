/**
 * Réception des signalements (lot M1-15 ; REQ-M1-034, REQ-M1-005, REQ-M1-032) : formulaire
 * interne ouvert à tout employé, saisie d'un appel téléphonique, saisie d'un courriel. Chaque
 * réception crée un `IcsrIntake` par `IntakeService.create` (numéro `BIO-INT-AAAA-NNNNNN`, texte
 * libre **chiffré**, audit `create`, `icsr.intake.received` par l'outbox) et ajoute un audit
 * `import` décrivant le canal (indices des 4 critères, saisie a posteriori, nombre de pièces
 * jointes ; aucune PII), dans la même transaction.
 *
 * Un employé (rôle de base `employee`) reçoit seulement un accusé `{id, intakeNumber}` : il ne
 * peut ni lire la boîte de réception ni le cas ensuite (`m1.intake.read`, `m1.case.read` lui sont
 * refusés), et ne peut déclarer que par le formulaire interne (canal `web_form`).
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import { intakeCreateDtoSchema } from '@biovigil/contracts/m1';
import {
  audit,
  fail,
  m1Ref,
  nowIso,
  parseInput,
  write,
  type M1Platform,
} from '../common/platform.js';
import { toMs } from '../common/time.js';
import type { IntakeService, IntakeSubmitInput } from '../validity/intake.service.js';
import {
  composeSummary,
  criteriaHints,
  emailIntakeSchema,
  internalAeFormSchema,
  phoneIntakeSchema,
  type EmailIntake,
  type InternalAeForm,
  type PhoneIntake,
} from './forms.js';

/** Accusé de réception (l'employé ne voit pas le cas ensuite). */
export interface IntakeAck {
  id: UUID;
  intakeNumber: string;
}

/** Saisie a posteriori : écart (minutes) au-delà duquel la saisie est signalée en audit. */
export const LATE_ENTRY_MINUTES = 60;

/** Service de réception (formulaire, téléphone, courriel saisi). */
export class IntakeReceptionService {
  constructor(
    private readonly p: M1Platform,
    private readonly intakes: IntakeService,
  ) {}

  /**
   * `POST /intakes` (`IntakeCreateDto`) : un acteur sans droit d'import (employé, qa…) ne peut
   * déclarer que par le formulaire web, sans champs de partenaire ni nature sollicitée.
   */
  async submitDto(ctx: RequestContext, raw: unknown): Promise<IntakeAck> {
    const dto = parseInput(intakeCreateDtoSchema, raw);
    const pv = await this.p.authz.can(ctx, 'm1.intake.import');
    if (
      !pv &&
      (dto.channel !== 'web_form' ||
        dto.awarenessPartyOrgId ||
        dto.partnerReceivedAt ||
        dto.externalRef ||
        dto.externalRefType ||
        (dto.sourceNature && dto.sourceNature !== 'unsolicited'))
    ) {
      fail('FORBIDDEN', 'intake_channel_not_allowed', { channel: dto.channel });
    }
    return this.receive(ctx, 'm1.intake.submit', dto, { form: 'intake_dto' });
  }

  /** `POST /intakes/internal-form` : formulaire interne d'EI (tout employé, REQ-M1-034). */
  async submitInternalForm(ctx: RequestContext, raw: unknown): Promise<IntakeAck> {
    const f: InternalAeForm = parseInput(internalAeFormSchema, raw);
    return this.receive(
      ctx,
      'm1.intake.submit',
      {
        channel: 'web_form',
        receivedAt: f.awareAt,
        summaryFree: composeSummary('internal_ae_form', {
          ...f,
          extra: [{ label: 'additional_info', text: f.additionalInfo }],
        }),
        attachmentIds: f.attachmentIds,
      },
      { form: 'internal_ae_form', criteriaHints: { ...criteriaHints(f) } },
    );
  }

  /** `POST /intakes/phone` : saisie d'un appel (pv_specialist ; date réelle de l'appel). */
  async recordPhoneCall(ctx: RequestContext, raw: unknown): Promise<IntakeAck> {
    const f: PhoneIntake = parseInput(phoneIntakeSchema, raw);
    const lateMinutes = Math.floor((toMs(nowIso(this.p.clock)) - toMs(f.callReceivedAt)) / 60_000);
    return this.receive(
      ctx,
      'm1.intake.import',
      {
        channel: 'phone',
        receivedAt: f.callReceivedAt,
        summaryFree: composeSummary('phone_call', {
          reporter: f.caller,
          patient: f.patient,
          products: f.products,
          event: f.event,
          extra: [{ label: 'notes', text: f.notes }],
        }),
        attachmentIds: f.recordingAttachmentId ? [f.recordingAttachmentId] : [],
      },
      {
        form: 'phone_call',
        criteriaHints: { ...criteriaHints({ ...f, reporter: f.caller }) },
        fromPaperForm: f.fromPaperForm,
        lateEntry: lateMinutes > LATE_ENTRY_MINUTES,
        entryDelayMinutes: Math.max(0, lateMinutes),
        recording: Boolean(f.recordingAttachmentId),
      },
    );
  }

  /** `POST /intakes/email` : saisie d'un courriel reçu hors de la boîte PV (pv_specialist). */
  async recordEmail(ctx: RequestContext, raw: unknown): Promise<IntakeAck> {
    const f: EmailIntake = parseInput(emailIntakeSchema, raw);
    return this.receive(
      ctx,
      'm1.intake.import',
      {
        channel: 'email',
        receivedAt: f.emailReceivedAt,
        summaryFree: emailSummary(f.from, f.subject, f.body),
        attachmentIds: [...(f.rawAttachmentId ? [f.rawAttachmentId] : []), ...f.attachmentIds],
      },
      { form: 'email_manual', attachmentCount: f.attachmentIds.length },
    );
  }

  /** Crée l'intake et l'audit de canal dans une transaction (permission vérifiée avant). */
  private receive(
    ctx: RequestContext,
    permission: 'm1.intake.submit' | 'm1.intake.import',
    input: IntakeSubmitInput,
    details: Record<string, JsonValue>,
  ): Promise<IntakeAck> {
    return write(this.p, ctx, permission, undefined, (tctx) =>
      this.createWithDetails(tctx, input, details),
    );
  }

  /** Création dans une transaction ouverte (relève de la boîte courriel). */
  async createWithDetails(
    tctx: TxRequestContext,
    input: IntakeSubmitInput,
    details: Record<string, JsonValue>,
  ): Promise<IntakeAck> {
    const ack = await this.intakes.create(tctx, input);
    await audit(this.p, tctx, {
      action: 'import',
      entity: m1Ref('icsr_intake', ack.id),
      reason: `intake_channel:${input.channel}`,
      metadata: {
        channel: input.channel,
        receivedAt: input.receivedAt,
        attachments: input.attachmentIds?.length ?? 0,
        ...details,
      },
    });
    return ack;
  }
}

/** Texte libre initial d'un courriel (PII, chiffré ensuite). */
export function emailSummary(from: string, subject: string | undefined, body: string): string {
  return ['[email]', `from: ${from}`, ...(subject ? [`subject: ${subject}`] : []), '', body].join(
    '\n',
  );
}
