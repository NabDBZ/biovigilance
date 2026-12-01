/**
 * Relève de la boîte courriel PV (lot M1-15 ; spec §11 « Courriel PV ») : boîte partagée
 * Microsoft 365 lue par Microsoft Graph toutes les 5 minutes (travailleur). Chaque message non
 * traité devient un intake `email` : `receivedAt` = date de réception du courriel, message
 * d'origine (MIME) conservé en pièce jointe PII, texte libre chiffré, audit `import` avec
 * l'empreinte SHA-256 de l'identifiant du message (jamais l'adresse ni l'objet).
 *
 * Reprise : un message n'est marqué traité dans la boîte qu'après la validation de la
 * transaction ; le registre d'ingestion (empreinte → intake) rend la relève idempotente si la
 * boîte n'a pas pu être mise à jour. Un message en échec reste non traité (file à rejouer). Si la
 * lecture échoue depuis plus de 30 minutes, une tâche critique est ouverte pour `pv_head`.
 *
 * Adaptateurs : `MailboxReader` (Graph, P-05 ; doublure en mémoire), `IntakeAttachmentStore`
 * (stockage M0), `IntakeIngestLedger` (table à créer à l'intégration ; mémoire en test).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import { m1Ref, newId, nowIso, write, type M1Platform } from '../common/platform.js';
import { toMs } from '../common/time.js';
import { emailSummary, type IntakeReceptionService } from './reception.service.js';

/** Pièce jointe d'un courriel. */
export interface MailAttachment {
  name: string;
  contentType: string;
  bytes: Uint8Array;
}

/** Message lu dans la boîte PV (contenu PII : jamais journalisé). */
export interface MailMessage {
  /** Identifiant du fournisseur (Graph), pour marquer le message traité. */
  providerId: string;
  /** En-tête `Message-ID` (sert à l'empreinte d'idempotence). */
  internetMessageId: string;
  receivedAt: string;
  from: string;
  subject?: string;
  bodyText: string;
  /** Message d'origine (MIME), conservé comme preuve. */
  raw?: Uint8Array;
  attachments: MailAttachment[];
}

/** Port de lecture de la boîte PV (Microsoft Graph en production). */
export interface MailboxReader {
  /** Messages non traités, du plus ancien au plus récent. */
  listUnprocessed(limit: number): Promise<MailMessage[]>;
  /** Déplace le message vers le dossier « traité » (après validation de la transaction). */
  markProcessed(providerId: string, intakeNumber: string): Promise<void>;
}

/** Port de dépôt des pièces jointes (stockage M0, `pii_flag = true`). */
export interface IntakeAttachmentStore {
  put(tctx: TxRequestContext, file: MailAttachment & { pii: true }): Promise<UUID>;
}

/** Registre d'ingestion : empreinte du message → intake (idempotence). */
export interface IntakeIngestLedger {
  find(fingerprint: string): Promise<UUID | undefined>;
  record(tctx: TxRequestContext, fingerprint: string, intakeId: UUID): Promise<void>;
}

/** Empreinte d'un message (SHA-256 de son `Message-ID`, sans PII). */
export function messageFingerprint(m: Pick<MailMessage, 'internetMessageId'>): string {
  return createHash('sha256').update(`m1:mail:${m.internetMessageId.trim()}`).digest('hex');
}

/** Type de tâche ouverte quand la lecture échoue depuis plus de 30 minutes. */
export const MAILBOX_FAILURE_TASK_TYPE = 'm1.mailbox_read_failed';
/** Seuil d'alerte (spec §11). */
export const MAILBOX_ALERT_MINUTES = 30;

/** Bilan d'une relève (sans PII). */
export interface MailboxPollReport {
  created: { id: UUID; intakeNumber: string }[];
  alreadyIngested: number;
  failed: number;
  readError: boolean;
  alertTaskId?: UUID;
}

/** Relève de la boîte PV. */
export class MailboxIngestService {
  private lastSuccessAt: string | undefined;
  private alertOpen = false;

  constructor(
    private readonly p: M1Platform,
    private readonly reception: IntakeReceptionService,
    private readonly mailbox: MailboxReader,
    private readonly attachments: IntakeAttachmentStore,
    private readonly ledger: IntakeIngestLedger,
  ) {}

  /** Une relève (compte de service du travailleur, permission `m1.intake.import`). */
  async poll(ctx: RequestContext, limit = 50): Promise<MailboxPollReport> {
    await this.p.authz.assert(ctx, 'm1.intake.import');
    const report: MailboxPollReport = {
      created: [],
      alreadyIngested: 0,
      failed: 0,
      readError: false,
    };
    let messages: MailMessage[];
    try {
      messages = await this.mailbox.listUnprocessed(limit);
    } catch {
      report.readError = true;
      const taskId = await this.alertIfStale(ctx);
      if (taskId) report.alertTaskId = taskId;
      return report;
    }
    this.lastSuccessAt = nowIso(this.p.clock);
    this.alertOpen = false;
    for (const m of messages) {
      const fingerprint = messageFingerprint(m);
      const existing = await this.ledger.find(fingerprint);
      if (existing) {
        report.alreadyIngested++;
        await this.mailbox.markProcessed(m.providerId, '').catch(() => undefined);
        continue;
      }
      try {
        const ack = await write(this.p, ctx, 'm1.intake.import', undefined, async (tctx) => {
          const rawId = await this.attachments.put(tctx, {
            name: 'message.eml',
            contentType: 'message/rfc822',
            bytes: m.raw ?? new TextEncoder().encode(`${m.subject ?? ''}\n\n${m.bodyText}`),
            pii: true,
          });
          const ids: UUID[] = [rawId];
          for (const a of m.attachments)
            ids.push(await this.attachments.put(tctx, { ...a, pii: true }));
          const created = await this.reception.createWithDetails(
            tctx,
            {
              channel: 'email',
              receivedAt: new Date(m.receivedAt).toISOString() as never,
              summaryFree: emailSummary(m.from, m.subject, m.bodyText),
              attachmentIds: ids,
            },
            {
              form: 'pv_mailbox',
              messageFingerprint: fingerprint,
              attachmentCount: m.attachments.length,
            },
          );
          await this.ledger.record(tctx, fingerprint, created.id);
          return created;
        });
        report.created.push(ack);
        // Hors transaction : un échec ici est rattrapé par le registre à la relève suivante.
        await this.mailbox.markProcessed(m.providerId, ack.intakeNumber).catch(() => undefined);
      } catch {
        report.failed++;
      }
    }
    return report;
  }

  /** Tâche critique si aucune lecture réussie depuis plus de 30 minutes (une seule fois). */
  private async alertIfStale(ctx: RequestContext): Promise<UUID | undefined> {
    const now = nowIso(this.p.clock);
    this.lastSuccessAt ??= now;
    const minutes = (toMs(now) - toMs(this.lastSuccessAt)) / 60_000;
    if (this.alertOpen || minutes <= MAILBOX_ALERT_MINUTES) return undefined;
    this.alertOpen = true;
    return this.p.transactions.run(ctx, async (tctx) => {
      const task = await this.p.tasks.create(tctx, {
        type: MAILBOX_FAILURE_TASK_TYPE,
        entity: m1Ref('icsr_intake', MAILBOX_ENTITY_ID),
        titleParams: { minutes: Math.floor(minutes) },
        assigneeRole: 'pv_head',
        priority: 'critical',
      });
      return task.id;
    });
  }
}

/** Entité de rattachement de l'alerte de boîte (identifiant stable, aucune ligne d'intake). */
export const MAILBOX_ENTITY_ID = '00000000-0000-8000-a000-000000000a11' as UUID;

/** Boîte en mémoire (tests). */
export class InMemoryMailbox implements MailboxReader {
  readonly messages: MailMessage[] = [];
  readonly processed = new Map<string, string>();
  failing = false;
  async listUnprocessed(limit: number) {
    if (this.failing) throw new Error('mailbox unavailable');
    return this.messages.filter((m) => !this.processed.has(m.providerId)).slice(0, limit);
  }
  async markProcessed(providerId: string, intakeNumber: string) {
    this.processed.set(providerId, intakeNumber);
  }
}

/** Dépôt de pièces jointes en mémoire (tests). */
export class InMemoryIntakeAttachmentStore implements IntakeAttachmentStore {
  readonly files = new Map<UUID, MailAttachment & { pii: true }>();
  constructor(private readonly p: Pick<M1Platform, 'clock'>) {}
  async put(_tctx: TxRequestContext, file: MailAttachment & { pii: true }) {
    const id = newId(this.p.clock);
    this.files.set(id, file);
    return id;
  }
}

/** Registre d'ingestion en mémoire (tests ; annulé avec la transaction). */
export class InMemoryIntakeIngestLedger implements IntakeIngestLedger {
  private readonly entries = new Map<string, UUID>();
  constructor(private readonly onRollback?: (tx: TxRequestContext['tx'], fn: () => void) => void) {}
  async find(fingerprint: string) {
    return this.entries.get(fingerprint);
  }
  async record(tctx: TxRequestContext, fingerprint: string, intakeId: UUID) {
    this.entries.set(fingerprint, intakeId);
    this.onRollback?.(tctx.tx, () => this.entries.delete(fingerprint));
  }
}
