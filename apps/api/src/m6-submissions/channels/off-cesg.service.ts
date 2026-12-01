/**
 * Canaux hors CESG (lots M6-17 à M6-19 ; §3.2) : préparation de l'envoi manuel (pièce générée,
 * tâche, échéance `M6_PORTAL_PROOF`), envoi courriel par l'interface {@link EmailTransport}
 * seulement si le flag `m6.email.enabled` est approuvé **et** un transport actif est branché
 * (aucun ne l'est : QO-52), assistance à l'écran, contrôle des réponses automatiques.
 *
 * Aucune adresse, aucun numéro de télécopieur ni aucune URL de portail réels ne sont préréglés :
 * ils viennent de la configuration du canal (`M6ChannelConfig.recipients`, `portalUrl`), vide
 * par défaut ; sans destinataire valide, l'envoi automatique est impossible et l'assistance le
 * signale (`configure_recipients`).
 *
 * @packageDocumentation
 */
import type { M6DeadlineHooks } from '../deadlines/deadlines.service.js';
import type {
  RequestContext,
  SubmissionChannel,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  M6_FLAG_EMAIL_ENABLED,
  M6_FLAG_FAX_PROVIDER,
  M6_PORTAL_PROOF,
  submissionTransmissionSent,
  type M6ProofKind,
  type M6TransmissionAssistance,
} from '@biovigil/contracts/m6';
import {
  DisabledEmailTransport,
  DisabledFaxTransport,
  checkFaxReport,
  faxCoverPage,
  validateFaxNumbers,
  type FaxTransport,
  EMAIL_AUTO_REPLY_EXPECTED_MS,
  composeEml,
  emailBody,
  portalCopyData,
  portalProfile,
  validateRecipients,
  PORTAL_PROOF_KINDS,
  wormRetainUntil,
  type EmailTransport,
} from '@biovigil/gateway';
import {
  audit,
  m6Fail,
  m6Ref,
  newId,
  publish,
  readAll,
  type M6Platform,
} from '../common/platform.js';
import type { ChannelConfigRow, TransmissionRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';

/** Canaux pris en charge par ce service. */
export const M6_OFF_CESG_CHANNELS: readonly SubmissionChannel[] = [
  'email',
  'portal',
  'fax',
  'mail',
];

/** Domaine des Message-ID générés (réservé, non routable). */
export const M6_MESSAGE_ID_DOMAIN = 'biovigil.invalid';

/** Préparation propre à un canal (portail, télécopieur : lots M6-18, M6-19). */
export interface OffCesgChannelHandler {
  readonly channel: SubmissionChannel;
  /** Type de tâche de l'envoi manuel. */
  readonly taskType: string;
  readonly acceptedProofKinds: readonly M6ProofKind[];
  /** Pièce générée (optionnelle) : octets, type, nom. */
  artifact?(
    ctx: RequestContext,
    t: TransmissionRow,
  ): Promise<{ bytes: Uint8Array; mime: string; fileName: string } | undefined>;
  /** Liste de contrôle de l'assistance (clés i18n `m6.assist.<clé>`). */
  checklist(
    t: TransmissionRow,
    cfg: ChannelConfigRow | undefined,
  ): Promise<{ key: string; done: boolean }[]>;
  /** Rôle responsable de la preuve (ex. `qp_rsd` pour le BSC, REQ-M6-029). */
  owner?(authority: string): string;
}

/** Service des canaux hors CESG. */
export class OffCesgChannelService {
  private readonly handlers = new Map<SubmissionChannel, OffCesgChannelHandler>();

  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    private readonly email: EmailTransport = new DisabledEmailTransport(),
    private readonly fax: FaxTransport = new DisabledFaxTransport(),
  ) {
    this.register(this.emailHandler());
    this.register(this.portalHandler());
    this.register(this.faxHandler());
  }

  private deadlineHooks?: M6DeadlineHooks;

  /** Crochets d'échéance (M6-22). */
  setDeadlineHooks(h: M6DeadlineHooks): void {
    this.deadlineHooks = h;
  }

  /** Branche le gestionnaire d'un canal. */
  register(handler: OffCesgChannelHandler): void {
    this.handlers.set(handler.channel, handler);
  }

  /** Vrai si le canal est hors CESG et pris en charge. */
  handles(channel: SubmissionChannel): boolean {
    return this.handlers.has(channel);
  }

  private async config(t: TransmissionRow): Promise<ChannelConfigRow | undefined> {
    const s = await this.store.getSubmission(t.submissionId);
    return s ? this.store.findChannel(t.channel, s.authority, t.environment) : undefined;
  }

  /** Pièces du paquet (relues dans le stockage WORM). */
  private async packageFiles(ctx: RequestContext, t: TransmissionRow) {
    if (!t.packageId) return [];
    const out: { fileName: string; mime: string; bytes: Uint8Array; sha256: string }[] = [];
    for (const f of await this.store.listPackageFiles(t.packageId)) {
      if (!f.fileRef) continue;
      const bytes = await readAll((await this.p.storage.get(ctx, f.fileRef as UUID)).stream);
      out.push({ fileName: f.fileName, mime: f.mime, bytes, sha256: f.sha256 });
    }
    return out;
  }

  /** Courriel (lot M6-17). */
  private emailHandler(): OffCesgChannelHandler {
    return {
      channel: 'email',
      taskType: 'm6.email.send_manual',
      acceptedProofKinds: ['eml', 'email_headers', 'auto_reply'],
      artifact: async (ctx, t) => {
        const s = await this.store.getSubmission(t.submissionId);
        const cfg = await this.config(t);
        const files = await this.packageFiles(ctx, t);
        const to = validateRecipients(cfg?.recipients?.emails).recipients;
        const composed = composeEml({
          from: `envoi@${M6_MESSAGE_ID_DOMAIN}`,
          to,
          subject: `BioVigil ${s?.authority ?? ''} ${t.submissionId.slice(0, 8)}`.trim(),
          text: emailBody({
            reference: t.submissionId,
            authority: s?.authority ?? '',
            attachments: files,
          }),
          attachments: files,
          messageIdDomain: M6_MESSAGE_ID_DOMAIN,
          seed: t.id,
          date: this.p.clock.now(),
        });
        return { bytes: composed.eml, mime: 'message/rfc822', fileName: `${t.id}.eml` };
      },
      checklist: async (t, cfg) => {
        const rec = validateRecipients(cfg?.recipients?.emails);
        return [
          { key: 'configure_recipients', done: rec.ok },
          { key: 'download_eml', done: Boolean(t.artifactRef) },
          { key: 'send_from_shared_mailbox', done: t.status !== 'manual_pending' },
          { key: 'record_eml_proof', done: t.status !== 'manual_pending' },
          { key: 'import_auto_reply', done: false },
        ];
      },
    };
  }

  /** Télécopieur (lot M6-19) : page de garde sans PII ; aucun numéro préréglé. */
  private faxHandler(): OffCesgChannelHandler {
    return {
      channel: 'fax',
      taskType: 'm6.fax.send_manual',
      acceptedProofKinds: ['fax_report', 'manual_note'],
      artifact: async (ctx, t) => {
        const s = await this.store.getSubmission(t.submissionId);
        const files = await this.packageFiles(ctx, t);
        const cover = faxCoverPage({
          reference: t.submissionId,
          authority: s?.authority ?? '',
          pages: files.length,
          date: this.p.clock.now(),
        });
        return {
          bytes: new TextEncoder().encode(cover.text),
          mime: 'text/plain',
          fileName: `${t.id}-fax-cover.txt`,
        };
      },
      checklist: async (t, cfg) => [
        { key: 'configure_fax_number', done: validateFaxNumbers(cfg?.recipients?.faxNumbers).ok },
        { key: 'print_cover_page', done: Boolean(t.artifactRef) },
        { key: 'send_fax', done: t.status !== 'manual_pending' },
        { key: 'record_fax_report', done: t.status !== 'manual_pending' },
      ],
    };
  }

  /**
   * Envoi par télécopieur : seulement si `m6.fax.provider_enabled` est approuvé, qu'un transport
   * actif est branché (aucun en production : fournisseur non choisi) et qu'un numéro valide est
   * configuré. Le rapport du fournisseur est contrôlé (numéro, pages, résultat) ; un rapport en
   * échec laisse la transmission en `manual_pending` avec une tâche d'anomalie. Sinon : rien.
   */
  async trySendFax(ctx: RequestContext, transmissionId: UUID): Promise<boolean> {
    const t = await this.store.getTransmission(transmissionId);
    if (!t || t.channel !== 'fax' || t.status !== 'manual_pending' || !t.artifactRef) return false;
    if (!this.fax.enabled || !(await this.p.settings.flag(M6_FLAG_FAX_PROVIDER))) return false;
    const nums = validateFaxNumbers((await this.config(t))?.recipients?.faxNumbers);
    if (!nums.ok) return false;
    const files = await this.packageFiles(ctx, t);
    const pages = files.length;
    const report = await this.fax.send({
      coverSha256: t.artifactSha256 ?? '',
      pages,
      to: nums.numbers[0] as string,
    });
    const problems = checkFaxReport(report, { numbers: nums.numbers, pages });
    await this.p.transactions.run(ctx, async (tctx) => {
      if (problems.length > 0) {
        await this.p.tasks.create(tctx, {
          type: 'm6.reconciliation.anomaly',
          entity: m6Ref('transmission', t.id),
          assigneeRole: 'regulatory_affairs',
          titleParams: { code: 'fax_report_problem' },
        });
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: m6Ref('transmission', t.id),
          after: { alert: 'fax_report_problem', problems },
        });
        return;
      }
      const sentAt = report.completedAt;
      await this.store.updateTransmission(tctx, { ...t, status: 'manual_recorded', sentAt });
      await this.store.insertProof(tctx, {
        id: newId(this.p.clock),
        transmissionId: t.id,
        kind: 'fax_report',
        fileRef: t.artifactRef as string,
        sha256: t.artifactSha256 as string,
        capturedAt: this.p.clock.now(),
        capturedById: ctx.actor.id,
      });
      await this.deadlineHooks?.onProofRecorded(tctx, t.id, t.artifactRef as string);
      await this.deadlineHooks?.onProofRecorded(tctx, t.id, t.artifactRef as string);
      const s = await this.store.getSubmission(t.submissionId);
      if (s) await this.store.updateSubmission(tctx, { ...s, status: 'sent', sentAt });
      await audit(this.p, tctx, {
        action: 'submit',
        entity: m6Ref('transmission', t.id),
        before: { status: t.status },
        after: { status: 'manual_recorded', transport: this.fax.name, pages },
      });
      await publish(this.p, tctx, submissionTransmissionSent, {
        transmissionId: t.id,
        submissionId: t.submissionId,
        channel: t.channel,
        mode: t.mode,
        environment: t.environment,
        attempt: t.attempt,
        sentAt: sentAt.toISOString(),
      });
    });
    return problems.length === 0;
  }

  /** Portail assisté (lot M6-18) : aucune saisie automatisée, jamais d'URL préréglée. */
  private portalHandler(): OffCesgChannelHandler {
    return {
      channel: 'portal',
      taskType: 'm6.portal.record_proof',
      acceptedProofKinds: [...PORTAL_PROOF_KINDS],
      owner: (authority) => portalProfile(authority).owner,
      artifact: async (ctx, t) => {
        // Fiche des données à copier (sans PII) : texte conservé en WORM avec la tâche.
        const s = await this.store.getSubmission(t.submissionId);
        const files = await this.packageFiles(ctx, t);
        const fields = portalCopyData({
          reference: t.submissionId,
          authority: s?.authority ?? '',
          attachments: files,
        });
        const text = fields.map((f) => `${f.key}: ${f.value}`).join('\n');
        return {
          bytes: new TextEncoder().encode(text),
          mime: 'text/plain',
          fileName: `${t.id}-portal-data.txt`,
        };
      },
      checklist: async (t, cfg) => {
        const s = await this.store.getSubmission(t.submissionId);
        const open = t.status === 'manual_pending';
        return portalProfile(s?.authority ?? '').checklist.map((key) => ({
          key,
          done:
            key === 'open_portal'
              ? Boolean(cfg?.portalUrl)
              : key === 'copy_data'
                ? Boolean(t.artifactRef)
                : !open,
        }));
      },
    };
  }

  /**
   * Préparation à l'entrée en `manual_pending` (dans la transaction de la transmission) :
   * pièce générée en WORM, tâche du canal, échéance `M6_PORTAL_PROOF`. Renvoie la ligne mise à
   * jour, ou `undefined` si le canal n'est pas hors CESG.
   */
  async prepare(tctx: TxRequestContext, t: TransmissionRow): Promise<TransmissionRow | undefined> {
    const h = this.handlers.get(t.channel);
    if (!h) return undefined;
    const s = await this.store.getSubmission(t.submissionId);
    const now = this.p.clock.now();
    let row: TransmissionRow = { ...t };
    const art = await h.artifact?.(tctx, t);
    if (art) {
      const put = await this.p.storage.put(tctx, {
        bytes: art.bytes,
        mime: art.mime,
        filename: art.fileName,
        worm: { retainUntil: wormRetainUntil(now) },
      });
      row = { ...row, artifactRef: put.fileId, artifactSha256: put.sha256 };
      if (t.channel === 'email') {
        const m = /Message-ID: (<[^>]+>)/.exec(Buffer.from(art.bytes).toString('utf8'));
        if (m?.[1]) row.messageId = m[1];
      }
    }
    const owner = h.owner?.(s?.authority ?? '') ?? 'regulatory_affairs';
    const entity = m6Ref('transmission', t.id);
    const deadline = this.p.deadlines?.schedule
      ? await this.p.deadlines.schedule(tctx, {
          rule: M6_PORTAL_PROOF.code,
          entity,
          // Jour 0 en heure de l'Est (le moteur refuse un jour UTC différent de `day0At`).
          day0: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(now),
          day0At: now.toISOString(),
          // Preuve du jour 0 exigée par le moteur (pile réelle, INT-FINAL) : note sans PII.
          day0Evidence: { note: `jour 0 : mise en file de la transmission ${t.id}` },
          owner: { role: owner },
        })
      : undefined;
    await this.p.tasks.create(tctx, {
      type: h.taskType,
      entity,
      assigneeRole: owner,
      ...(deadline ? { deadlineId: deadline.id, dueAt: deadline.dueAt } : {}),
    });
    return row;
  }

  /**
   * Envoi courriel automatique (seulement si `m6.email.enabled` est approuvé, qu'un transport
   * actif est branché et que les destinataires sont configurés) : preuve `.eml` consignée,
   * `manual_recorded`, `submission.transmission.sent`. Sinon : rien (envoi manuel assisté).
   */
  async trySendEmail(ctx: RequestContext, transmissionId: UUID): Promise<boolean> {
    const t = await this.store.getTransmission(transmissionId);
    if (!t || t.channel !== 'email' || t.status !== 'manual_pending' || !t.artifactRef)
      return false;
    if (!this.email.enabled || !(await this.p.settings.flag(M6_FLAG_EMAIL_ENABLED))) return false;
    const rec = validateRecipients((await this.config(t))?.recipients?.emails);
    if (!rec.ok) return false;
    const eml = await readAll((await this.p.storage.get(ctx, t.artifactRef as UUID)).stream);
    const result = await this.email.send(
      { messageId: t.messageId ?? '', eml, sha256: t.artifactSha256 ?? '' },
      rec.recipients,
    );
    const sentAt = this.p.clock.now();
    await this.p.transactions.run(ctx, async (tctx) => {
      const sent: TransmissionRow = {
        ...t,
        status: 'manual_recorded',
        sentAt,
        messageId: result.messageId,
      };
      await this.store.updateTransmission(tctx, sent);
      const proofId = newId(this.p.clock);
      await this.store.insertProof(tctx, {
        id: proofId,
        transmissionId: t.id,
        kind: 'eml',
        fileRef: t.artifactRef as string,
        sha256: t.artifactSha256 as string,
        capturedAt: this.p.clock.now(),
        capturedById: ctx.actor.id,
      });
      await this.deadlineHooks?.onProofRecorded(tctx, t.id, t.artifactRef as string);
      const s = await this.store.getSubmission(t.submissionId);
      if (s)
        await this.store.updateSubmission(tctx, {
          ...s,
          status: 'sent',
          sentAt: result.acceptedAt,
        });
      await audit(this.p, tctx, {
        action: 'submit',
        entity: m6Ref('transmission', t.id),
        before: { status: t.status },
        after: {
          status: 'manual_recorded',
          transport: this.email.name,
          emlSha256: t.artifactSha256 ?? null,
        },
      });
      await publish(this.p, tctx, submissionTransmissionSent, {
        transmissionId: t.id,
        submissionId: t.submissionId,
        channel: t.channel,
        mode: t.mode,
        environment: t.environment,
        attempt: t.attempt,
        sentAt: sentAt.toISOString(),
      });
    });
    return true;
  }

  /** `GET /transmissions/{id}/assistance`. */
  async assistance(ctx: RequestContext, id: UUID): Promise<M6TransmissionAssistance> {
    await this.p.authz.assert(ctx, 'm6.transmission.read');
    const t = await this.store.getTransmission(id);
    if (!t) m6Fail('TRANSMISSION_NOT_FOUND', { transmissionId: id });
    const cfg = await this.config(t);
    const h = this.handlers.get(t.channel);
    const due = (await this.p.deadlines?.listForEntity?.(m6Ref('transmission', t.id)))?.find(
      (d) => d.rule === M6_PORTAL_PROOF.code,
    );
    const recipients =
      t.channel === 'fax' ? (cfg?.recipients?.faxNumbers ?? []) : (cfg?.recipients?.emails ?? []);
    const faxAuto =
      t.channel === 'fax' &&
      this.fax.enabled &&
      (await this.p.settings.flag(M6_FLAG_FAX_PROVIDER)) &&
      validateFaxNumbers(cfg?.recipients?.faxNumbers).ok;
    const kind =
      t.channel === 'email' || t.channel === 'portal' || t.channel === 'fax' || t.channel === 'mail'
        ? t.channel
        : 'upload';
    return {
      transmissionId: t.id,
      channel: t.channel,
      kind,
      automated:
        faxAuto ||
        (t.channel === 'email' &&
          this.email.enabled &&
          (await this.p.settings.flag(M6_FLAG_EMAIL_ENABLED)) &&
          validateRecipients(cfg?.recipients?.emails).ok),
      recipients: [...recipients],
      ...(cfg?.portalUrl ? { portalUrl: cfg.portalUrl } : {}),
      ...(t.artifactRef && t.artifactSha256
        ? {
            artifact: {
              fileId: t.artifactRef as UUID,
              sha256: t.artifactSha256,
              mime:
                t.channel === 'email'
                  ? 'message/rfc822'
                  : t.channel === 'portal'
                    ? 'text/plain'
                    : 'application/pdf',
            },
          }
        : {}),
      checklist: h
        ? await h.checklist(t, cfg)
        : [
            { key: 'download_package', done: false },
            { key: 'upload_to_portal', done: t.status !== 'manual_pending' },
            { key: 'record_proof', done: t.status !== 'manual_pending' },
          ],
      ...(due ? { proofDueAt: due.dueAt } : {}),
      acceptedProofKinds: [
        ...(h?.acceptedProofKinds ?? [
          'portal_screenshot',
          'portal_confirmation_pdf',
          'manual_note',
        ]),
      ],
    };
  }

  /**
   * Contrôle des réponses automatiques (§11.2 : absence d'accusé automatique après 1 h →
   * alerte) : tâche « contacter l'autorité » ; aucun renvoi automatique.
   */
  async checkEmailAutoReplies(ctx: RequestContext, everyMs = 60 * 60 * 1000): Promise<UUID[]> {
    const now = this.p.clock.now().getTime();
    const alerted: UUID[] = [];
    for (const t of await this.store.listTransmissions({ status: ['manual_recorded'] })) {
      if (t.channel !== 'email' || !t.sentAt) continue;
      // Une alerte par transmission : fenêtre [1 h, 1 h + période du contrôle[.
      const age = now - t.sentAt.getTime();
      if (age < EMAIL_AUTO_REPLY_EXPECTED_MS || age >= EMAIL_AUTO_REPLY_EXPECTED_MS + everyMs)
        continue;
      const acks = await this.store.listAcknowledgements(t.id);
      if (acks.some((a) => a.type === 'email_auto_reply')) continue;
      if ((await this.store.listProofs(t.id)).some((p) => p.kind === 'auto_reply')) continue;
      await this.p.transactions.run(ctx, async (tctx) => {
        await this.p.tasks.create(tctx, {
          type: 'm6.reconciliation.anomaly',
          entity: m6Ref('transmission', t.id),
          assigneeRole: 'regulatory_affairs',
          titleParams: { code: 'missing_auto_reply' },
        });
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: m6Ref('transmission', t.id),
          after: { alert: 'missing_auto_reply' },
        });
      });
      alerted.push(t.id);
    }
    return alerted;
  }
}
