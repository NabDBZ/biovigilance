/**
 * Analyseur d'accusés (lot M6-14) : MDN AS2, accusé de la FDA (Core ID), *ACK Receipt* de Santé
 * Canada (heure officielle, REQ-M6-008), rapport d'échec de validation (REQ-M6-014), ACK E2B de
 * Canada Vigilance (`AA`/`AE`/`AR`, via `@biovigil/e2b`), réponse automatique d'un courriel.
 *
 * Le résultat ne garde que des identifiants, des codes et des horodatages (`parsed` sans PII ni
 * contenu E2B) ; le contenu brut est conservé en WORM par l'appelant (REQ-M6-036).
 *
 * @packageDocumentation
 */
import { fromHl7Ts, parseAck } from '@biovigil/e2b';
import type { M6AckType, M6E2bAckCode } from '@biovigil/contracts/m6';
import type { As2Mdn } from '../as2/transport.js';
import { headerValue, parseEntity } from '../as2/mime.js';
import { parseSimulatedAck } from './simulated.js';

/** Champs extraits (sans PII). */
export type AckParsedFields = Record<string, string | number | boolean | null>;

/** Accusé analysé. */
export interface AnalyzedAck {
  type: M6AckType;
  /** Message-ID AS2 visé (MDN, accusé FDA). */
  messageId?: string;
  /** Core ID de la FDA (accusé FDA, *ACK Receipt*, rapport). */
  coreId?: string;
  /** Heure officielle (*ACK Receipt*, ACK E2B). */
  officialTimestamp?: Date;
  /** Code de l'ACK E2B (ACK.A.4). */
  ackCode?: M6E2bAckCode;
  /** Lot E2B acquitté (N.1.2, pour le rapprochement). */
  e2bBatchNumber?: string;
  /** Format de test du simulateur (jamais une preuve réelle). */
  simulated: boolean;
  parsed: AckParsedFields;
}

/** Accusé issu d'un MDN AS2. */
export function analyzeMdn(mdn: As2Mdn, expectedMic?: string): AnalyzedAck {
  const micOk =
    expectedMic !== undefined && mdn.receivedMic !== undefined
      ? expectedMic.replace(/\s+/g, '').toLowerCase() ===
        mdn.receivedMic.replace(/\s+/g, '').toLowerCase()
      : null;
  return {
    type: 'as2_mdn',
    messageId: mdn.originalMessageId,
    simulated: false,
    parsed: {
      disposition: mdn.disposition,
      processed: mdn.processed,
      signatureValid: mdn.signatureValid,
      receivedMic: mdn.receivedMic ?? null,
      micMatches: micOk,
      mdnMessageId: mdn.mdnMessageId ?? null,
    },
  };
}

function validDate(v: string | undefined): Date | undefined {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** Analyse le contenu d'un accusé reçu (message AS2 asynchrone, fichier importé). */
export function analyzeAckPayload(input: {
  payload: Uint8Array;
  contentType?: string;
  typeHint?: M6AckType;
}): AnalyzedAck {
  const text = Buffer.from(input.payload).toString('utf8');
  const sim = parseSimulatedAck(text);
  if (sim) {
    const coreId = sim.fields['Core-ID'];
    if (sim.kind === 'FDA-ACK') {
      const messageId = sim.fields['Original-Message-ID'];
      return {
        type: 'fda_ack',
        ...(messageId ? { messageId } : {}),
        ...(coreId ? { coreId } : {}),
        simulated: true,
        parsed: { center: sim.fields.Center ?? null, timestamp: sim.fields.Timestamp ?? null },
      };
    }
    if (sim.kind === 'HC-ACK-RECEIPT') {
      const at = validDate(sim.fields['Receipt-Timestamp']);
      return {
        type: 'hc_ack_receipt',
        ...(coreId ? { coreId } : {}),
        ...(at ? { officialTimestamp: at } : {}),
        simulated: true,
        parsed: { receiptTimestamp: sim.fields['Receipt-Timestamp'] ?? null },
      };
    }
    return {
      type: 'hc_validation_report',
      ...(coreId ? { coreId } : {}),
      simulated: true,
      parsed: { result: sim.fields.Result ?? null, error: sim.fields.Error ?? null },
    };
  }
  const trimmed = text.trimStart();
  if (trimmed.startsWith('<')) {
    const r = parseAck(text);
    if (r.ack) {
      const at = fromHl7Ts(r.ack.creationTime);
      return {
        type: 'e2b_ack',
        ackCode: r.ack.batchCode,
        e2bBatchNumber: r.ack.ackedBatchNumber,
        ...(at ? { officialTimestamp: at } : {}),
        simulated: false,
        parsed: {
          syntax: r.ack.syntax,
          ackBatchNumber: r.ack.ackBatchNumber,
          ackedBatchNumber: r.ack.ackedBatchNumber,
          batchCode: r.ack.batchCode,
          senderId: r.ack.senderId,
          messageCount: r.ack.messages.length,
          rejectedMessages: r.ack.messages.filter((m) => m.code === 'CR').length,
        },
      };
    }
  }
  // Courriel (.eml) : réponse automatique ou rapport d'échec selon l'indice.
  if (/^(received|from|subject|message-id|date):/im.test(text.slice(0, 2000))) {
    const eml = parseEntity(Buffer.from(input.payload));
    const subject = eml.headers.subject ?? '';
    return {
      type: input.typeHint ?? 'email_auto_reply',
      simulated: false,
      parsed: {
        messageId: eml.headers['message-id'] ?? null,
        inReplyTo: eml.headers['in-reply-to'] ?? null,
        subjectLength: subject.length,
        contentType: headerValue(eml.headers['content-type']) || null,
      },
      ...(eml.headers['in-reply-to'] ? { messageId: eml.headers['in-reply-to'] } : {}),
    };
  }
  return {
    type: input.typeHint ?? 'other',
    simulated: false,
    parsed: { contentType: input.contentType ?? null, bytes: input.payload.length },
  };
}
