/**
 * Simulateur local FDA ESG / Santé Canada / Canada Vigilance (lot M6-13a ; §11.2 « Simulateur »).
 *
 * - `POST /fda/as2` (ESG, centre « HC ») : déchiffre et vérifie l'envoi AS2, répond par un MDN
 *   signé (synchrone, ou asynchrone vers `Receipt-Delivery-Option`), puis envoie au récepteur de
 *   BioVigil l'accusé de la FDA (Message ID + Core ID) et l'*ACK Receipt* de Santé Canada (Core
 *   ID + heure officielle, REQ-M6-008), en messages AS2 signés et chiffrés.
 * - `POST /cvp/as2` (Canada Vigilance) : MDN synchrone, puis ACK E2B (`AA`, `AE`, `AR`) produit
 *   par `@biovigil/e2b` (R3 `MCCI_IN200101UV01` ou R2 `ichicsrack`).
 * - Scénarios d'erreur (§11.2) : sans MDN, MDN en erreur, sans accusé FDA, sans *ACK Receipt*,
 *   rejet de validation HC, hors séquence (A07), HTTP 503, ACK E2B absent.
 *
 * Il n'écoute que sur la boucle locale et n'envoie qu'à des URL de boucle locale
 * (`assertSandboxEndpoint`) : **aucune transmission réelle**. Les formats des accusés FDA/HC
 * sont simulés (`@biovigil/gateway` `acks/simulated.ts`, à confirmer).
 *
 * @packageDocumentation
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { parseXml, serializeAckR2, serializeAckR3, toHl7Ts, type XmlElement } from '@biovigil/e2b';
import {
  SIMULATED_ACK_MAGIC,
  assertSandboxEndpoint,
  buildAs2Message,
  buildMdn,
  buildSimulatedAck,
  isMdnWire,
  parseAs2Message,
  parseMdn,
  type As2Identity,
  type ParsedAs2Message,
} from '@biovigil/gateway';

/** Scénario de la passerelle de la FDA (centre HC). */
export type FdaScenario =
  | 'ok'
  | 'no_mdn'
  | 'mdn_error'
  | 'no_fda_ack'
  | 'no_hc_ack'
  | 'hc_reject'
  | 'out_of_sequence'
  | 'http_503';

/** Scénario de Canada Vigilance. */
export interface CvpScenario {
  ackCode: 'AA' | 'AE' | 'AR';
  /** Aucun ACK E2B (MDN seulement). */
  noAck?: boolean;
  /** Syntaxe de l'ACK (défaut : celle du message reçu). */
  syntax?: 'R3' | 'R2';
  /** HTTP 503 avant toute réception. */
  http503?: boolean;
}

/** Scénarios courants. */
export interface SimulatorScenario {
  fda: FdaScenario;
  cvp: CvpScenario;
  /** Horodatage officiel de l'*ACK Receipt* (ISO) ; défaut : maintenant. */
  hcReceiptAt?: string;
  /** Horodatage de l'ACK E2B (ISO) ; défaut : maintenant. */
  e2bAckAt?: string;
}

/** Options du simulateur. */
export interface M6SimulatorOptions {
  /** Port d'écoute (0 = libre). */
  port?: number;
  /** Identité AS2 du simulateur (signature des MDN et accusés, déchiffrement). */
  identity: As2Identity;
  /** Certificat public de BioVigil (vérification, chiffrement des accusés). */
  partnerCertPem: string;
  /** Récepteur AS2 de BioVigil (`/api/v1/m6/inbound/as2`, boucle locale). */
  inboundUrl?: string;
  /** Identifiants AS2 simulés. */
  as2Ids?: { fda?: string; cvp?: string; biovigil?: string };
  /** Délai avant l'envoi des accusés asynchrones (ms). */
  delayMs?: number;
  scenario?: Partial<SimulatorScenario>;
}

/** Trace d'un échange (sans contenu). */
export interface SimulatorEvent {
  at: string;
  kind:
    | 'received'
    | 'mdn_sync'
    | 'mdn_async'
    | 'fda_ack'
    | 'hc_ack_receipt'
    | 'hc_validation_report'
    | 'e2b_ack'
    | 'delivery_error';
  endpoint: 'fda' | 'cvp';
  messageId?: string;
  coreId?: string;
  ackCode?: string;
  detail?: string;
}

/** Simulateur démarré. */
export interface M6Simulator {
  url: string;
  fdaUrl: string;
  cvpUrl: string;
  /** Messages reçus (déchiffrés ; tests seulement). */
  received: ParsedAs2Message[];
  events: SimulatorEvent[];
  setScenario(s: Partial<SimulatorScenario>): void;
  setInboundUrl(url: string): void;
  /** Attend la fin des envois asynchrones en cours. */
  idle(): Promise<void>;
  close(): Promise<void>;
}

const DEFAULT_SCENARIO: SimulatorScenario = { fda: 'ok', cvp: { ackCode: 'AA' } };

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
}

function kid(e: XmlElement | undefined, name: string): XmlElement | undefined {
  return e?.children.find((c): c is XmlElement => typeof c !== 'string' && c.name === name);
}

function textOf(e: XmlElement | undefined): string | undefined {
  const t = e?.children.filter((c): c is string => typeof c === 'string').join('');
  return t?.trim() || undefined;
}

/** Numéro de lot E2B (N.1.2) et syntaxe d'un message reçu. */
export function e2bBatchOf(xml: string): {
  batchNumber: string;
  syntax: 'R3' | 'R2';
  sender?: string;
} {
  const root = parseXml(xml);
  if (root.name === 'ichicsr') {
    const h = kid(root, 'ichicsrmessageheader');
    return {
      batchNumber: textOf(kid(h, 'messagenumb')) ?? 'UNKNOWN',
      syntax: 'R2',
      ...(textOf(kid(h, 'messagesenderidentifier'))
        ? { sender: textOf(kid(h, 'messagesenderidentifier')) as string }
        : {}),
    };
  }
  const id = kid(root, 'id');
  const sender = kid(kid(kid(root, 'sender'), 'device'), 'id');
  return {
    batchNumber: id?.attrs.extension ?? 'UNKNOWN',
    syntax: 'R3',
    ...(sender?.attrs.extension ? { sender: sender.attrs.extension } : {}),
  };
}

/** Démarre le simulateur sur la boucle locale. */
export async function startM6Simulator(options: M6SimulatorOptions): Promise<M6Simulator> {
  const ids = {
    fda: options.as2Ids?.fda ?? 'FDA-ESG-SIM',
    cvp: options.as2Ids?.cvp ?? 'HC-CVP-SIM',
    biovigil: options.as2Ids?.biovigil ?? 'BIOMED-SYNTH',
  };
  let scenario: SimulatorScenario = {
    ...DEFAULT_SCENARIO,
    ...options.scenario,
    cvp: { ...DEFAULT_SCENARIO.cvp, ...options.scenario?.cvp },
  };
  let inboundUrl = options.inboundUrl;
  if (inboundUrl) assertSandboxEndpoint(inboundUrl);
  const received: ParsedAs2Message[] = [];
  const events: SimulatorEvent[] = [];
  const pending = new Set<Promise<void>>();
  let coreSeq = 0;
  const delayMs = options.delayMs ?? 10;
  const log = (e: Omit<SimulatorEvent, 'at'>) =>
    events.push({ at: new Date().toISOString(), ...e });

  /** Envoie un message AS2 (accusé) au récepteur de BioVigil et vérifie le MDN synchrone. */
  async function deliver(
    endpoint: 'fda' | 'cvp',
    payload: string,
    contentType: string,
    subject: string,
  ): Promise<void> {
    if (!inboundUrl) return;
    const url = assertSandboxEndpoint(inboundUrl).toString();
    const msg = buildAs2Message({
      as2From: endpoint === 'fda' ? ids.fda : ids.cvp,
      as2To: ids.biovigil,
      signer: options.identity,
      recipientCertPem: options.partnerCertPem,
      payload: Buffer.from(payload, 'utf8'),
      contentType,
      subject,
    });
    try {
      const res = await fetch(url, { method: 'POST', headers: msg.headers, body: msg.body });
      const body = Buffer.from(await res.arrayBuffer());
      const headers = Object.fromEntries(res.headers.entries());
      if (!res.ok || !isMdnWire(headers)) {
        log({ kind: 'delivery_error', endpoint, detail: `HTTP ${res.status}` });
        return;
      }
      const mdn = parseMdn({ headers, body }, options.partnerCertPem);
      if (!mdn.processed || !mdn.signatureValid) {
        log({ kind: 'delivery_error', endpoint, detail: `MDN ${mdn.disposition}` });
      }
    } catch (e) {
      log({ kind: 'delivery_error', endpoint, detail: (e as Error).message });
    }
  }

  function later(fn: () => Promise<void>): void {
    const p: Promise<void> = new Promise<void>((resolve) => setTimeout(resolve, delayMs))
      .then(fn)
      .catch((e: unknown) => {
        log({ kind: 'delivery_error', endpoint: 'fda', detail: String(e) });
      })
      .finally(() => {
        pending.delete(p);
      });
    pending.add(p);
  }

  /** MDN pour un message reçu : synchrone (réponse HTTP) ou asynchrone. */
  function answerMdn(
    res: ServerResponse,
    msg: ParsedAs2Message,
    endpoint: 'fda' | 'cvp',
    disposition = 'processed',
  ): void {
    const mdn = buildMdn({
      originalMessageId: msg.messageId,
      from: endpoint === 'fda' ? ids.fda : ids.cvp,
      to: msg.as2From,
      mic: msg.mic,
      disposition,
      signer: options.identity,
      reportingUa: 'BioVigil-M6-Simulator',
    });
    const asyncUrl = msg.asyncMdnUrl;
    if (asyncUrl) {
      res.writeHead(200, { 'content-type': 'text/plain' }).end('OK');
      later(async () => {
        await fetch(assertSandboxEndpoint(asyncUrl).toString(), {
          method: 'POST',
          headers: mdn.headers,
          body: mdn.body,
        });
        log({ kind: 'mdn_async', endpoint, messageId: msg.messageId });
      });
      return;
    }
    res.writeHead(200, mdn.headers).end(mdn.body);
    log({ kind: 'mdn_sync', endpoint, messageId: msg.messageId });
  }

  async function onFda(req: IncomingMessage, res: ServerResponse, body: Buffer): Promise<void> {
    const s = scenario;
    if (s.fda === 'http_503') {
      res.writeHead(503).end();
      return;
    }
    const msg = parseAs2Message(
      { headers: req.headers, body },
      { identity: options.identity, partnerCertPem: options.partnerCertPem },
    );
    received.push(msg);
    log({ kind: 'received', endpoint: 'fda', messageId: msg.messageId });
    if (!msg.signatureValid) {
      answerMdn(res, msg, 'fda', 'processed/error: authentication-failed');
      return;
    }
    if (s.fda === 'no_mdn') {
      res.writeHead(200, { 'content-type': 'text/plain' }).end('OK');
      return;
    }
    if (s.fda === 'mdn_error') {
      answerMdn(res, msg, 'fda', 'processed/error: unexpected-processing-error');
      return;
    }
    answerMdn(res, msg, 'fda');
    if (s.fda === 'no_fda_ack') return;
    coreSeq += 1;
    const coreId = `SIM-CORE-${String(coreSeq).padStart(6, '0')}`;
    later(async () => {
      await deliver(
        'fda',
        buildSimulatedAck('FDA-ACK', {
          'Original-Message-ID': msg.messageId,
          'Core-ID': coreId,
          Center: msg.subject?.includes('CVP') ? 'CVP' : 'HC',
          Timestamp: new Date().toISOString(),
        }),
        'text/plain',
        `FDA ACK ${coreId}`,
      );
      log({ kind: 'fda_ack', endpoint: 'fda', messageId: msg.messageId, coreId });
      if (s.fda === 'no_hc_ack') return;
      const receiptAt = s.hcReceiptAt ?? new Date().toISOString();
      await deliver(
        'fda',
        buildSimulatedAck('HC-ACK-RECEIPT', { 'Core-ID': coreId, 'Receipt-Timestamp': receiptAt }),
        'text/plain',
        `HC ACK Receipt ${coreId}`,
      );
      log({ kind: 'hc_ack_receipt', endpoint: 'fda', coreId });
      if (s.fda === 'hc_reject' || s.fda === 'out_of_sequence') {
        await deliver(
          'fda',
          buildSimulatedAck('HC-VALIDATION-REPORT', {
            'Core-ID': coreId,
            Result: 'FAIL',
            Error: s.fda === 'out_of_sequence' ? 'A07 Sequence Numbering' : 'NONECTD-A03b',
          }),
          'text/plain',
          `HC validation report ${coreId}`,
        );
        log({ kind: 'hc_validation_report', endpoint: 'fda', coreId });
      }
    });
  }

  async function onCvp(req: IncomingMessage, res: ServerResponse, body: Buffer): Promise<void> {
    const s = scenario.cvp;
    if (s.http503) {
      res.writeHead(503).end();
      return;
    }
    const msg = parseAs2Message(
      { headers: req.headers, body },
      { identity: options.identity, partnerCertPem: options.partnerCertPem },
    );
    received.push(msg);
    log({ kind: 'received', endpoint: 'cvp', messageId: msg.messageId });
    if (!msg.signatureValid) {
      answerMdn(res, msg, 'cvp', 'processed/error: authentication-failed');
      return;
    }
    answerMdn(res, msg, 'cvp');
    if (s.noAck) return;
    const { batchNumber, syntax, sender } = e2bBatchOf(msg.payload.toString('utf8'));
    const at = new Date(scenario.e2bAckAt ?? Date.now());
    const ackInput = {
      ackBatchNumber: `CVP-ACK-${batchNumber}`,
      senderId: ids.cvp,
      receiverId: sender ?? ids.biovigil,
      creationTime: toHl7Ts(at),
      ackedBatchNumber: batchNumber,
      batchCode: s.ackCode,
      ...(s.ackCode === 'AA'
        ? {}
        : { batchComment: s.ackCode === 'AR' ? 'SIM: rejet du lot' : 'SIM: erreurs' }),
      messages: [],
    };
    const xml = (s.syntax ?? syntax) === 'R2' ? serializeAckR2(ackInput) : serializeAckR3(ackInput);
    later(async () => {
      await deliver('cvp', xml, 'application/xml', `E2B ACK ${batchNumber}`);
      log({ kind: 'e2b_ack', endpoint: 'cvp', ackCode: s.ackCode, messageId: msg.messageId });
    });
  }

  const server: Server = createServer((req, res) => {
    void (async () => {
      try {
        const body = await readBody(req);
        const path = (req.url ?? '/').split('?')[0];
        if (req.method === 'GET' && path === '/_sim/health') {
          res
            .writeHead(200, { 'content-type': 'application/json' })
            .end(JSON.stringify({ status: 'ok', format: SIMULATED_ACK_MAGIC, scenario }));
        } else if (req.method === 'POST' && path === '/_sim/scenario') {
          scenario = {
            ...scenario,
            ...(JSON.parse(body.toString('utf8')) as Partial<SimulatorScenario>),
          };
          res.writeHead(204).end();
        } else if (req.method === 'POST' && path === '/fda/as2') {
          await onFda(req, res, body);
        } else if (req.method === 'POST' && path === '/cvp/as2') {
          await onCvp(req, res, body);
        } else {
          res.writeHead(404).end();
        }
      } catch (e) {
        if (!res.headersSent) res.writeHead(400, { 'content-type': 'text/plain' });
        res.end(`SIM_ERROR ${(e as Error).message}`);
      }
    })();
  });
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  return {
    url,
    fdaUrl: `${url}/fda/as2`,
    cvpUrl: `${url}/cvp/as2`,
    received,
    events,
    setScenario: (s) => {
      scenario = { ...scenario, ...s, cvp: { ...scenario.cvp, ...s.cvp } };
    },
    setInboundUrl: (u) => {
      assertSandboxEndpoint(u);
      inboundUrl = u;
    },
    idle: async () => {
      while (pending.size > 0) await Promise.all([...pending]);
    },
    close: async () => {
      while (pending.size > 0) await Promise.all([...pending]);
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
    },
  };
}
