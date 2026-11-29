/**
 * Client M6 de M2 (lot M2-10 ; INT-02) : création d'une `Submission` par
 * `POST /api/v1/m6/submissions` (jamais par événement), idempotente sur `sourceModule = m2` +
 * `sourceRef`. M2 transmet en **mode paquet** : M6 assemble et valide le paquet, le dépôt CESG est
 * consigné dans M6 ; M2 suit les accusés par les événements `submission.*` (voir
 * {@link registerM6Receipts}). Corps et réponse validés par le contrat de M6.
 *
 * @packageDocumentation
 */
import { BiovigilError, type UUID } from '@biovigil/contracts';
import {
  m6CreateSubmissionBodySchema,
  m6CreateSubmissionResponseSchema,
  type M6CreateSubmissionBody,
} from '@biovigil/contracts/m6';
import type { HttpClientOptions } from '../m1/m1-client.js';

/** Résultat d'une demande de soumission. */
export interface M2SubmissionResult {
  submissionId: UUID;
  replayed: boolean;
  deliveryMode: string;
}

/** Port de soumission vers M6. */
export interface M6SubmissionPort {
  request(body: M6CreateSubmissionBody): Promise<M2SubmissionResult>;
}

/** `fetch` minimal avec corps (POST JSON). */
export type PostLike = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Client HTTP de `POST /api/v1/m6/submissions`. */
export class HttpM6SubmissionClient implements M6SubmissionPort {
  constructor(
    private readonly opts: Omit<HttpClientOptions, 'fetch' | 'pageSize'> & { fetch?: PostLike },
  ) {}

  async request(body: M6CreateSubmissionBody): Promise<M2SubmissionResult> {
    const parsed = m6CreateSubmissionBodySchema.parse(body);
    const doFetch = this.opts.fetch ?? (globalThis.fetch as unknown as PostLike);
    const res = await doFetch(`${this.opts.baseUrl}/api/v1/m6/submissions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...(await this.opts.headers?.()),
      },
      body: JSON.stringify(parsed),
    });
    if (!res.ok) {
      throw new BiovigilError('INVALID_STATE', 'm2.errors.m6_refused', { status: res.status });
    }
    const out = m6CreateSubmissionResponseSchema.safeParse(await res.json());
    if (!out.success) {
      throw new BiovigilError('INVALID_STATE', 'm2.errors.m6_contract_mismatch', {
        issues: out.error.issues.map((i) => `${i.path.join('.')}:${i.code}`).slice(0, 20),
      });
    }
    return {
      submissionId: out.data.submission.id as UUID,
      replayed: out.data.replayed ?? false,
      deliveryMode: out.data.deliveryMode,
    };
  }
}

/**
 * Simulacre de M6 (tests, démonstration) : valide le corps par le contrat, idempotent sur
 * `sourceRef` (même contenu → même soumission ; contenu différent → refus), mode paquet.
 */
export class M6SubmissionsFake implements M6SubmissionPort {
  readonly requests: M6CreateSubmissionBody[] = [];
  private readonly bySource = new Map<string, { id: UUID; body: string }>();
  private n = 0;

  async request(body: M6CreateSubmissionBody): Promise<M2SubmissionResult> {
    const parsed = m6CreateSubmissionBodySchema.parse(body);
    const key = `${parsed.sourceModule}:${parsed.sourceRef}`;
    const json = JSON.stringify(parsed);
    const prev = this.bySource.get(key);
    if (prev) {
      if (prev.body !== json) {
        throw new BiovigilError('CONFLICT', 'm2.errors.m6_refused', { status: 409 });
      }
      return { submissionId: prev.id, replayed: true, deliveryMode: 'package' };
    }
    this.requests.push(parsed);
    this.n += 1;
    const id = `019ac600-0000-7000-8000-${this.n.toString(16).padStart(12, '0')}` as UUID;
    this.bySource.set(key, { id, body: json });
    return { submissionId: id, replayed: false, deliveryMode: 'package' };
  }
}
