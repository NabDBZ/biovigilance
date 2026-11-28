/**
 * Accusés de réception (REQ-M1-039) : génération et analyse en R3 (`MCCI_IN200101UV01`) et en R2
 * (`ichicsrack`), puis rapprochement avec les messages envoyés.
 *
 * ⚠ La structure HL7 de l'ACK R3 et la correspondance des codes R2 (01/02/03 → AA/AE/AR ;
 * 01/02 → CA/CR) sont NON VÉRIFIÉES (IG et DTD indisponibles lors de la construction) ; le
 * format d'ACK de Santé Canada est lui-même à confirmer (QO-01).
 */
import { AckSchema, type Ack, type AckInput } from '../model/index.js';
import { OID } from '../r3/hl7.js';
import { zodIssues } from '../validation/ich-rules/rules.js';
import type { ValidationIssue } from '../validation/report.js';
import { el, toXml } from '../xml/builder.js';
import { attr, kid, kids, parseXml, path, text } from '../xml/parser.js';

export const ACK_MAPPING_STATUS = 'unverified-pending-ich-package' as const;

/** Codes R2 (non vérifiés) ↔ R3. */
export const R2_BATCH_ACK: Record<string, Ack['batchCode']> = {
  '01': 'AA',
  '02': 'AE',
  '03': 'AR',
};
export const R2_REPORT_ACK: Record<string, 'CA' | 'CR'> = { '01': 'CA', '02': 'CR' };

const device = (extension: string) =>
  el(
    'device',
    { classCode: 'DEV', determinerCode: 'INSTANCE' },
    el('id', { root: OID.messageSender, extension }),
  );

export function serializeAckR3(input: AckInput): string {
  const a = AckSchema.parse(input);
  return toXml(
    el(
      'MCCI_IN200101UV01',
      {
        ITSVersion: 'XML_1.0',
        xmlns: 'urn:hl7-org:v3',
        'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
      },
      el('id', { root: OID.ackBatch, extension: a.ackBatchNumber }),
      el('creationTime', { value: a.creationTime }),
      el('responseModeCode', { code: 'D' }),
      el('interactionId', { root: OID.interaction, extension: 'MCCI_IN200101UV01' }),
      a.messages.map((m) =>
        el(
          'MCCI_IN000002UV01',
          {},
          m.receiptTime ? el('creationTime', { value: m.receiptTime }) : undefined,
          el('interactionId', { root: OID.interaction, extension: 'MCCI_IN000002UV01' }),
          el('processingCode', { code: 'P' }),
          el('processingModeCode', { code: 'T' }),
          el('acceptAckCode', { code: 'NE' }),
          el('receiver', { typeCode: 'RCV' }, device(a.receiverId)),
          el('sender', { typeCode: 'SND' }, device(a.senderId)),
          el(
            'acknowledgement',
            { typeCode: m.code },
            el(
              'targetMessage',
              {},
              el('id', { root: OID.messageNumber, extension: m.messageNumber }),
            ),
            m.errorText ? el('acknowledgementDetail', {}, el('text', {}, m.errorText)) : undefined,
          ),
          m.safetyReportId || m.localReportNumber
            ? el(
                'controlActProcess',
                { classCode: 'CACT', moodCode: 'EVN' },
                el(
                  'subject',
                  { typeCode: 'SUBJ' },
                  el(
                    'investigationEvent',
                    { classCode: 'INVSTG', moodCode: 'EVN' },
                    m.safetyReportId
                      ? el('id', { root: OID.safetyReportId, extension: m.safetyReportId })
                      : undefined,
                    m.localReportNumber
                      ? el('id', { root: OID.ackMessage, extension: m.localReportNumber })
                      : undefined,
                  ),
                ),
              )
            : undefined,
        ),
      ),
      el('receiver', { typeCode: 'RCV' }, device(a.receiverId)),
      el('sender', { typeCode: 'SND' }, device(a.senderId)),
      el(
        'acknowledgement',
        { typeCode: a.batchCode },
        el('targetBatch', {}, el('id', { root: OID.batchNumber, extension: a.ackedBatchNumber })),
        a.batchComment
          ? el('acknowledgementDetail', {}, el('text', {}, a.batchComment))
          : undefined,
      ),
    ),
  );
}

/** ACK R2 `ichicsrack` (utile pour simuler Canada Vigilance en test). */
export function serializeAckR2(input: AckInput): string {
  const a = AckSchema.parse(input);
  const r2b = Object.entries(R2_BATCH_ACK).find(([, v]) => v === a.batchCode)?.[0] as string;
  const t = (n: string, v: string | undefined) => (v === undefined ? undefined : el(n, {}, v));
  return toXml(
    el(
      'ichicsrack',
      { lang: 'en' },
      el(
        'ichicsrmessageheader',
        {},
        t('messagetype', 'ichicsrack'),
        t('messageformatversion', '1.1'),
        t('messageformatrelease', '1.0'),
        t('messagenumb', a.ackBatchNumber),
        t('messagesenderidentifier', a.senderId),
        t('messagereceiveridentifier', a.receiverId),
        t('messagedateformat', '204'),
        t('messagedate', a.creationTime.replace(/[+-]\d{4}$/, '')),
      ),
      el(
        'acknowledgment',
        {},
        el(
          'messageacknowledgment',
          {},
          t('icsrmessagenumb', a.ackedBatchNumber),
          t('icsrmessagesenderidentifier', a.receiverId),
          t('icsrmessagereceiveridentifier', a.senderId),
          t('transmissionacknowledgmentcode', r2b),
          t('parsingerrormessage', a.batchComment),
        ),
        a.messages.map((m) =>
          el(
            'reportacknowledgment',
            {},
            t('safetyreportid', m.safetyReportId ?? m.messageNumber),
            t('localreportnumb', m.localReportNumber),
            t('reportacknowledgmentcode', m.code === 'CA' ? '01' : '02'),
            t('errormessagecomment', m.errorText),
          ),
        ),
      ),
    ),
  );
}

export interface AckParseResult {
  ack?: Ack;
  issues: ValidationIssue[];
}

export function parseAck(xml: string): AckParseResult {
  const root = parseXml(xml);
  let raw: unknown;
  if (root.name === 'MCCI_IN200101UV01') {
    const ack = kid(root, 'acknowledgement');
    raw = {
      syntax: 'R3',
      ackBatchNumber: attr(kid(root, 'id'), 'extension'),
      creationTime: attr(kid(root, 'creationTime'), 'value'),
      senderId: attr(path(root, 'sender', 'device', 'id'), 'extension'),
      receiverId: attr(path(root, 'receiver', 'device', 'id'), 'extension'),
      ackedBatchNumber: attr(path(ack, 'targetBatch', 'id'), 'extension'),
      batchCode: attr(ack, 'typeCode'),
      batchComment: text(path(ack, 'acknowledgementDetail', 'text')),
      messages: kids(root, 'MCCI_IN000002UV01').map((m) => {
        const ma = kid(m, 'acknowledgement');
        const ids = kids(path(m, 'controlActProcess', 'subject', 'investigationEvent'), 'id');
        return {
          messageNumber: attr(path(ma, 'targetMessage', 'id'), 'extension'),
          code: attr(ma, 'typeCode'),
          errorText: text(path(ma, 'acknowledgementDetail', 'text')),
          receiptTime: attr(kid(m, 'creationTime'), 'value'),
          safetyReportId: attr(
            ids.find((i) => attr(i, 'root') === OID.safetyReportId),
            'extension',
          ),
          localReportNumber: attr(
            ids.find((i) => attr(i, 'root') === OID.ackMessage),
            'extension',
          ),
        };
      }),
    };
  } else if (root.name === 'ichicsrack') {
    const h = kid(root, 'ichicsrmessageheader');
    const ma = path(root, 'acknowledgment', 'messageacknowledgment');
    const date = text(kid(h, 'messagedate'));
    raw = {
      syntax: 'R2',
      ackBatchNumber: text(kid(h, 'messagenumb')),
      creationTime: date ? `${date}+0000` : undefined,
      senderId: text(kid(h, 'messagesenderidentifier')),
      receiverId: text(kid(h, 'messagereceiveridentifier')),
      ackedBatchNumber: text(kid(ma, 'icsrmessagenumb')),
      batchCode: R2_BATCH_ACK[text(kid(ma, 'transmissionacknowledgmentcode')) ?? ''],
      batchComment: text(kid(ma, 'parsingerrormessage')),
      messages: kids(kid(root, 'acknowledgment'), 'reportacknowledgment').map((r) => ({
        // R2 : le rapport est identifié par safetyreportid (pas de N.2.r.1).
        messageNumber: text(kid(r, 'safetyreportid')),
        safetyReportId: text(kid(r, 'safetyreportid')),
        localReportNumber: text(kid(r, 'localreportnumb')),
        code: R2_REPORT_ACK[text(kid(r, 'reportacknowledgmentcode')) ?? ''],
        errorText: text(kid(r, 'errormessagecomment')),
      })),
    };
  } else {
    return {
      issues: [
        { ruleId: 'PARSE-ACK', path: '/', severity: 'error', message: 'ACK R3 ou R2 attendu' },
      ],
    };
  }
  const parsed = AckSchema.safeParse(JSON.parse(JSON.stringify(raw)));
  if (!parsed.success) return { issues: zodIssues(parsed.error) };
  return { ack: parsed.data, issues: [] };
}

/** Statuts de `IcsrE2bMessage` après ACK (§3.4). */
export type AckOutcome = 'ack_accepted' | 'ack_error' | 'ack_rejected';

export interface SentMessage {
  batchNumber: string;
  messageNumber: string;
  safetyReportId: string;
}

export interface ReconciliationLine {
  messageNumber: string;
  safetyReportId: string;
  outcome: AckOutcome;
  localReportNumber?: string;
  errorText?: string;
}

export interface Reconciliation {
  /** Vrai si l'ACK ne vise aucun lot envoyé (ACK orphelin, §12 point 9). */
  orphanAck: boolean;
  lines: ReconciliationLine[];
  /** Entrées ACK.B.r sans message envoyé correspondant. */
  orphanEntries: string[];
}

/**
 * Rapproche un ACK des messages du lot visé.
 * - ACK.A.4 = AR : tous les messages du lot sont rejetés (`ack_rejected`).
 * - ACK.B.r.6 = CA : `ack_accepted` ; CR : `ack_error` (action requise).
 * - Message sans entrée ACK.B.r : accepté seulement si le lot est AA ; sinon `ack_error`
 *   (valeur prudente : un message non confirmé n'est jamais considéré comme accepté sous AE).
 */
export function reconcileAck(ack: Ack, sent: SentMessage[]): Reconciliation {
  const batch = sent.filter((s) => s.batchNumber === ack.ackedBatchNumber);
  const matched = new Set<number>();
  const lines = batch.map((s): ReconciliationLine => {
    const i = ack.messages.findIndex(
      (m) =>
        m.messageNumber === s.messageNumber ||
        (m.safetyReportId !== undefined && m.safetyReportId === s.safetyReportId),
    );
    const entry = i >= 0 ? ack.messages[i] : undefined;
    if (i >= 0) matched.add(i);
    let outcome: AckOutcome;
    if (ack.batchCode === 'AR') outcome = 'ack_rejected';
    else if (entry) outcome = entry.code === 'CA' ? 'ack_accepted' : 'ack_error';
    else outcome = ack.batchCode === 'AA' ? 'ack_accepted' : 'ack_error';
    return {
      messageNumber: s.messageNumber,
      safetyReportId: s.safetyReportId,
      outcome,
      localReportNumber: entry?.localReportNumber,
      errorText: entry?.errorText ?? (ack.batchCode === 'AR' ? ack.batchComment : undefined),
    };
  });
  return {
    orphanAck: batch.length === 0,
    lines,
    orphanEntries: ack.messages.filter((_, i) => !matched.has(i)).map((m) => m.messageNumber),
  };
}
