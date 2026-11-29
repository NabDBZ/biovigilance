/**
 * Interface `As2Transport` (DC-M6-03 ; `01_architecture.md` §2) : tout moteur AS2 (doublure de
 * dev en Node, OpenAS2 ou autre composant libre auto-hébergé) se branche derrière elle. Le choix
 * final du moteur de production reste une **décision ouverte** (DC-M6-03, QO-58) : il sera
 * consigné après essai contre le simulateur.
 *
 * Exigences de la FDA (REQ-M6-006) : envoi signé et chiffré, HTTPS port 4080, en-têtes
 * personnalisés (centre, type de soumission), MDN signé avec condensé du message (MIC).
 *
 * @packageDocumentation
 */

/** Requête d'envoi AS2. */
export interface As2SendRequest {
  /** Point de terminaison du partenaire (bac à sable : boucle locale seulement). */
  endpointUrl: string;
  as2From: string;
  as2To: string;
  subject: string;
  payload: Uint8Array;
  /** Type MIME du contenu (`application/gzip` pour un `.tar.gz`, `application/xml` pour E2B). */
  contentType: string;
  fileName: string;
  /** En-têtes personnalisés de routage (centre, type de soumission ; REQ-M6-006). */
  routingHeaders?: Readonly<Record<string, string>>;
  /** URL du récepteur des MDN asynchrones ; absent = MDN synchrone. */
  asyncMdnUrl?: string;
  /** Message-ID imposé (idempotence d'une reprise) ; généré sinon. */
  messageId?: string;
}

/** MDN analysé (RFC 4130 §7). */
export interface As2Mdn {
  /** Message-ID du message acquitté (`Original-Message-ID`). */
  originalMessageId: string;
  /** `processed` ou `processed/error: …` / `failed/failure: …`. */
  disposition: string;
  /** Vrai si la disposition est `processed` sans erreur ni avertissement. */
  processed: boolean;
  /** Condensé reçu (`Received-Content-MIC`), ex. `base64, sha-256`. */
  receivedMic?: string;
  /** Signature S/MIME du MDN vérifiée contre le certificat du partenaire. */
  signatureValid: boolean;
  /** Message-ID du MDN lui-même. */
  mdnMessageId?: string;
}

/** Résultat d'un envoi (HTTP 2xx). */
export interface As2SendResult {
  messageId: string;
  /** Condensé attendu dans le MDN : `base64, sha-256`. */
  mic: string;
  httpStatus: number;
  /** MDN synchrone reçu dans la réponse HTTP, s'il a été demandé. */
  syncMdn?: { mdn: As2Mdn; raw: Uint8Array };
}

/** Message AS2 entrant décodé (accusé asynchrone : MDN, accusé FDA, ACK Receipt HC, ACK E2B). */
export type As2Inbound =
  | { kind: 'mdn'; mdn: As2Mdn; raw: Uint8Array }
  | {
      kind: 'message';
      messageId: string;
      as2From: string;
      as2To: string;
      subject?: string;
      contentType: string;
      fileName?: string;
      payload: Uint8Array;
      signatureValid: boolean;
      raw: Uint8Array;
      /** Réponse HTTP synchrone à renvoyer (MDN signé) au partenaire. */
      response: { status: number; headers: Record<string, string>; body: Uint8Array };
    };

/** Requête HTTP entrante brute. */
export interface As2HttpRequest {
  headers: Readonly<Record<string, string | string[] | undefined>>;
  body: Uint8Array;
}

/** Erreur de transport (jamais de contenu ni de PII dans le message). */
export class As2TransportError extends Error {
  constructor(
    /** Code technique (ex. `AS2_CONNECTION_REFUSED`, `AS2_HTTP_503`). */
    readonly code: string,
    /** Vrai si l'erreur survient avant toute réception par le partenaire (reprise permise). */
    readonly retryable: boolean,
  ) {
    super(code);
    this.name = 'As2TransportError';
  }
}

/** Transport AS2. */
export interface As2Transport {
  /** Nom du moteur (`node-dev`, `openas2`…), consigné dans l'audit des envois. */
  readonly engine: string;
  send(request: As2SendRequest): Promise<As2SendResult>;
  /** Décode un message AS2 reçu sur `/api/v1/m6/inbound/as2`. */
  receive(request: As2HttpRequest): Promise<As2Inbound>;
}
