/**
 * Cycle de vie des versions et plans de signatures par l'API (lot M0-24) : gel et hachage à la
 * soumission en revue, ordre des signatures, séparation des tâches, rejet et invalidation,
 * passage à `approved`, verrou et immuabilité d'une version signée (déclencheur SQL),
 * soumission (M6), nouvelle version et remplacement, retrait ; échéances `CORE_SIGNATURE_STEP`
 * par l'interface `deadlines` (simulacre). Signatures simulées (M0-25 en parallèle).
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  documentViewSchema,
  errorResponseSchema,
  versionViewSchema,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { DocumentLifecycle } from '@biovigil/documents/lifecycle';
import { M0_DEADLINE_RULES } from '../src/m0-core/platform/index.js';
import { InMemoryDeadlineService } from '@biovigil/testing/business';
import { createInMemoryCore, FakeClock } from '@biovigil/testing';
import { devStubToken } from '../src/m0-core/context/authenticator.js';
import { simulateSignature, userContext } from './support/esign.js';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';
import { NODE_CODE, seedDocumentFixtures, sopContent } from './support/documents.js';

describe.skipIf(!hasDatabase)('M0-24 cycle de vie et plans de signatures', () => {
  let env: PlatformTestEnv;
  let lifecycle: DocumentLifecycle;
  // Règles de M0 de l'API (`CORE_SIGNATURE_STEP` avec la preuve `entity_state` des remises à zéro).
  // Horloge du simulacre à l'instant réel : le cycle de vie calcule le jour 0 sur l'horloge
  // réelle ; une horloge fixe (défaut 2026-11-28) rendait `markMet` antérieur au jour 0.
  const deadlines = new InMemoryDeadlineService({
    core: createInMemoryCore({ clock: new FakeClock(new Date()) }),
    rules: M0_DEADLINE_RULES.filter((r) => r.code === 'CORE_SIGNATURE_STEP'),
  });
  const approved: UUID[] = [];
  const ids: Record<string, UUID> = {};
  const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];
  const api = (method: 'get' | 'post' | 'put', url: string, who: UUID) =>
    request(server())[method](`/api/v1/m0${url}`).set(env.as(who));
  const version = async (docId: UUID) =>
    documentViewSchema.parse((await api('get', `/documents/${docId}`, ids.writer!)).body);

  beforeAll(async () => {
    env = await createPlatformTestEnv('doclife', {
      app: { documents: { deadlines, onApproved: (id) => approved.push(id) } },
    });
    await seedDocumentFixtures(env.db.prisma);
    ids.writer = await env.user('pv_specialist', 'Rédactrice fictive');
    ids.qa = await env.user('qa', 'Réviseur AQ fictif');
    ids.head = await env.user('pv_head', 'Responsable PV fictive');
    ids.admin = await env.user('admin_system');
    ids.other = await env.user('pv_specialist');
    lifecycle = env.app.get<DocumentLifecycle>('biovigil:api:DocumentLifecycle');
  });

  afterAll(async () => {
    await env?.close();
  });

  async function createAndSubmit(title: string): Promise<{ docId: UUID; versionId: UUID }> {
    const created = await api('post', '/documents', ids.writer!).send({
      type: 'sop',
      title,
      module: 'm0',
      language: 'fr',
      classificationCode: NODE_CODE,
      source: { kind: 'generated', tiptapJson: sopContent(`Contenu fictif de ${title}.`) },
    });
    expect(created.status).toBe(201);
    const doc = documentViewSchema.parse(created.body);
    const submitted = await api(
      'post',
      `/document-versions/${doc.currentVersion.id}/submit-for-review`,
      ids.writer!,
    );
    expect(submitted.status).toBe(200);
    return { docId: doc.id, versionId: doc.currentVersion.id };
  }

  /** Passage `approved → signed` par le système (rendu PDF/A : M0-27). */
  async function systemCompleteSigning(versionId: UUID) {
    await env.db.prisma.$transaction(async (tx) => {
      await lifecycle.completeSigning(
        {
          actor: {
            kind: 'system',
            id: '00000000-0000-7000-8000-000000000001' as UUID,
            roles: [],
            permissions: new Set(),
          },
          locale: 'fr',
          correlationId: 'corr-system',
          tx: tx as unknown as TxClient,
        },
        versionId,
      );
    });
  }

  it('REQ-M0-034 REQ-M0-037 : soumission en revue — contenu figé, instantané, hachage, échéances ; brouillon verrouillé', async () => {
    const { docId, versionId } = await createAndSubmit('SOP fictive A');
    ids.docA = docId;
    ids.verA = versionId;
    const row = await env.db.prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId } });
    expect(row.status).toBe('in_review');
    expect(row.hashSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row.frozenContent).toEqual(row.contentRef);
    expect(row.mergeSnapshot).toEqual({});
    const locked = await api('put', `/document-versions/${versionId}/content`, ids.writer!).send({
      tiptapJson: sopContent('modification'),
      revision: row.revision,
    });
    expect(locked.status).toBe(423);
    expect(errorResponseSchema.parse(locked.body).error.code).toBe('LOCKED');
    const twice = await api(
      'post',
      `/document-versions/${versionId}/submit-for-review`,
      ids.writer!,
    );
    expect(twice.status).toBe(409);
    const steps = await env.db.prisma.signatureStep.findMany({
      where: { documentVersionId: versionId },
    });
    for (const s of steps) {
      const list = await deadlines.listForEntity({
        module: 'm0',
        type: 'signature_step',
        id: s.id as UUID,
      });
      expect(list.map((d) => [d.rule, d.status])).toEqual([['CORE_SIGNATURE_STEP', 'open']]);
    }
    const outbox = await env.db.prisma.eventOutbox.findMany({
      where: { name: 'core.document_version.status_changed' },
    });
    expect(outbox.map((e) => (e.payload as { to: string }).to)).toEqual(['in_review']);
  });

  it('REQ-M0-016 REQ-M0-031 : ordre des signatures, signataire assigné, séparation des tâches', async () => {
    await expect(
      lifecycle.assertCanSign(userContext(ids.head!), ids.verA!, 'approved'),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(
      lifecycle.assertCanSign(userContext(ids.writer!), ids.verA!, 'reviewed'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      lifecycle.assertCanSign(userContext(ids.admin!), ids.verA!, 'reviewed'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      lifecycle.assertCanSign(userContext(ids.other!), ids.verA!, 'reviewed'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const ok = await lifecycle.assertCanSign(userContext(ids.qa!), ids.verA!, 'reviewed');
    expect(ok.order).toBe(1);
  });

  it('REQ-M0-027 : une signature sur un hachage différent est refusée (HASH_MISMATCH)', async () => {
    await expect(
      simulateSignature(env, lifecycle, {
        signerId: ids.qa!,
        versionId: ids.verA!,
        meaning: 'reviewed',
        printedName: 'Réviseur AQ fictif',
        signedHash: 'f'.repeat(64),
      }),
    ).rejects.toMatchObject({ code: 'HASH_MISMATCH' });
    expect(await env.db.prisma.signature.count()).toBe(0);
  });

  it('REQ-M0-030 : un retrait de la revue pour modification invalide la signature « reviewed », avec motif', async () => {
    const signed = await simulateSignature(env, lifecycle, {
      signerId: ids.qa!,
      versionId: ids.verA!,
      meaning: 'reviewed',
      printedName: 'Réviseur AQ fictif',
    });
    expect(signed.view?.status).toBe('in_review');
    expect(signed.view?.steps[0]).toMatchObject({ meaning: 'reviewed', status: 'signed' });
    const noReason = await api('post', `/document-versions/${ids.verA}/reject`, ids.writer!).send(
      {},
    );
    expect(noReason.status).toBe(400);
    const outsider = await api('post', `/document-versions/${ids.verA}/reject`, ids.other!).send({
      reason: 'x',
    });
    expect(outsider.status).toBe(403);
    const res = await api('post', `/document-versions/${ids.verA}/reject`, ids.writer!).send({
      reason: 'Correction du paragraphe 2 (synthétique)',
    });
    expect(res.status).toBe(200);
    const view = versionViewSchema.parse(res.body);
    expect(view.status).toBe('draft');
    expect(view.hashSha256).toBeUndefined();
    expect(view.signatures).toHaveLength(1);
    expect(view.signatures[0]?.invalidatedAt).toBeDefined();
    expect(view.steps.every((s) => s.status === 'pending')).toBe(true);
    const sig = await env.db.prisma.signature.findFirstOrThrow();
    expect(sig.invalidationReason).toBe('Correction du paragraphe 2 (synthétique)');
    expect(
      await env.db.prisma.eventOutbox.count({ where: { name: 'core.signature.invalidated' } }),
    ).toBe(1);
    const audit = await env.db.prisma.auditEvent.findMany({
      where: { action: 'signature_invalidated' },
    });
    expect(audit).toHaveLength(1);
  });

  it('REQ-M0-030 REQ-M0-033 : rejet motivé par le réviseur (étape « declined »), puis nouvelle revue et approbation', async () => {
    const edit = await api('put', `/document-versions/${ids.verA}/content`, ids.writer!).send({
      tiptapJson: sopContent('Contenu corrigé fictif.'),
      revision: 0,
    });
    expect(edit.status).toBe(200);
    expect(
      (await api('post', `/document-versions/${ids.verA}/submit-for-review`, ids.writer!)).status,
    ).toBe(200);
    const rejected = await api('post', `/document-versions/${ids.verA}/reject`, ids.qa!).send({
      reason: 'Référence manquante (synthétique)',
    });
    expect(rejected.status).toBe(200);
    expect(versionViewSchema.parse(rejected.body).steps[0]?.status).toBe('declined');
    expect(
      (await api('post', `/document-versions/${ids.verA}/submit-for-review`, ids.writer!)).status,
    ).toBe(200);

    await simulateSignature(env, lifecycle, {
      signerId: ids.qa!,
      versionId: ids.verA!,
      meaning: 'reviewed',
      printedName: 'Réviseur AQ fictif',
    });
    const last = await simulateSignature(env, lifecycle, {
      signerId: ids.head!,
      versionId: ids.verA!,
      meaning: 'approved',
      printedName: 'Responsable PV fictive',
      title: 'Responsable de la pharmacovigilance',
    });
    expect(last.view?.status).toBe('approved');
    expect(approved).toEqual([ids.verA]);
    for (const s of await env.db.prisma.signatureStep.findMany({
      where: { documentVersionId: ids.verA! },
    })) {
      const list = await deadlines.listForEntity({
        module: 'm0',
        type: 'signature_step',
        id: s.id as UUID,
      });
      expect(list.at(-1)?.status).toBe('met');
    }
  });

  it('REQ-M0-027 REQ-M0-040 : version signée verrouillée et immuable (LOCKED par l’API, déclencheur SQL en base)', async () => {
    await systemCompleteSigning(ids.verA!);
    const doc = await version(ids.docA!);
    expect(doc.currentVersion.status).toBe('signed');
    expect(doc.currentVersion.lockedAt).toBeDefined();
    expect(doc.effectiveVersion?.id).toBe(ids.verA);
    const put = await api('put', `/document-versions/${ids.verA}/content`, ids.writer!).send({
      tiptapJson: sopContent('après signature'),
      revision: 2,
    });
    expect(put.status).toBe(423);
    await expect(
      env.db.prisma.$executeRawUnsafe(
        `UPDATE document_versions SET frozen_content = '{"type":"doc","content":[]}'::jsonb WHERE id = $1::uuid`,
        ids.verA,
      ),
    ).rejects.toThrow(/BIOVIGIL_IMMUTABLE/);
    await expect(
      env.db.prisma.$executeRawUnsafe(
        `UPDATE document_versions SET status = 'draft' WHERE id = $1::uuid`,
        ids.verA,
      ),
    ).rejects.toThrow(/BIOVIGIL_IMMUTABLE/);
    await expect(
      env.db.prisma.$executeRawUnsafe(
        `DELETE FROM document_versions WHERE id = $1::uuid`,
        ids.verA,
      ),
    ).rejects.toThrow(/BIOVIGIL_IMMUTABLE/);
    await expect(
      env.db.prisma.$executeRawUnsafe(
        `UPDATE signature_steps SET status = 'pending' WHERE document_version_id = $1::uuid`,
        ids.verA,
      ),
    ).rejects.toThrow(/BIOVIGIL_IMMUTABLE/);
    await expect(
      env.db.prisma.$executeRawUnsafe(
        `UPDATE signatures SET invalidated_at = now(), invalidation_reason = 'x' WHERE document_version_id = $1::uuid`,
        ids.verA,
      ),
    ).rejects.toThrow(/BIOVIGIL_APPEND_ONLY/);
  });

  it('REQ-M0-031 : soumission par M6 (compte de service + signature « submitted »)', async () => {
    const sub = await simulateSignature(env, lifecycle, {
      signerId: ids.head!,
      versionId: ids.verA!,
      meaning: 'submitted',
      printedName: 'Responsable PV fictive',
      outsidePlan: true,
    });
    const body = {
      submissionId: '019acb00-0000-7000-8000-00000000f001',
      signatureId: sub.signatureId,
    };
    const asUser = await api(
      'post',
      `/document-versions/${ids.verA}/mark-submitted`,
      ids.writer!,
    ).send(body);
    expect(asUser.status).toBe(403);
    const service = {
      authorization: `Bearer ${devStubToken({
        sub: '019acb00-0000-7000-8000-00000000e006' as UUID,
        kind: 'service',
        permissions: ['m6.submission.mark_sent'],
      })}`,
    };
    const res = await request(server())
      .post(`/api/v1/m0/document-versions/${ids.verA}/mark-submitted`)
      .set(service)
      .send(body);
    expect(res.status).toBe(200);
    expect(versionViewSchema.parse(res.body).status).toBe('submitted');
  });

  it('REQ-M0-033 : nouvelle version majeure (motif), signée, la précédente passe à « superseded » ; retrait signé par l’AQ', async () => {
    const res = await api('post', `/documents/${ids.docA}/versions`, ids.writer!).send({
      kind: 'major',
      changeReason: 'Ajout du suppléant (synthétique)',
    });
    expect(res.status).toBe(201);
    const v2 = versionViewSchema.parse(res.body);
    expect(v2).toMatchObject({ version: '2.0', status: 'draft' });
    expect(
      (await api('post', `/document-versions/${v2.id}/submit-for-review`, ids.writer!)).status,
    ).toBe(200);
    await simulateSignature(env, lifecycle, {
      signerId: ids.qa!,
      versionId: v2.id,
      meaning: 'reviewed',
      printedName: 'Réviseur AQ fictif',
    });
    await simulateSignature(env, lifecycle, {
      signerId: ids.head!,
      versionId: v2.id,
      meaning: 'approved',
      printedName: 'Responsable PV fictive',
    });
    await systemCompleteSigning(v2.id);
    const v1 = await env.db.prisma.documentVersion.findUniqueOrThrow({ where: { id: ids.verA! } });
    expect(v1).toMatchObject({ status: 'superseded', supersededById: v2.id });
    const doc = await version(ids.docA!);
    expect(doc.effectiveVersion?.version).toBe('2.0');
    const history = await env.db.prisma.documentVersion.findMany({
      where: { documentId: ids.docA! },
      orderBy: [{ major: 'asc' }, { minor: 'asc' }],
      select: { version: true, changeReason: true, createdBy: true, status: true },
    });
    expect(history).toEqual([
      { version: '1.0', changeReason: null, createdBy: ids.writer, status: 'superseded' },
      {
        version: '2.0',
        changeReason: 'Ajout du suppléant (synthétique)',
        createdBy: ids.writer,
        status: 'signed',
      },
    ]);

    const qaSig = await simulateSignature(env, lifecycle, {
      signerId: ids.qa!,
      versionId: v2.id,
      meaning: 'approved',
      printedName: 'Réviseur AQ fictif',
      outsidePlan: true,
    });
    const retired = await api('post', `/document-versions/${v2.id}/retire`, ids.qa!).send({
      reason: 'Procédure abandonnée (synthétique)',
      signatureId: qaSig.signatureId,
    });
    expect(retired.status).toBe(200);
    expect(versionViewSchema.parse(retired.body).status).toBe('obsolete');
    expect((await version(ids.docA!)).effectiveVersion).toBeUndefined();
    const again = await api('post', `/document-versions/${v2.id}/retire`, ids.qa!).send({
      reason: 'x',
      signatureId: qaSig.signatureId,
    });
    expect(again.status).toBe(409);
  });
});
