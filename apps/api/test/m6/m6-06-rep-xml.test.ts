// M6-06 — import et contrôle du XML REP par l'API (REQ-M6-015, REQ-M6-017 : I06, I09, I11).
// Scénario §13 « Cohérence du XML REP et du dossier ». Données synthétiques.
import { randomUUID } from 'node:crypto';
import type { UUID } from '@biovigil/contracts';
import { M6_REP_TEMPLATE_VERSIONS } from '@biovigil/gateway';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDossier } from '../../src/m6-submissions/test-support/fixtures.js';
import { startM6TestApp, type M6TestApp } from '../../src/m6-submissions/test-support/http.js';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

const RA = JSON.stringify({ id: randomUUID(), roles: ['regulatory_affairs'] });
const M2 = JSON.stringify({
  kind: 'service',
  roles: ['svc_m2_safety'],
  permissions: ['m6.submission.request', 'm6.submission.read'],
});

/** XML RT synthétique (seuls `product_name`, `company_id`, `software_version` viennent de la spec). */
export const synthRt = (code: string, version: string = M6_REP_TEMPLATE_VERSIONS.rt) =>
  `<?xml version="1.0"?><synth_rt><software_version>${version}</software_version><company_id>123456</company_id><product_name>PRODUIT SYNTH</product_name><x>${code}</x></synth_rt>`;

describe('M6-06 — XML REP', () => {
  let t: M6TestBed;
  let app: M6TestApp;
  beforeAll(async () => {
    t = createM6TestBed('2026-12-04T15:00:00Z');
    app = await startM6TestApp(t);
  });
  afterAll(async () => app?.close());
  const call = (method: string, path: string, actor: string, body?: unknown) =>
    fetch(`${app.url}/api/v1/m6${path}`, {
      method,
      headers: { 'x-test-actor': actor, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

  async function packageFor(code: string): Promise<UUID> {
    const dossier = await seedDossier(t, code, 'non_ectd');
    const docId = await t.documents.add({
      bytes: new TextEncoder().encode('%PDF-1.7 SYNTH'),
      filename: 'doc.pdf',
      mime: 'application/pdf',
    });
    const res = await call('POST', '/submissions', M2, {
      sourceModule: 'm2',
      sourceRef: `asr:${randomUUID()}`,
      authority: 'HC_MHPD',
      documentVersionIds: [docId],
      dossierId: dossier.id,
    });
    return ((await res.json()) as { package: { id: UUID } }).package.id;
  }
  async function upload(xml: string) {
    return t.core.storage.put(t.system(), {
      bytes: new TextEncoder().encode(xml),
      mime: 'application/xml',
      filename: 'rt.xml',
    });
  }

  it('@REQ-M6-017 @REQ-M6-015 cohérence du XML REP et du dossier : NONECTD-I06 en erreur', async () => {
    const pkg = await packageFor('p123456');
    const file = await upload(synthRt('p654321'));
    const res = await call('POST', `/packages/${pkg}/rep-xml`, RA, {
      kind: 'rt',
      file,
      fileName: 'rt-synth.xml',
    });
    expect(res.status).toBe(200);
    const a = (await res.json()) as { findings: { ruleCode: string; severity: string }[] };
    expect(a.findings).toContainEqual(
      expect.objectContaining({ ruleCode: 'NONECTD-I06', severity: 'error' }),
    );
  });

  it('@REQ-M6-015 XML conforme rattaché au paquet ; version lue (I11) ; XML mal formé refusé', async () => {
    const pkg = await packageFor('p222222');
    const ok = await call('POST', `/packages/${pkg}/rep-xml`, RA, {
      kind: 'rt',
      file: await upload(synthRt('p222222')),
    });
    const a = (await ok.json()) as {
      templateVersionAccepted: boolean;
      dossierCode: string;
      findings: { severity: string }[];
    };
    expect(a).toMatchObject({ templateVersionAccepted: true, dossierCode: 'p222222' });
    expect(a.findings.filter((f) => f.severity === 'error')).toHaveLength(0);
    expect((await t.store.getPackage(pkg))?.repTemplateVersion).toBe(M6_REP_TEMPLATE_VERSIONS.rt);
    const bad = await call('POST', `/packages/${pkg}/rep-xml`, RA, {
      kind: 'rt',
      file: await upload('<a><b></a>'),
    });
    expect(bad.status).toBe(400);
    const v = await call('POST', `/packages/${pkg}/rep-xml`, RA, {
      kind: 'rt',
      file: await upload(synthRt('p222222', '2001-01-01')),
    });
    const va = (await v.json()) as { findings: { ruleCode: string }[] };
    expect(va.findings.map((f) => f.ruleCode)).toContain('NONECTD-I11');
  });
});
