/**
 * Génération, envoi, ACK et rapprochement (lot M1-27 ; §3.1 étapes 12 à 14, §3.4 ; INT-02,
 * INT-03, INT-04).
 *
 * 1. {@link IcsrSubmissionService.generate} : version verrouillée et déclarable → modèle canonique
 *    (`caseToIcsr`) → `buildHcMessage` de `@biovigil/e2b` (profil Santé Canada, `HC_CV_FORMAT`
 *    = R2 par défaut, QO-01) → validation (XSD pour R3, règles ICH et Santé Canada) → message
 *    `valid` (XML déposé en WORM) ou `validation_failed` (aucun XML).
 * 2. {@link IcsrSubmissionService.submit} : signature `submitted` du `pv_head` sur l'instantané du
 *    message (une seule par `Submission`, INT-04), puis `POST /api/v1/m6/submissions` par le compte
 *    de service de M1 (INT-02, idempotent sur `icsr-message:<id>`), avec l'échéance de 15 jours.
 * 3. {@link IcsrSubmissionService.onTransmissionSent} (`submission.transmission.sent`) : cas
 *    `submitted`, `icsr.case.submitted`, échéance d'ACK attendu.
 * 4. {@link IcsrSubmissionService.onE2bAck} (`submission.e2b.ack_received`) : ACK lu et rapproché
 *    (`reconcileAck`) ; AA/CA → `deadlines.markMet` avec `metAt = hcOfficialReceiptAt` (INT-03),
 *    cas `acknowledged` ; AE/AR/CR → tâche critique `pv_head`, échéance de nouvel envoi plafonnée
 *    par l'échéance d'origine, cas `submission_rejected` (l'échéance reste ouverte).
 *
 * Les abonnements sont idempotents (livraison au moins une fois).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import {
  BiovigilError,
  type EsignProof,
  type IsoInstant,
  type RequestContext,
  type SignatureChallenge,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  icsrCaseSubmitted,
  icsrCaseNullified,
  icsrMessageAcknowledged,
  icsrMessageGenerated,
  icsrMessageRejected,
  icsrMessageSubmissionRequested,
  icsrMessageValidated,
  icsrMessageValidationFailed,
} from '@biovigil/contracts/m1';
import type {
  AckBatchCode,
  AckMessageCode,
  Destination,
  MessageView,
} from '@biovigil/contracts/m1';
import {
  DEFAULT_HC_PROFILE,
  buildHcMessage,
  parseAck,
  reconcileAck,
  toHl7Ts,
  type Ack,
  type AckOutcome,
  type HcProfileConfig,
  type ValidationReport,
  type XsdProvider,
} from '@biovigil/e2b';
import {
  audit,
  fail,
  m1Ref,
  newId,
  nowIso,
  publish,
  write,
  type M1Platform,
} from '../common/platform.js';
import type { CaseService } from '../cases/case.service.js';
import { signedTargetHash, toCanonicalValue } from '../cases/snapshot.js';
import type { M1DeadlineScheduler } from '../deadlines/m1-deadlines.service.js';
import { HC_15D_RULES } from '../deadlines/m1-deadlines.service.js';
import { caseToIcsr, type SenderInfo } from './e2b-mapper.js';
import type {
  AckRecord,
  IcsrMessageRepository,
  MessageRecord,
  RuleResult,
} from './message-store.js';
import type { AckFileReader, M6SubmissionClient, MessageDocumentSink } from './ports.js';

/** Tâche critique après un ACK AE/AR/CR. */
export const ACK_REJECTED_TASK_TYPE = 'm1.message_ack_rejected';
/** Tâche critique après un échec de transport définitif. */
export const TRANSMISSION_FAILED_TASK_TYPE = 'm1.transmission_failed';

/** Options de l'orchestration. */
export interface M1SubmissionOptions {
  /** Profil Santé Canada (`HC_CV_FORMAT`, identifiants N.1.3/N.1.4, minimisation). */
  hcProfile?: HcProfileConfig;
  /** XSD ICH (R3) ; en bac à sable, la XSD de test de `@biovigil/e2b`. */
  xsd?: XsdProvider;
  /** Validation DTD de R2 (absente : avertissement `R2-DTD-NOT-VALIDATED`). */
  r2Validator?: (xml: string) => Promise<ValidationReport>;
  sender?: SenderInfo;
}

/** Dépendances propres à l'orchestration (au-delà de la plateforme de M1). */
export interface M1SubmissionDeps {
  messages: IcsrMessageRepository;
  m6: M6SubmissionClient;
  documents: MessageDocumentSink;
  ackFiles: AckFileReader;
  options?: M1SubmissionOptions;
}

/** Statuts d'un message qui en autorisent un nouveau (le précédent devient `superseded`). */
const REPLACEABLE = ['generated', 'validation_failed', 'valid', 'ack_error', 'ack_rejected'];

const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** Orchestration de la soumission E2B. */
export class IcsrSubmissionService {
  private readonly hc: HcProfileConfig;
  private readonly sender: SenderInfo;

  constructor(
    private readonly p: M1Platform,
    private readonly cases: CaseService,
    private readonly scheduler: M1DeadlineScheduler,
    private readonly deps: M1SubmissionDeps,
  ) {
    this.hc = deps.options?.hcProfile ?? DEFAULT_HC_PROFILE;
    this.sender = deps.options?.sender ?? {
      organisation: 'Biomed',
      department: 'Pharmacovigilance',
      country: 'CA',
    };
  }

  // ───────────────────────────── Lecture ─────────────────────────────

  async requireMessage(id: UUID): Promise<MessageRecord> {
    const m = await this.deps.messages.getMessage(id);
    if (!m) fail('NOT_FOUND', 'message_not_found', { messageId: id });
    return m;
  }

  /** `GET /messages/{id}`. */
  async view(ctx: RequestContext, id: UUID): Promise<MessageView> {
    await this.p.authz.assert(ctx, 'm1.message.read');
    return this.toView(await this.requireMessage(id));
  }

  /** Messages d'un cas (fiche du cas). */
  async listForCase(ctx: RequestContext, caseId: UUID): Promise<MessageView[]> {
    await this.p.authz.assert(ctx, 'm1.message.read');
    return Promise.all((await this.deps.messages.listForCase(caseId)).map((m) => this.toView(m)));
  }

  /** Tous les messages (suivi des ACK, §9.8), les plus récents d'abord. */
  async list(
    ctx: RequestContext,
    filter: { status?: readonly string[]; limit?: number } = {},
  ): Promise<MessageView[]> {
    await this.p.authz.assert(ctx, 'm1.message.read');
    const out: MessageView[] = [];
    for (const m of await this.deps.messages.listMessages(filter)) out.push(await this.toView(m));
    return out;
  }

  private async toView(m: MessageRecord): Promise<MessageView> {
    const c = await this.cases.requireCase(m.caseId);
    const acks = await this.deps.messages.listAcks(m.id);
    return {
      id: m.id,
      caseId: m.caseId,
      caseNumber: c.caseNumber,
      versionNo: m.versionNo,
      destination: m.destination,
      ...(m.partnerId ? { partnerId: m.partnerId } : {}),
      format: m.format,
      profile: m.profile,
      batchNumber: m.batchNumber,
      messageNumber: m.messageNumber,
      senderId: m.senderId,
      receiverId: m.receiverId,
      reportKind: m.reportKind,
      ...(m.xmlAttachmentId ? { xmlAttachmentId: m.xmlAttachmentId } : {}),
      ...(m.xmlSha256 ? { xmlSha256: m.xmlSha256 } : {}),
      ...(m.xsdValid !== undefined ? { xsdValid: m.xsdValid } : {}),
      ruleResults: m.ruleResults,
      errorCount: m.ruleResults.filter((r) => r.severity === 'error').length,
      status: m.status,
      ...(m.submissionSignatureId ? { submissionSignatureId: m.submissionSignatureId } : {}),
      ...(m.submissionId ? { submissionId: m.submissionId } : {}),
      ...(m.sentAt ? { sentAt: m.sentAt } : {}),
      ...(m.supersededById ? { supersededById: m.supersededById } : {}),
      generatedById: m.generatedById,
      generatedAt: m.generatedAt,
      acks: acks.map((a) => ({
        id: a.id,
        receivedAt: a.receivedAt,
        batchCode: a.batchCode,
        ...(a.messageCode ? { messageCode: a.messageCode } : {}),
        ...(a.receiverLocalNo ? { receiverLocalNo: a.receiverLocalNo } : {}),
        errorCount: a.errors.length,
        reconciled: a.reconciled,
        ackAttachmentId: a.ackAttachmentId,
      })),
    };
  }

  // ───────────────────────────── Génération ─────────────────────────────

  /** `POST /cases/{id}/versions/{v}/messages` : génère et valide le message E2B. */
  async generate(
    ctx: RequestContext,
    caseId: UUID,
    versionNo: number,
    input: { destination: Destination },
  ): Promise<MessageView> {
    await this.p.authz.assert(ctx, 'm1.message.generate', { entity: m1Ref('icsr_case', caseId) });
    if (input.destination !== 'HC_CV')
      fail('VALIDATION', 'destination_not_supported', { destination: input.destination });
    const st = await this.cases.state(caseId, versionNo);
    if (!st.version.lockedAt) fail('INVALID_STATE', 'version_not_locked', { versionNo });
    // Annulation (lot M1-28) : la version `nullification` se génère en `nullification_pending`,
    // la décision de déclaration étant celle du cas déjà soumis.
    const nullification = st.version.kind === 'nullification';
    const allowed = nullification
      ? ['nullification_pending']
      : ['submission_pending', 'submission_rejected'];
    if (!allowed.includes(st.case.status)) {
      fail('INVALID_STATE', 'case_not_submission_pending', { status: st.case.status });
    }
    if (
      !nullification &&
      !st.sections.decisions.some((d) => d.required && d.destination === 'HC_CV')
    ) {
      fail('INVALID_STATE', 'not_reportable');
    }
    const previous = (await this.deps.messages.listForCase(caseId)).filter(
      (m) =>
        !m.supersededById &&
        m.destination === 'HC_CV' &&
        (m.reportKind === 'nullification') === nullification,
    );
    const blocking = previous.find((m) => !REPLACEABLE.includes(m.status));
    if (blocking)
      fail('INVALID_STATE', 'message_in_flight', {
        messageId: blocking.id,
        status: blocking.status,
      });

    const id = newId(this.p.clock);
    const now = this.p.clock.now();
    const hex = id.replace(/-/g, '');
    const batchNumber = `BIO-E2B-${hex.slice(0, 12)}${hex.slice(-8)}`.toUpperCase();
    const messageNumber = `${st.case.safetyReportId}-V${versionNo}-${hex.slice(-8).toUpperCase()}`;
    const result = await buildHcMessage(
      {
        icsr: caseToIcsr(st.case, st.version, st.sections, this.sender),
        batchNumber,
        messageNumber,
        generatedAt: toHl7Ts(now),
      },
      this.hc,
      {
        ...(this.deps.options?.xsd ? { xsd: this.deps.options.xsd } : {}),
        ...(this.deps.options?.r2Validator ? { r2Validator: this.deps.options.r2Validator } : {}),
      },
    );
    const ruleResults: RuleResult[] = result.report.issues.map((i) => ({
      ruleId: i.ruleId,
      severity: i.severity,
      path: i.path,
      message: i.message.slice(0, 500),
    }));
    const valid = Boolean(result.xml) && result.report.valid;
    const deposited =
      valid && result.xml
        ? await this.deps.documents.deposit(ctx, {
            bytes: new TextEncoder().encode(result.xml),
            filename: `${batchNumber}.xml`,
            title: `E2B ${result.format} ${st.case.caseNumber} v${versionNo}`,
            messageId: id,
          })
        : undefined;
    const rec: MessageRecord = {
      id,
      caseId,
      caseVersionId: st.version.id,
      versionNo,
      destination: 'HC_CV',
      format: result.format,
      profile: result.profile,
      batchNumber,
      messageNumber,
      safetyReportId: st.case.safetyReportId,
      senderId: this.hc.HC_CV_SENDER_ID ?? 'UNCONFIGURED',
      receiverId: this.hc.HC_CV_RECEIVER_ID ?? 'UNCONFIGURED',
      reportKind: st.version.kind,
      ...(deposited
        ? {
            xmlAttachmentId: deposited.attachmentId,
            documentVersionId: deposited.documentVersionId,
            xmlSha256: deposited.sha256,
          }
        : {}),
      ...(result.format === 'R3' ? { xsdValid: valid } : {}),
      ruleResults,
      status: valid ? 'valid' : 'validation_failed',
      generatedById: ctx.actor.id,
      generatedAt: now.toISOString(),
    };
    return write(this.p, ctx, null, undefined, async (tctx) => {
      await this.deps.messages.insertMessage(tctx, rec);
      for (const prev of previous) {
        await this.deps.messages.updateMessage(tctx, {
          ...prev,
          status: 'superseded',
          supersededById: id,
        });
      }
      const errorCount = ruleResults.filter((r) => r.severity === 'error').length;
      await audit(this.p, tctx, {
        action: 'create',
        entity: m1Ref('icsr_e2b_message', id),
        after: {
          caseId,
          versionNo,
          format: rec.format,
          profile: rec.profile,
          batchNumber,
          messageNumber,
          status: rec.status,
          xmlSha256: rec.xmlSha256 ?? null,
          errorCount,
          ruleIds: ruleResults.map((r) => r.ruleId),
          superseded: previous.map((m) => m.id),
        },
      });
      const payload = {
        messageId: id,
        caseId,
        format: rec.format,
        profile: rec.profile,
        errorCount,
      };
      await publish(this.p, tctx, icsrMessageGenerated, payload);
      await publish(
        this.p,
        tctx,
        valid ? icsrMessageValidated : icsrMessageValidationFailed,
        payload,
      );
      return this.toView(rec);
    });
  }

  // ───────────────────────────── Signature et envoi ─────────────────────────────

  private submitSnapshot(m: MessageRecord) {
    return toCanonicalValue({
      messageId: m.id,
      caseId: m.caseId,
      versionNo: m.versionNo,
      destination: m.destination,
      format: m.format,
      profile: m.profile,
      batchNumber: m.batchNumber,
      messageNumber: m.messageNumber,
      safetyReportId: m.safetyReportId,
      xmlSha256: m.xmlSha256 ?? null,
    });
  }

  /** `POST /messages/{id}/sign-challenge` : défi `submitted` sur l'instantané du message. */
  async submitChallenge(ctx: RequestContext, messageId: UUID): Promise<SignatureChallenge> {
    const m = await this.requireMessage(messageId);
    await this.p.authz.assert(ctx, 'm1.message.submit', { entity: m1Ref('icsr_case', m.caseId) });
    if (m.status !== 'valid') fail('INVALID_STATE', 'message_not_valid', { status: m.status });
    return this.p.esign.createChallenge(ctx, {
      target: {
        kind: 'entity_snapshot',
        entity: m1Ref('icsr_e2b_message', m.id),
        snapshot: this.submitSnapshot(m),
      },
      meaning: 'submitted',
    });
  }

  /**
   * `POST /messages/{id}/submit` : signature `submitted` (INT-04) puis demande de soumission à
   * M6 (INT-02). Si l'appel à M6 échoue, le message reste `approved_for_submission` et
   * {@link resubmit} rejoue la demande (idempotente côté M6).
   */
  async submit(
    ctx: RequestContext,
    messageId: UUID,
    input: { esign: EsignProof },
  ): Promise<{ submissionId: UUID; signatureId: UUID; deadlineId?: UUID }> {
    const m0 = await this.requireMessage(messageId);
    const entity = m1Ref('icsr_e2b_message', m0.id);
    await write(
      this.p,
      ctx,
      'm1.message.submit',
      { entity: m1Ref('icsr_case', m0.caseId) },
      async (tctx) => {
        const m = await this.requireMessage(messageId);
        if (m.status !== 'valid') fail('INVALID_STATE', 'message_not_valid', { status: m.status });
        const signature = await this.p.esign.sign(tctx, {
          challengeId: input.esign.challengeId,
          idToken: input.esign.idToken,
        });
        if (signature.meaning !== 'submitted') fail('VALIDATION', 'signature_meaning_mismatch');
        if (signature.signedHash !== signedTargetHash(entity, this.submitSnapshot(m))) {
          throw new BiovigilError('HASH_MISMATCH', 'm1.errors.message_changed', { messageId });
        }
        await this.deps.messages.updateMessage(tctx, {
          ...m,
          status: 'approved_for_submission',
          submissionSignatureId: signature.id,
        });
        await audit(this.p, tctx, {
          action: 'status_change',
          entity,
          before: { status: m.status },
          after: { status: 'approved_for_submission', submissionSignatureId: signature.id },
          reason: 'submitted',
        });
      },
    );
    return this.resubmit(ctx, messageId);
  }

  /** Demande (ou rejoue) la soumission d'un message signé à M6 (`POST /api/v1/m6/submissions`). */
  async resubmit(
    ctx: RequestContext,
    messageId: UUID,
  ): Promise<{ submissionId: UUID; signatureId: UUID; deadlineId?: UUID }> {
    await this.p.authz.assert(ctx, 'm1.message.submit');
    const m = await this.requireMessage(messageId);
    if (m.status !== 'approved_for_submission' && m.status !== 'queued') {
      fail('INVALID_STATE', 'message_not_signed', { status: m.status });
    }
    if (!m.submissionSignatureId || !m.documentVersionId)
      fail('INVALID_STATE', 'message_not_signed');
    const deadline = (await this.scheduler.openHcDeadlines(m.caseId)).sort((a, b) =>
      a.dueAt.localeCompare(b.dueAt),
    )[0];
    const res = await this.deps.m6.create({
      sourceModule: 'm1',
      sourceRef: `icsr-message:${m.id}`,
      sourceEntity: m1Ref('icsr_e2b_message', m.id),
      authority: 'HC_CV',
      channelHint: 'CVP_AS2',
      documentVersionIds: [m.documentVersionId],
      ...(deadline ? { deadlineId: deadline.id } : {}),
      icsrMessageId: m.id,
      submittedSignatureId: m.submissionSignatureId,
    });
    const submissionId = res.body.submission.id as UUID;
    if (m.status === 'approved_for_submission') {
      await this.p.transactions.run(ctx, async (tctx) => {
        const cur = await this.requireMessage(messageId);
        if (cur.status !== 'approved_for_submission') return;
        await this.deps.messages.updateMessage(tctx, {
          ...cur,
          status: 'queued',
          submissionId,
          ...(deadline ? { deadlineId: deadline.id } : {}),
        });
        await audit(this.p, tctx, {
          action: 'submit',
          entity: m1Ref('icsr_e2b_message', m.id),
          before: { status: cur.status },
          after: {
            status: 'queued',
            submissionId,
            deliveryMode: res.body.deliveryMode,
            deadlineId: deadline?.id ?? null,
          },
        });
        await publish(this.p, tctx, icsrMessageSubmissionRequested, {
          messageId: m.id,
          caseId: m.caseId,
          destination: m.destination,
          attachmentId: m.xmlAttachmentId as UUID,
          sha256: m.xmlSha256 as string,
          submissionId,
        });
      });
    }
    // Bac à sable : canal CVP vers le simulateur (aucune transmission réelle).
    if (this.deps.m6.sendSandbox && m.status === 'approved_for_submission') {
      await this.deps.m6.sendSandbox(submissionId);
    }
    return {
      submissionId,
      signatureId: m.submissionSignatureId,
      ...(deadline ? { deadlineId: deadline.id } : {}),
    };
  }

  // ───────────────────────────── Abonnements (M6 → M1) ─────────────────────────────

  /** `submission.transmission.sent` : M6 confirme l'envoi (cas `submitted`). Idempotent. */
  async onTransmissionSent(
    ctx: RequestContext,
    payload: { submissionId: UUID; sentAt?: IsoInstant },
  ): Promise<boolean> {
    const m = await this.deps.messages.findBySubmission(payload.submissionId);
    if (!m || m.status !== 'queued') return false;
    const sentAt = payload.sentAt ?? nowIso(this.p.clock);
    await this.p.transactions.run(ctx, async (tctx) => this.markSent(tctx, m, sentAt));
    return true;
  }

  private async markSent(
    tctx: TxRequestContext,
    m: MessageRecord,
    sentAt: IsoInstant,
  ): Promise<void> {
    await this.deps.messages.updateMessage(tctx, { ...m, status: 'sent', sentAt });
    const st = await this.cases.state(m.caseId);
    if (st.case.status === 'submission_pending') {
      await this.cases.applySystemTransition(
        tctx,
        m.caseId,
        'submitted',
        'M6 : transmission envoyée',
      );
    }
    const deadline = m.deadlineId
      ? (await this.p.deadlines.listForEntity(m1Ref('icsr_case', m.caseId))).find(
          (d) => d.id === m.deadlineId,
        )
      : undefined;
    await this.scheduler.scheduleAckExpected(tctx, m.caseId, sentAt);
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: m1Ref('icsr_e2b_message', m.id),
      before: { status: m.status },
      after: { status: 'sent', sentAt },
    });
    if (deadline && m.submissionId) {
      await publish(this.p, tctx, icsrCaseSubmitted, {
        caseId: m.caseId,
        versionNo: m.versionNo,
        messageId: m.id,
        submissionId: m.submissionId,
        sentAt,
        ruleCode: deadline.rule,
        dueAt: deadline.dueAt,
      });
    }
  }

  /** `submission.transmission.failed` : tâche critique (le message reste en file chez M6). */
  async onTransmissionFailed(
    ctx: RequestContext,
    payload: { submissionId: UUID; errorCode?: string },
  ): Promise<boolean> {
    const m = await this.deps.messages.findBySubmission(payload.submissionId);
    if (!m) return false;
    await this.p.transactions.run(ctx, async (tctx) => {
      await this.p.tasks.create(tctx, {
        type: TRANSMISSION_FAILED_TASK_TYPE,
        entity: m1Ref('icsr_case', m.caseId),
        titleParams: { messageNumber: m.messageNumber, errorCode: payload.errorCode ?? 'unknown' },
        assigneeRole: 'pv_head',
        priority: 'critical',
      });
    });
    return true;
  }

  /**
   * `submission.e2b.ack_received` : lecture de l'ACK déposé par M6, rapprochement (lot, message,
   * C.1.1), preuve et échéance (INT-03). Idempotent sur le fichier d'ACK.
   */
  async onE2bAck(
    ctx: RequestContext,
    payload: {
      submissionId: UUID;
      icsrMessageId: UUID;
      ackCode: string;
      ackFileId: UUID;
      ackId?: UUID;
      hcOfficialReceiptAt?: IsoInstant;
    },
  ): Promise<AckRecord | undefined> {
    const m = await this.deps.messages.getMessage(payload.icsrMessageId);
    if (!m) return undefined;
    const existing = await this.deps.messages.findAckByFile(payload.ackFileId);
    if (existing) return existing;
    const now = nowIso(this.p.clock);
    const ackId = newId(this.p.clock);
    const ack = await this.readAck(ctx, {
      fileId: payload.ackFileId,
      ...(payload.ackId ? { ackId: payload.ackId } : {}),
    });
    const batchCode = (ack?.batchCode ?? payload.ackCode) as AckBatchCode;
    let outcome: AckOutcome;
    let entry: { messageNumber: string; code: AckMessageCode } | undefined;
    let ackRec: AckRecord;
    if (ack) {
      // ACK lisible (fichier XML) : rapprochement lot, message et C.1.1 par `@biovigil/e2b`.
      const rec = reconcileAck(ack, [m]);
      const line = rec.lines[0];
      outcome = line?.outcome ?? 'ack_error';
      const e = ack.messages.find(
        (x) => x.messageNumber === m.messageNumber || x.safetyReportId === m.safetyReportId,
      );
      entry = e ? { messageNumber: e.messageNumber, code: e.code } : undefined;
      ackRec = {
        id: ackId,
        messageId: m.id,
        ackAttachmentId: payload.ackFileId,
        receivedAt: now,
        ackBatchRef: ack.ackedBatchNumber,
        ...(entry ? { ackMessageRef: entry.messageNumber, messageCode: entry.code } : {}),
        batchCode,
        ...(line?.localReportNumber ? { receiverLocalNo: line.localReportNumber } : {}),
        errors: line?.errorText ? ['ACK_ERROR_TEXT'] : [],
        reconciled: !rec.orphanAck,
        ...(payload.hcOfficialReceiptAt
          ? { hcOfficialReceiptAt: payload.hcOfficialReceiptAt }
          : {}),
      };
    } else {
      // Fichier conservé chiffré (AS2) : l'ACK a été analysé et rapproché par M6 (N.1.2 →
      // transmission → `icsrMessageId`) ; M1 retient le code transmis (valeur prudente : tout
      // code autre que AA est un rejet).
      outcome =
        batchCode === 'AA' ? 'ack_accepted' : batchCode === 'AR' ? 'ack_rejected' : 'ack_error';
      ackRec = {
        id: ackId,
        messageId: m.id,
        ackAttachmentId: payload.ackFileId,
        receivedAt: now,
        ackBatchRef: m.batchNumber,
        batchCode,
        errors: batchCode === 'AA' ? [] : [`E2B_${batchCode}`],
        reconciled: true,
        ...(payload.hcOfficialReceiptAt
          ? { hcOfficialReceiptAt: payload.hcOfficialReceiptAt }
          : {}),
      };
    }
    await this.p.transactions.run(ctx, async (tctx) => {
      let cur = (await this.deps.messages.getMessage(m.id)) as MessageRecord;
      if (cur.status === 'queued') {
        // ACK reçu avant le traitement de `submission.transmission.sent` (ordre non garanti).
        await this.markSent(tctx, cur, payload.hcOfficialReceiptAt ?? now);
        cur = (await this.deps.messages.getMessage(m.id)) as MessageRecord;
      }
      await this.deps.messages.insertAck(tctx, ackRec);
      await this.deps.messages.updateMessage(tctx, { ...cur, status: outcome });
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m1Ref('icsr_e2b_message', m.id),
        before: { status: cur.status },
        after: {
          status: outcome,
          ackId,
          batchCode: batchCode,
          messageCode: entry?.code ?? null,
          reconciled: ackRec.reconciled,
          hcOfficialReceiptAt: payload.hcOfficialReceiptAt ?? null,
        },
      });
      const open = await this.p.deadlines.listForEntity(m1Ref('icsr_case', m.caseId));
      const ackExpected = open.filter(
        (d) => d.status === 'open' && d.rule === 'M1_HC_ACK_EXPECTED_2BD',
      );
      const caseSt = await this.cases.state(m.caseId);
      if (outcome === 'ack_accepted') {
        // INT-03 : metAt = réception officielle par Santé Canada (à défaut, l'envoi prouvé).
        const metAt = payload.hcOfficialReceiptAt ?? cur.sentAt ?? now;
        const target = open.find((d) => d.id === cur.deadlineId && d.status === 'open');
        if (target) {
          await this.scheduler.markAcknowledged(tctx, target.id, `icsr_e2b_ack:${ackId}`, metAt);
        }
        for (const d of ackExpected) {
          await this.scheduler.markAcknowledged(tctx, d.id, `icsr_e2b_ack:${ackId}`, now);
        }
        if (caseSt.case.status === 'submitted') {
          await this.cases.applySystemTransition(
            tctx,
            m.caseId,
            'acknowledged',
            `ACK ${batchCode}`,
          );
        }
        if (caseSt.case.status === 'nullification_pending' && m.reportKind === 'nullification') {
          await this.cases.applySystemTransition(
            tctx,
            m.caseId,
            'nullified',
            `ACK ${batchCode} (annulation)`,
          );
          await publish(this.p, tctx, icsrCaseNullified, {
            caseId: m.caseId,
            reasonCode: 'nullification',
          });
        }
        await publish(this.p, tctx, icsrMessageAcknowledged, {
          messageId: m.id,
          batchCode: batchCode,
          messageCode: entry?.code ?? 'CA',
          ...(ackRec.receiverLocalNo
            ? { receiverLocalNo: ackRec.receiverLocalNo.slice(0, 50) }
            : {}),
        });
      } else {
        for (const d of ackExpected) {
          await this.scheduler.markAcknowledged(tctx, d.id, `icsr_e2b_ack:${ackId}`, now);
        }
        const original = open.find(
          (d) => d.status === 'open' && (HC_15D_RULES as readonly string[]).includes(d.rule),
        );
        if (original)
          await this.scheduler.scheduleAckRejectResubmit(tctx, m.caseId, now, original.dueAt);
        if (caseSt.case.status === 'submitted') {
          await this.cases.applySystemTransition(
            tctx,
            m.caseId,
            'submission_rejected',
            `ACK ${batchCode}`,
          );
        }
        await this.rejectTask(tctx, m, batchCode);
        await publish(this.p, tctx, icsrMessageRejected, {
          messageId: m.id,
          batchCode: batchCode,
          ...(entry ? { messageCode: entry.code } : {}),
          errorCount: ackRec.errors.length || 1,
        });
      }
    });
    return ackRec;
  }

  /**
   * `submission.receipt.confirmed` (décision 2026-11-29b) : M1 marque son échéance `met` avec
   * `metAt = hcOfficialReceiptAt` si l'ACK ne l'a pas déjà fait (idempotent, INT-03).
   */
  async onReceiptConfirmed(
    ctx: RequestContext,
    payload: { submissionId: UUID; deadlineId?: UUID; hcOfficialReceiptAt: IsoInstant },
  ): Promise<boolean> {
    const m = await this.deps.messages.findBySubmission(payload.submissionId);
    const deadlineId = payload.deadlineId ?? m?.deadlineId;
    if (!m || !deadlineId) return false;
    const d = (await this.p.deadlines.listForEntity(m1Ref('icsr_case', m.caseId))).find(
      (x) => x.id === deadlineId,
    );
    if (!d || d.status !== 'open') return false;
    await this.p.transactions.run(ctx, (tctx) =>
      this.scheduler.markAcknowledged(
        tctx,
        d.id,
        `submission_receipt:${payload.submissionId}`,
        payload.hcOfficialReceiptAt,
      ),
    );
    return true;
  }

  /** ACK XML du fichier déposé par M6, s'il est lisible en clair (import manuel, fichier XML). */
  private async readAck(
    ctx: RequestContext,
    ref: { ackId?: UUID; fileId: UUID },
  ): Promise<Ack | undefined> {
    try {
      const text = await this.deps.ackFiles.read(ctx, ref);
      if (!/^\s*(<\?xml|<MCCI_IN200101UV01|<ichicsrack)/.test(text)) return undefined;
      return parseAck(text).ack;
    } catch {
      return undefined;
    }
  }

  private async rejectTask(tctx: TxRequestContext, m: MessageRecord, code: string) {
    await this.p.tasks.create(tctx, {
      type: ACK_REJECTED_TASK_TYPE,
      entity: m1Ref('icsr_case', m.caseId),
      titleParams: { messageNumber: m.messageNumber, ackCode: code },
      assigneeRole: 'pv_head',
      priority: 'critical',
    });
  }

  /** Empreinte d'un XML (contrôle des dépôts). */
  static sha256(bytes: Uint8Array): string {
    return sha256(bytes);
  }
}
