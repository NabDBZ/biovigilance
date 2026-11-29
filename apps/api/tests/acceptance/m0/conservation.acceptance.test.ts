// Tests d'acceptation M0 (spec §13) — conservation, destruction (M0-29), paquets et garde de
// transfert (M0-28). Titres identiques à `conservation.feature`. Données 100 % synthétiques.
import { createHash, randomUUID } from 'node:crypto';
import JSZip from 'jszip';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { m0Api, type TxClient, type UUID } from '@biovigil/contracts';
import { disposalEligibility } from '@biovigil/documents/retention';
import { safeZipPath, sha256Sums } from '@biovigil/documents/package';
import { SIGNATURE_STATEMENTS } from '@biovigil/testing/business';
import { M0_MANIFEST } from '../../../src/m0-core/platform/index.js';
import { NODE_CODE, seedDocumentFixtures, sopContent } from '../../../test/support/documents.js';
import { hasDatabase } from '../../../test/support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from '../../../test/support/platform.js';

describe('règles pures', () => {
  it('REQ-M0-048 : admissibilité (échéance, durée indéterminée, permanente, gel)', () => {
    const now = new Date('2040-01-01T00:00:00Z');
    const doc = (
      o: Partial<{ retentionUntil: Date | null; legalHold: boolean; lifecycle: string }>,
    ) => ({
      retentionUntil: new Date('2052-03-01T00:00:00Z'),
      legalHold: false,
      lifecycle: 'active',
      ...o,
    });
    expect(disposalEligibility(doc({}), null, now)).toEqual({
      eligible: false,
      reason: 'period_not_elapsed',
    });
    expect(disposalEligibility(doc({ retentionUntil: null }), null, now)).toMatchObject({
      reason: 'indefinite_retention',
    });
    const past = new Date('2030-01-01T00:00:00Z');
    expect(
      disposalEligibility(doc({ retentionUntil: past }), { endAction: 'keep_permanent' }, now),
    ).toMatchObject({
      reason: 'permanent_class',
    });
    expect(
      disposalEligibility(doc({ retentionUntil: past, legalHold: true }), null, now),
    ).toMatchObject({
      reason: 'legal_hold',
    });
    expect(
      disposalEligibility(doc({ retentionUntil: past }), { endAction: 'destroy' }, now),
    ).toEqual({
      eligible: true,
    });
  });

  it('REQ-M0-058 : chemins sûrs dans le ZIP et SHA256SUMS', () => {
    expect(safeZipPath('../../etc/passwd')).toBe('etc/passwd');
    expect(safeZipPath('/abs/x:y.pdf')).toBe('abs/x_y.pdf');
    expect(() => safeZipPath('../..')).toThrow();
    expect(sha256Sums([{ path: 'a.pdf', sha256: 'f'.repeat(64) }])).toBe(
      `${'f'.repeat(64)}  a.pdf\n`,
    );
  });
});

describe.skipIf(!hasDatabase)(
  'Fonctionnalité: Conservation, destruction et export vers un partenaire',
  () => {
    let env: PlatformTestEnv;
    const ids: Record<string, UUID> = {};
    const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];
    const as = (who: string, role: string) => env.as(ids[who]!, [role]);

    const createDoc = async (title: string, confidentiality?: string) => {
      const res = await request(server())
        .post('/api/v1/m0/documents')
        .set(as('writer', 'pv_specialist'))
        .send({
          type: 'sop',
          title,
          module: 'm0',
          language: 'fr',
          classificationCode: NODE_CODE,
          ...(confidentiality ? { confidentiality } : {}),
          source: { kind: 'generated', tiptapJson: sopContent(`${title} : texte synthétique.`) },
        });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      return res.body as { id: UUID; currentVersion: { id: UUID } };
    };

    /** Signature simulée (réauthentification OIDC omise) d'un instantané de la demande. */
    const signDisposal = async (
      disposalId: UUID,
      signer: UUID,
      meaning: 'approved' | 'witnessed',
    ) =>
      env.db.prisma.$transaction(async (tx) => {
        const ctx = {
          actor: { kind: 'user' as const, id: signer, roles: [], permissions: new Set<string>() },
          locale: 'fr' as const,
          correlationId: `sign-${randomUUID()}`,
          tx: tx as unknown as TxClient,
        };
        const row = await tx.disposalRequest.findUniqueOrThrow({ where: { id: disposalId } });
        const canonical = { id: row.id, number: row.number, documentIds: row.documentIds };
        const hash = createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
        const snap = await tx.signedSnapshot.create({
          data: {
            entityModule: 'm0',
            entityType: 'disposal_request',
            entityId: disposalId,
            canonicalJson: canonical,
            hashSha256: hash,
          },
        });
        const ref = await env.platform.audit.record(ctx, {
          action: 'sign',
          entity: { module: 'm0', type: 'disposal_request', id: disposalId },
          after: { meaning, signedHash: hash },
          metadata: { authMethod: 'simulated_test' },
        });
        const now = new Date();
        const sig = await tx.signature.create({
          data: {
            targetKind: 'entity_snapshot',
            snapshotId: snap.id,
            signerUserId: signer,
            signerPrintedName: 'Signataire fictif',
            meaning,
            meaningStatementFr: SIGNATURE_STATEMENTS[meaning].fr,
            meaningStatementEn: SIGNATURE_STATEMENTS[meaning].en,
            signedAt: now,
            authMethod: 'oidc_reauth_mfa',
            authTime: now,
            signedHash: hash,
            auditEventId: ref.id,
          },
        });
        return sig.id as UUID;
      });

    beforeAll(async () => {
      env = await createPlatformTestEnv('m029', {
        app: { modules: [{ manifest: M0_MANIFEST }], referentials: true },
      });
      await seedDocumentFixtures(env.db.prisma);
      ids.writer = await env.user('pv_specialist', 'Camille Rédactrice (synthétique)');
      ids.head = await env.user('pv_head', 'Alex Responsable PV (synthétique)');
      ids.qa = await env.user('qa', 'Dominique AQ (synthétique)');
      ids.privacy = await env.user('privacy_officer', 'Responsable RP fictif');
    }, 240_000);

    afterAll(async () => {
      await env?.close();
    });

    it("@REQ-M0-042 @REQ-M0-048 Scénario: Destruction refusée avant l'échéance", async () => {
      const doc = await createDoc('SOP conservée 25 ans');
      const row = await env.db.prisma.document.findUniqueOrThrow({ where: { id: doc.id } });
      expect(row.retentionClassCode).toBe('PV_RECORDS_25Y');
      expect(row.retentionUntil!.getUTCFullYear() - row.createdAt.getUTCFullYear()).toBe(25);
      const res = await request(server())
        .post('/api/v1/m0/disposals')
        .set(as('head', 'pv_head'))
        .send({ documentIds: [doc.id], justification: 'Fin de conservation (synthétique)' });
      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({
        code: 'RETENTION_HOLD',
        i18nKey: 'errors.retention.period_not_elapsed',
      });
    });

    it('@REQ-M0-048 Scénario: Un gel juridique bloque la destruction', async () => {
      const doc = await createDoc('SOP sous gel');
      await env.db.prisma.document.update({
        where: { id: doc.id },
        data: { retentionUntil: new Date('2020-01-01T00:00:00Z') },
      });
      const hold = await request(server())
        .post('/api/v1/m0/legal-holds')
        .set(as('qa', 'qa'))
        .send({ scope: { documentIds: [doc.id] }, reason: 'Litige synthétique' });
      expect(hold.status).toBe(201);
      const refused = await request(server())
        .post('/api/v1/m0/disposals')
        .set(as('head', 'pv_head'))
        .send({ documentIds: [doc.id], justification: 'Fin de conservation' });
      expect(refused.body.error).toMatchObject({
        code: 'RETENTION_HOLD',
        i18nKey: 'errors.retention.legal_hold',
      });
      const released = await request(server())
        .post(`/api/v1/m0/legal-holds/${hold.body.id as string}/release`)
        .set(as('qa', 'qa'))
        .send({ reason: 'Litige clos' });
      expect(released.status).toBe(200);
      const eligible = await request(server())
        .get('/api/v1/m0/retention/eligible')
        .set(as('head', 'pv_head'));
      expect(eligible.body.map((d: { id: string }) => d.id)).toContain(doc.id);
    });

    it('@REQ-M0-061 @REQ-M0-048 Scénario: Destruction contrôlée avec effacement cryptographique', async () => {
      // Étant donné un document admissible, sans gel juridique
      const doc = await createDoc('Dossier restreint à détruire', 'restricted_pii');
      await env.db.prisma.document.update({
        where: { id: doc.id },
        data: { retentionUntil: new Date('2020-01-01T00:00:00Z') },
      });
      // Un fichier chiffré dans la portée du document (clé de données propre au document).
      const ctx = {
        actor: {
          kind: 'user' as const,
          id: ids.writer!,
          roles: [],
          permissions: new Set<string>(),
        },
        locale: 'fr' as const,
        correlationId: 'seed-file',
      };
      const file = await env.platform.store.put(ctx, {
        bytes: new TextEncoder().encode('Contenu synthétique CANARI-PII-0042'),
        mime: 'text/plain',
        filename: 'annexe.txt',
        encryptionScope: { module: 'm0', type: 'document', id: doc.id },
      });
      await env.db.prisma.documentVersion.update({
        where: { id: doc.currentVersion.id },
        data: { sourceFileId: file.fileId },
      });
      const requested = await request(server())
        .post('/api/v1/m0/disposals')
        .set(as('head', 'pv_head'))
        .send({ documentIds: [doc.id], justification: 'Fin de conservation (synthétique)' });
      expect(requested.status, JSON.stringify(requested.body)).toBe(201);
      const disposal = m0Api.disposalViewSchema.parse(requested.body);
      expect(disposal.number).toMatch(/^BIO-DSP-\d{4}-\d{6}$/);
      // Quand le propriétaire et l'AQ approuvent la destruction par signature
      const self = await request(server())
        .post(`/api/v1/m0/disposals/${disposal.id}/approve`)
        .set(as('head', 'pv_head'))
        .send({ signatureId: await signDisposal(disposal.id, ids.head!, 'approved') });
      expect(self.status).toBe(403);
      const ownerSig = await signDisposal(disposal.id, ids.writer!, 'approved');
      const tooEarly = await request(server())
        .post(`/api/v1/m0/disposals/${disposal.id}/execute`)
        .set(as('qa', 'qa'))
        .send({ signatureId: ownerSig });
      expect(tooEarly.status).toBe(409);
      // Le rédacteur n'a pas `core.disposal.approve` : l'AQ et une seconde personne approuvent.
      const a1 = await request(server())
        .post(`/api/v1/m0/disposals/${disposal.id}/approve`)
        .set(as('qa', 'qa'))
        .send({ signatureId: await signDisposal(disposal.id, ids.qa!, 'approved') });
      expect(a1.body.status).toBe('under_review');
      const a2 = await request(server())
        .post(`/api/v1/m0/disposals/${disposal.id}/approve`)
        .set(as('privacy', 'privacy_officer'))
        .send({ signatureId: await signDisposal(disposal.id, ids.privacy!, 'approved') });
      // `privacy_officer` ne détient pas `core.disposal.approve` : refusé ; second approbateur AQ-PV.
      expect(a2.status).toBe(403);
      ids.qa2 = await env.user('qa', 'Seconde AQ fictive');
      const a3 = await request(server())
        .post(`/api/v1/m0/disposals/${disposal.id}/approve`)
        .set(as('qa2', 'qa'))
        .send({ signatureId: await signDisposal(disposal.id, ids.qa2!, 'approved') });
      expect(a3.body.status).toBe('approved');
      const executed = await request(server())
        .post(`/api/v1/m0/disposals/${disposal.id}/execute`)
        .set(as('qa', 'qa'))
        .send({ signatureId: await signDisposal(disposal.id, ids.qa!, 'witnessed') });
      expect(executed.status, JSON.stringify(executed.body)).toBe(200);
      const done = m0Api.disposalViewSchema.parse(executed.body);
      expect(done.status).toBe('executed');
      // Alors les fichiers sont supprimés et la clé de données est détruite
      const fo = await env.db.prisma.fileObject.findUniqueOrThrow({ where: { id: file.fileId } });
      expect(fo.purgedAt).not.toBeNull();
      const key = await env.db.prisma.$queryRawUnsafe<{ destroyed_at: Date | null }[]>(
        `SELECT destroyed_at FROM encryption_keys WHERE scope_type = 'document' AND scope_id = $1::uuid`,
        doc.id,
      );
      expect(key[0]?.destroyed_at).not.toBeNull();
      // Et une fiche résiduelle et un certificat de destruction subsistent
      const residual = await env.db.prisma.document.findUniqueOrThrow({ where: { id: doc.id } });
      expect(residual.lifecycle).toBe('disposed');
      expect(residual.number).toBeTruthy();
      const version = await env.db.prisma.documentVersion.findUniqueOrThrow({
        where: { id: doc.currentVersion.id },
      });
      expect(version.contentRef).toBeNull();
      expect(done.certificateDocumentId).toBeDefined();
      const cert = await env.db.prisma.document.findUniqueOrThrow({
        where: { id: done.certificateDocumentId! },
      });
      expect(cert.type).toBe('certificate');
      // Et les événements d'audit restent vérifiables
      const chain = await env.platform.audit.verifyChain();
      expect(chain.ok).toBe(true);
      const disposeEvents = await env.db.prisma.auditEvent.findMany({
        where: { action: 'dispose', entityId: doc.id },
      });
      expect(disposeEvents).toHaveLength(1);
    });

    it('@REQ-M0-058 Scénario: Paquet contenant des PII vers un partenaire hors Québec', async () => {
      const org = await env.db.prisma.organization.create({
        data: {
          legalName: 'Partenaire PV fictif (Inde)',
          address: { line1: '1 rue fictive', city: 'Ville fictive', country: 'IN' },
          countryCode: 'IN',
          roles: [],
        },
      });
      const pii = await createDoc('Dossier restreint pour le partenaire', 'restricted_pii');
      const body = {
        name: 'Paquet PV partenaire',
        items: [{ versionId: pii.currentVersion.id, format: 'docx' }],
        destination: { organizationId: org.id },
      };
      const refused = await request(server())
        .post('/api/v1/m0/packages')
        .set(as('head', 'pv_head'))
        .send(body);
      expect(refused.status).toBe(403);
      expect(refused.body.error.code).toBe('TRANSFER_NOT_AUTHORIZED');
      const efvp = await createDoc('EFVP synthétique');
      const agreement = await createDoc('Entente synthétique');
      const auth = await request(server())
        .post('/api/v1/m0/transfer-authorizations')
        .set(as('privacy', 'privacy_officer'))
        .send({
          organizationId: org.id,
          destinationCountry: 'IN',
          purpose: 'Traitement PV délégué (synthétique)',
          efvpDocumentId: efvp.id,
          agreementDocumentId: agreement.id,
        });
      expect(auth.status, JSON.stringify(auth.body)).toBe(201);
      const built = await request(server())
        .post('/api/v1/m0/packages')
        .set(as('head', 'pv_head'))
        .send(body);
      expect(built.status, JSON.stringify(built.body)).toBe(201);
      const pkg = m0Api.packageResponseSchema.parse(built.body);
      expect(pkg.manifest.items).toHaveLength(1);
      const audit = await env.db.prisma.auditEvent.findFirstOrThrow({
        where: { action: 'export', entityType: 'package', entityId: pkg.manifest.packageId },
      });
      expect(audit.metadata).toMatchObject({
        destinationOrganizationId: org.id,
        transferAuthorizationId: auth.body.id,
        containsPii: true,
      });
      // Le ZIP contient le document, le manifeste et SHA256SUMS concordants.
      const stored = await env.platform.store.get(
        {
          ...{
            actor: { kind: 'system', id: ids.head!, roles: [], permissions: new Set() },
            locale: 'fr',
            correlationId: 'read',
          },
        } as never,
        pkg.fileId,
      );
      const chunks: Uint8Array[] = [];
      const reader = stored.stream.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value as Uint8Array);
      }
      const zip = await JSZip.loadAsync(Buffer.concat(chunks));
      const sums = await zip.file('SHA256SUMS')!.async('string');
      const item = pkg.manifest.items[0]!;
      const bytes = await zip.file(item.path)!.async('uint8array');
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(item.sha256);
      expect(sums).toContain(`${item.sha256}  ${item.path}`);
    });
  },
);
