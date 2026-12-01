/**
 * Soumissions de M4 vers M6 (INT-02 : `POST /api/v1/m6/submissions`, jamais par événement) et
 * destinations réglementaires (M4 §11.1). M4 prépare le contenu et la preuve ; M6 assure le
 * transport. **Mode paquet seulement** : M4 ne demande jamais de mode direct et aucun envoi réel
 * n'est fait (`m4.destinations.real_send_enabled = false`).
 *
 * Adresses et canaux : valeurs prudentes de QO-32, QO-41 et QO-45 (désactivables par
 * destination), consignées dans l'audit et la preuve ; elles ne déclenchent aucun envoi.
 *
 * @packageDocumentation
 */
import type {
  EntityRef,
  RequestContext,
  SubmissionAuthority,
  SubmissionChannel,
  UUID,
} from '@biovigil/contracts';
import type { M6CreateSubmissionResponse } from '@biovigil/contracts/m6';

/** Corps d'une demande de soumission à M6 (sous-ensemble de `m6CreateSubmissionBodySchema`). */
export interface M4SubmissionRequest {
  sourceModule: 'm4';
  sourceRef: string;
  sourceEntity?: EntityRef;
  authority: SubmissionAuthority;
  channelHint?: SubmissionChannel;
  documentVersionIds: UUID[];
  deadlineId?: UUID;
}

/** Résultat utile à M4. */
export interface M4SubmissionResult {
  submissionId: UUID;
  deliveryMode: 'direct' | 'package';
  replayed: boolean;
}

/** Port des soumissions (adaptateur en cours de processus, HTTP, ou doublure de test). */
export interface M4SubmissionPort {
  request(body: M4SubmissionRequest): Promise<M4SubmissionResult>;
}

/** Service de M6 appelé en cours de processus (`SubmissionService.request`). */
export interface M6SubmissionRequester {
  request(ctx: RequestContext, raw: unknown): Promise<{ body: M6CreateSubmissionResponse }>;
}

/**
 * Adaptateur en cours de processus : appelle le service de M6 avec le compte de service de M4
 * (`svc_m4_*`, M0-15), exactement comme `POST /api/v1/m6/submissions`.
 */
export class InProcessM6SubmissionPort implements M4SubmissionPort {
  constructor(
    private readonly m6: M6SubmissionRequester,
    private readonly serviceContext: () => RequestContext,
  ) {}

  async request(body: M4SubmissionRequest): Promise<M4SubmissionResult> {
    const { body: res } = await this.m6.request(this.serviceContext(), body);
    return {
      submissionId: res.submission.id as UUID,
      deliveryMode: res.deliveryMode,
      replayed: res.replayed,
    };
  }
}

/** Adaptateur HTTP vers `POST /api/v1/m6/submissions` (compte de service, jeton court). */
export class HttpM6SubmissionPort implements M4SubmissionPort {
  constructor(
    private readonly baseUrl: string,
    private readonly token: () => Promise<string>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async request(body: M4SubmissionRequest): Promise<M4SubmissionResult> {
    const res = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, '')}/api/v1/m6/submissions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${await this.token()}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`M6 a refusé la soumission (HTTP ${res.status})`);
    const json = (await res.json()) as M6CreateSubmissionResponse;
    return {
      submissionId: json.submission.id as UUID,
      deliveryMode: json.deliveryMode,
      replayed: json.replayed,
    };
  }
}

/** Doublure de test : enregistre les demandes et rend un identifiant stable par `sourceRef`. */
export class RecordingSubmissionPort implements M4SubmissionPort {
  readonly requests: M4SubmissionRequest[] = [];
  private readonly ids = new Map<string, UUID>();
  private counter = 0;

  async request(body: M4SubmissionRequest): Promise<M4SubmissionResult> {
    const existing = this.ids.get(body.sourceRef);
    if (existing) return { submissionId: existing, deliveryMode: 'package', replayed: true };
    this.requests.push(body);
    this.counter += 1;
    const id =
      `019acb00-0000-7000-9000-${(0x4f0000 + this.counter).toString(16).padStart(12, '0')}` as UUID;
    this.ids.set(body.sourceRef, id);
    return { submissionId: id, deliveryMode: 'package', replayed: false };
  }
}

/** Destination réglementaire de M4 (§11.1). */
export interface M4Destination {
  key: string;
  authority: SubmissionAuthority;
  /** Indice de canal (absent : canal par défaut de M6 pour l'autorité). */
  channel?: SubmissionChannel;
  /** Adresses connues (valeur prudente : toutes les adresses connues, QO-32). */
  addresses: string[];
  /** Question ouverte qui motive les adresses. */
  openQuestion?: string;
  /** Destination active (désactivable par paramètre ; aucun envoi réel dans tous les cas). */
  enabled: boolean;
}

/**
 * Destinations de M4 avec leurs valeurs prudentes (M4 §2, §11.1). Le transport est confié à M6
 * en mode paquet : ces adresses sont informatives (préparation du paquet et preuve).
 */
export const M4_DESTINATIONS: readonly M4Destination[] = [
  {
    key: 'recall_hc_roeb',
    authority: 'HC_ROEB',
    channel: 'email',
    addresses: ['qoc-coq@hc-sc.gc.ca'],
    openQuestion: 'QO-41',
    enabled: true,
  },
  {
    key: 'rsd_loss_theft',
    authority: 'HC_OCS',
    channel: 'email',
    addresses: ['ocs.reporting-rapporter.bsc@hc-sc.gc.ca'],
    enabled: true,
  },
  {
    key: 'rsd_monthly_report',
    authority: 'HC_OCS',
    channel: 'email',
    addresses: ['ocscontrolleddrugsreport-rapportsustancescontrolleesbsc@hc-sc.gc.ca'],
    openQuestion: 'QO-35',
    enabled: true,
  },
  {
    key: 'rsd_destruction',
    authority: 'HC_OCS',
    channel: 'email',
    addresses: ['destructions@hc-sc.gc.ca'],
    enabled: true,
  },
  {
    key: 'rsd_suspicious_tx',
    authority: 'HC_OCS',
    channel: 'email',
    addresses: ['compliance-conformite@hc-sc.gc.ca'],
    enabled: true,
  },
  {
    key: 'rsd_licence_loss',
    authority: 'HC_OCS',
    channel: 'email',
    addresses: ['cds-sdc@hc-sc.gc.ca', 'hc.cds-sdc.sc@canada.ca'],
    openQuestion: 'QO-32',
    enabled: true,
  },
  {
    key: 'rsd_permit_loss',
    authority: 'HC_OCS',
    channel: 'email',
    addresses: ['permitspermis@hc-sc.gc.ca', 'hc.permitspermis.sc@canada.ca'],
    openQuestion: 'QO-32',
    enabled: true,
  },
  {
    key: 'shortage_minister',
    authority: 'HC_SHORTAGES',
    // Courriel en repli admis par M6 pour HC_SHORTAGES (QO-45 ; décision
    // 2026-11-29-m4-routes-ajoutees §5).
    channel: 'email',
    addresses: ['drug.shortages-penurie.de.medicament@hc-sc.gc.ca'],
    openQuestion: 'QO-45',
    enabled: true,
  },
  {
    // Avis de pénurie, cessation ou rappel d'un DIN inscrit (REQ-M4-035, à confirmer : QO-45).
    key: 'ramq_supply_notice',
    authority: 'RAMQ',
    channel: 'email',
    addresses: [],
    openQuestion: 'QO-45',
    enabled: true,
  },
  {
    key: 'ramq_stock_info',
    authority: 'RAMQ',
    channel: 'email',
    addresses: [],
    openQuestion: 'QO-45',
    enabled: true,
  },
];

/** Destination par clé. */
export function m4Destination(key: string): M4Destination {
  const d = M4_DESTINATIONS.find((x) => x.key === key);
  if (!d) throw new Error(`destination M4 inconnue : ${key}`);
  return d;
}
