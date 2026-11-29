// M6-10 — import et contrôle d'une séquence eCTD produite par un outil externe (HTTP).
// REQ-M6-010, REQ-M6-013, REQ-M6-018 (règles à confirmer sous flag). Données synthétiques.
import { createHash, randomUUID } from 'node:crypto';
import type { UUID } from '@biovigil/contracts';
import { buildZip, synthPdf } from '@biovigil/gateway';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { importSynthRt, seedDossier } from '../../src/m6-submissions/test-support/fixtures.js';
import { startM6TestApp, type M6TestApp } from '../../src/m6-submissions/test-support/http.js';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

const RA = JSON.stringify({ id: randomUUID(), roles: ['regulatory_affairs'] });
const enc = (s: string) => new TextEncoder().encode(s);

describe('M6-10 — séquence eCTD', () => {
  let t: M6TestBed;
  let app: M6TestApp;
  beforeAll(async () => {
    t = createM6TestBed();
    await t.enrollments.seedDefaults(t.system());
    app = await startM6TestApp(t);
  });
  afterAll(async () => app?.close());

  async function packageFor(code: string, lastSequence?: number) {
    const d = await seedDossier(t, code, 'ectd');
    if (lastSequence !== undefined) {
      await t.core.transactions.run(t.system(), (tctx) =>
        t.store.updateDossier(tctx, { ...d, lastSequence }),
      );
    }
    const docId = await t.documents.add({
      bytes: synthPdf(),
      filename: 'x.pdf',
      mime: 'application/pdf',
    });
    const { body } = await t.submissions.request(t.service('m2'), {
      sourceModule: 'm2',
      sourceRef: `asr:${code}`,
      authority: 'HC_MHPD',
      documentVersionIds: [docId],
      dossierId: d.id,
    });
    await importSynthRt(t, body.package.id as UUID, code);
    return body.package.id as UUID;
  }
  async function upload(files: Record<string, Uint8Array>) {
    const zip = buildZip(Object.entries(files).map(([path, bytes]) => ({ path, bytes })));
    return t.core.storage.put(t.system(), {
      bytes: zip,
      mime: 'application/zip',
      filename: 'seq.zip',
    });
  }
  const post = (path: string, body: unknown) =>
    fetch(`${app.url}/api/v1/m6${path}`, {
      method: 'POST',
      headers: { 'x-test-actor': RA, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('@REQ-M6-013 @REQ-M6-018 séquence conforme : reprise telle quelle, règles à confirmer sans constat', async () => {
    const id = await packageFor('e123456', 2);
    const index = enc('<synthetic-index/>');
    const md5 = createHash('md5').update(index).digest('hex');
    const file = await upload({
      'e123456/0003/index.xml': index,
      'e123456/0003/index-md5.txt': enc(md5),
      'e123456/0003/m1/ca/lettre.pdf': synthPdf(),
    });
    const res = await post(`/packages/${id}/ectd-sequence`, { file });
    expect(res.status).toBe(200);
    const pkg = (await res.json()) as {
      id: UUID;
      status: string;
      sequence: string;
      fileCount: number;
    };
    expect(pkg).toMatchObject({ status: 'validated', sequence: '0003', fileCount: 4 });
    const runs = await t.validation.get(t.as('regulatory_affairs'), pkg.id);
    const ectd = runs.latestValidationRuns.find((r) => r.rulesetCode === 'HC_ECTD')!;
    expect(ectd.findings.filter((f) => f.ruleCode.startsWith('ECTD-'))).toEqual([]);
  });

  it('@REQ-M6-010 @REQ-M6-018 séquence inattendue (erreur) ; index absent : avertissement sans flag', async () => {
    const id = await packageFor('e222222');
    const res = await post(`/packages/${id}/ectd-sequence`, {
      file: await upload({ 'e222222/0001/m1/ca/a.pdf': synthPdf() }),
    });
    const pkg = (await res.json()) as { id: UUID; status: string };
    expect(pkg.status).toBe('validation_failed');
    const view = await t.validation.get(t.as('regulatory_affairs'), pkg.id);
    const f = view.latestValidationRuns.find((r) => r.rulesetCode === 'HC_ECTD')!.findings;
    expect(f.map((x) => `${x.ruleCode}:${x.severity}`)).toEqual(
      expect.arrayContaining(['BV-SEQ-01:error', 'ECTD-INDEX:warning', 'ECTD-MD5:warning']),
    );
  });
});
