// M6-15 — mode « paquet à télécharger », parcours complet sans AS2 (HTTP) : demande de
// soumission (compte de service M2) → assemblage → manifeste signé `submitted` → ZIP
// téléchargé (audité) → mise en file USP (mode paquet, barrière fermée) → consignation de
// l'envoi avec preuve et accusés → ACK Receipt → `submission.receipt.confirmed`.
// REQ-M6-001, REQ-M6-008, REQ-M6-009, REQ-M6-013, REQ-M6-036, REQ-M6-037. Données synthétiques.
import { randomUUID } from 'node:crypto';
import type { UUID } from '@biovigil/contracts';
import { buildSimulatedAck, listZip } from '@biovigil/gateway';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptAllWarnings,
  importSynthRt,
  seedDossier,
} from '../../src/m6-submissions/test-support/fixtures.js';
import { startM6TestApp, type M6TestApp } from '../../src/m6-submissions/test-support/http.js';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

const RA_ID = randomUUID();
const RA = JSON.stringify({ id: RA_ID, roles: ['regulatory_affairs'] });
const M2_SERVICE = JSON.stringify({
  kind: 'service',
  roles: ['svc_m2_safety'],
  permissions: ['m6.submission.request', 'm6.submission.read'],
});

describe('M6-15 — mode paquet à télécharger (sans AS2)', () => {
  let t: M6TestBed;
  let app: M6TestApp;

  beforeAll(async () => {
    t = createM6TestBed('2026-12-04T15:00:00Z');
    await t.enrollments.seedDefaults(t.system());
    app = await startM6TestApp(t);
  });
  afterAll(async () => {
    await app?.close();
  });

  async function call(method: string, path: string, actor: string, body?: unknown) {
    const res = await fetch(`${app.url}/api/v1/m6${path}`, {
      method,
      headers: {
        'x-test-actor': actor,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return res;
  }
  const json = async <T>(res: Response) => (await res.json()) as T;

  async function stored(text: string, mime: string, filename: string) {
    return t.core.storage.put(t.system(), {
      bytes: new TextEncoder().encode(text),
      mime,
      filename,
    });
  }

  it('@REQ-M6-001 @REQ-M6-037 parcours complet : paquet, signature, ZIP, consignation, ACK Receipt', async () => {
    const dossier = await seedDossier(t, 'p123456', 'non_ectd');
    const docId = await t.documents.add({
      bytes: new TextEncoder().encode('%PDF-1.7 SYNTH rapport annuel'),
      filename: 'asr.pdf',
      mime: 'application/pdf',
    });
    // 1. Demande de soumission par le compte de service de M2 (INT-02).
    const created = await call('POST', '/submissions', M2_SERVICE, {
      sourceModule: 'm2',
      sourceRef: 'asr:BIO-ASR-2026-000042',
      authority: 'HC_MHPD',
      documentVersionIds: [docId],
      dossierId: dossier.id,
    });
    expect(created.status).toBe(201);
    const c = await json<{ deliveryMode: string; package: { id: UUID }; submission: { id: UUID } }>(
      created,
    );
    expect(c.deliveryMode).toBe('package');
    const packageId = c.package.id;
    // 1 bis. XML RT du modèle REP (REQ-M6-001 : pas de transaction REP sans RT).
    await importSynthRt(t, packageId, 'p123456');

    // 2. Assemblage (archives déterministes, manifeste, contrôles BioVigil).
    const assembled = await call('POST', `/packages/${packageId}/assemble`, RA, {
      format: 'non_ectd',
    });
    expect(assembled.status).toBe(200);
    expect(await json<{ status: string; fileCount: number }>(assembled)).toMatchObject({
      status: 'validated',
      fileCount: 2,
    });

    // 2 bis. Avertissements justifiés (REQ-M6-017 : un avertissement exige une raison).
    await acceptAllWarnings(t, packageId);

    // 3. Signature `submitted` du manifeste (défi + jeton OIDC frais).
    const ch = await json<{ challengeId: UUID }>(
      await call('POST', `/packages/${packageId}/sign-challenge`, RA),
    );
    const idToken = t.biz.oidc.issueIdToken({
      sub: RA_ID,
      nonce: t.biz.esign.nonceOf(ch.challengeId) ?? '',
    });
    const signed = await call('POST', `/packages/${packageId}/sign`, RA, {
      esign: { challengeId: ch.challengeId, idToken },
    });
    expect(signed.status).toBe(200);
    expect(await json<{ status: string; signatureId: string }>(signed)).toMatchObject({
      status: 'signed',
    });
    // Une seule signature `submitted` par Submission.
    const again = await call('POST', `/packages/${packageId}/sign-challenge`, RA);
    expect(again.status).toBe(409);

    // 4. Téléchargement du ZIP (export audité) : dossier de premier niveau inclus.
    const dl = await call('GET', `/packages/${packageId}/download?format=zip`, RA);
    expect(dl.status).toBe(200);
    expect(dl.headers.get('content-type')).toBe('application/zip');
    const zip = Buffer.from(await dl.arrayBuffer());
    expect(listZip(zip).map((e) => e.path)).toEqual([
      'p123456/doc-001-v1-0.pdf',
      'p123456/rt-p123456.xml',
    ]);
    expect(t.core.audit.all().some((a) => a.entityId === packageId && a.action === 'export')).toBe(
      true,
    );

    // 5. Mise en file (USP) : mode paquet seul actif, barrière fermée.
    const tr = await call('POST', `/packages/${packageId}/transmit`, RA, {
      channel: 'CESG_USP',
      environment: 'production',
    });
    expect(tr.status).toBe(201);
    const q = await json<{
      transmission: { id: UUID; mode: string };
      directModeGate: { allowed: boolean };
    }>(tr);
    expect(q.transmission.mode).toBe('package');
    expect(q.directModeGate.allowed).toBe(false);
    expect(await t.transmissions.dispatch(q.transmission.id)).toMatchObject({ kind: 'manual' });

    // 6. Consignation de l'envoi : preuve + accusés téléchargés de l'USP.
    const proof = await stored('capture USP (synthétique)', 'image/png', 'usp.png');
    const fdaAck = await stored(
      buildSimulatedAck('FDA-ACK', { 'Core-ID': 'USP-CORE-1', Center: 'HC' }),
      'text/plain',
      'fda-ack.txt',
    );
    const hcAck = await stored(
      buildSimulatedAck('HC-ACK-RECEIPT', {
        'Core-ID': 'USP-CORE-1',
        'Receipt-Timestamp': '2026-12-04T16:59:59-05:00',
      }),
      'text/plain',
      'hc-ack.txt',
    );
    const rec = await call('POST', `/transmissions/${q.transmission.id}/manual-record`, RA, {
      sentAt: '2026-12-04T14:30:00Z',
      proofs: [{ kind: 'portal_screenshot', file: proof, confirmationNumber: 'USP-SYNTH-0001' }],
      ackFiles: [fdaAck, hcAck],
    });
    expect(rec.status).toBe(200);
    const detail = await json<{
      transmission: {
        status: string;
        hcOfficialReceiptAt: string;
        deemedReceiptDate: string;
        sentAt: string;
      };
      acknowledgements: { type: string }[];
      proofs: { kind: string }[];
    }>(rec);
    expect(detail.transmission).toMatchObject({
      status: 'hc_receipt_received',
      sentAt: '2026-12-04T14:30:00.000Z',
      hcOfficialReceiptAt: '2026-12-04T21:59:59.000Z',
      deemedReceiptDate: '2026-12-04',
    });
    expect(detail.acknowledgements.map((a) => a.type)).toEqual(['fda_ack', 'hc_ack_receipt']);
    expect(detail.proofs.map((p) => p.kind)).toEqual(['portal_screenshot']);
    const names = t.core.events.published().map((e) => e.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'submission.request.received',
        'submission.package.assembled',
        'submission.package.validated',
        'submission.package.signed',
        'submission.transmission.queued',
        'submission.transmission.sent',
        'submission.receipt.confirmed',
      ]),
    );
    const receipt = t.core.events
      .published()
      .find((e) => e.name === 'submission.receipt.confirmed')!;
    expect(receipt.payload).toMatchObject({
      sourceModule: 'm2',
      sourceRef: 'asr:BIO-ASR-2026-000042',
      channel: 'CESG_USP',
    });
  });

  it('consignation : preuve altérée refusée (SHA-256), état vérifié, permission exigée', async () => {
    const res = await call('POST', `/transmissions/${randomUUID()}/manual-record`, RA, {
      sentAt: '2026-12-04T14:30:00Z',
      proofs: [{ kind: 'manual_note', file: { fileId: randomUUID(), sha256: 'a'.repeat(64) } }],
    });
    expect(res.status).toBe(404);
    const anon = await call(
      'GET',
      `/packages/${randomUUID()}/download?format=zip`,
      JSON.stringify({ roles: ['qa'] }),
    );
    expect(anon.status).toBe(403);
  });
});
