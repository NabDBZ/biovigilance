/**
 * Signatures réelles (`PrismaEsignService`, M0-25) reliées au cycle de vie documentaire (M0-24)
 * dans l'API : défi contrôlé par `DocumentLifecycle.assertCanSign`, réauthentification OIDC
 * (émetteur de développement, MFA simulée), signature puis `onSignatureApplied` dans la même
 * transaction (étape signée, version `approved` à la dernière étape) ; rejet : signatures
 * invalidées par `EsignService` (plus d'accès direct à la table). Données synthétiques.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { documentViewSchema, signatureViewSchema, type UUID } from '@biovigil/contracts';
import {
  ESIGN_DECLARATION,
  InMemoryReauthPendingStore,
  OidcCodeExchanger,
  ReauthCoordinator,
} from '@biovigil/esign';
import { DevOidcIssuer, OidcIdentityProvider } from '@biovigil/identity/oidc';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';
import { NODE_CODE, seedDocumentFixtures, sopContent } from './support/documents.js';

const CLIENT = 'biovigil-api-esign-lifecycle';
const SECRET = 'secret-client-synthetique-0003';

describe.skipIf(!hasDatabase)('INT-D1 : signatures réelles et cycle de vie documentaire', () => {
  let env: PlatformTestEnv;
  let issuer: DevOidcIssuer;
  const ids: Record<string, UUID> = {};
  const subs = new Map<UUID, string>();
  const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];
  const api = (method: 'get' | 'post' | 'put', url: string, who: UUID) =>
    request(server())[method](`/api/v1/m0${url}`).set(env.as(who));

  /** Utilisateur relié à l'émetteur de développement, déclaration de signature acceptée. */
  async function signer(role: string, name: string): Promise<UUID> {
    const id = await env.user(role, name);
    const sub = `synthetic-${role}-${id.slice(-6)}`;
    await env.db.prisma.user.update({
      where: { id },
      data: {
        oidcIssuer: issuer.issuer,
        oidcSubject: sub,
        esignDeclarationVersion: ESIGN_DECLARATION.version,
        esignDeclarationAcceptedAt: new Date(),
      },
    });
    subs.set(id, sub);
    return id;
  }

  /** Défi, réauthentification chez l'IdP, puis signature. */
  async function sign(who: UUID, versionId: UUID, meaning: 'reviewed' | 'approved') {
    const challenge = await api('post', '/esign/challenges', who).send({
      target: { kind: 'document_version', documentVersionId: versionId },
      meaning,
    });
    if (challenge.status !== 201) return challenge;
    issuer.nextLogin({ sub: subs.get(who) ?? '' });
    const back = await issuer.authorize(challenge.body.reauthUrl as string);
    const done = await api('post', '/esign/reauth/complete', who).send({
      state: back.searchParams.get('state'),
      code: back.searchParams.get('code'),
    });
    expect(done.status).toBe(200);
    expect(done.body.purpose).toBe('signature');
    return api('post', '/esign/signatures', who).send({
      challengeId: done.body.challengeId,
      idToken: done.body.idToken,
    });
  }

  async function inReviewVersion(title: string): Promise<UUID> {
    return (await inReview(title)).versionId;
  }

  async function inReview(title: string): Promise<{ documentId: UUID; versionId: UUID }> {
    const created = await api('post', '/documents', ids.writer!).send({
      type: 'sop',
      title,
      module: 'm0',
      language: 'fr',
      classificationCode: NODE_CODE,
      source: { kind: 'generated', tiptapJson: sopContent('Procédure synthétique.') },
    });
    expect(created.status).toBe(201);
    const view = documentViewSchema.parse(created.body);
    const versionId = view.currentVersion.id;
    const review = await api(
      'post',
      `/document-versions/${versionId}/submit-for-review`,
      ids.writer!,
    );
    expect(review.status).toBe(200);
    return { documentId: view.id, versionId };
  }

  beforeAll(async () => {
    issuer = await new DevOidcIssuer({ clientId: CLIENT, clientSecret: SECRET }).start();
    const provider = new OidcIdentityProvider({
      name: 'dev-oidc',
      issuer: issuer.issuer,
      clientId: CLIENT,
      clientSecret: SECRET,
    });
    const reauth = new ReauthCoordinator({
      provider,
      exchanger: new OidcCodeExchanger({
        issuer: issuer.issuer,
        clientId: CLIENT,
        clientSecret: SECRET,
      }),
      pending: new InMemoryReauthPendingStore(),
      redirectUri: 'https://web.example.test/fr/esign/return',
    });
    env = await createPlatformTestEnv('esignlc', { app: { esign: { reauth } } });
    await seedDocumentFixtures(env.db.prisma);
    ids.writer = await signer('pv_specialist', 'Rédactrice fictive');
    ids.qa = await signer('qa', 'Réviseur AQ fictif');
    ids.head = await signer('pv_head', 'Responsable PV fictive');
  }, 120_000);

  afterAll(async () => {
    await env?.close();
    await issuer?.stop();
  });

  it('REQ-M0-026 REQ-M0-027 REQ-M0-031 : revue puis approbation signées ; la version passe à « approved »', async () => {
    const { documentId, versionId: v } = await inReview('SOP fictive signée');
    // L'auteur n'est pas assigné à l'étape de revue : refus du cycle de vie dès le défi.
    const refused = await sign(ids.writer!, v, 'reviewed');
    expect(refused.status).toBe(403);
    // Ordre des significations : l'approbation attend la revue.
    const early = await sign(ids.head!, v, 'approved');
    expect(early.status).toBe(409);

    const reviewed = await sign(ids.qa!, v, 'reviewed');
    expect(reviewed.status).toBe(201);
    expect(signatureViewSchema.parse(reviewed.body).meaning).toBe('reviewed');
    const steps = await env.db.prisma.signatureStep.findMany({
      where: { documentVersionId: v },
      orderBy: { order: 'asc' },
    });
    expect(steps.map((s) => s.status)).toEqual(['signed', 'pending']);
    expect(steps[0]?.signatureId).toBe(reviewed.body.id);

    const approved = await sign(ids.head!, v, 'approved');
    expect(approved.status).toBe(201);
    const version = await env.db.prisma.documentVersion.findUniqueOrThrow({ where: { id: v } });
    // Sans moteur PDF/A dans ce test, la version reste « approved » (rendu par M0-27).
    expect(version.status).toBe('approved');
    const verify = await api('get', `/esign/signatures/${approved.body.id}/verify`, ids.qa!);
    expect(verify.status).toBe(200);
    expect(verify.body).toMatchObject({ valid: true, hashMatches: true, auditChainOk: true });
    // Les signatures vues par le dépôt viennent d'EsignService.
    const doc = documentViewSchema.parse(
      (await api('get', `/documents/${documentId}`, ids.writer!)).body,
    );
    expect(doc.currentVersion.signatures.map((s) => s.meaning)).toEqual(['reviewed', 'approved']);
  });

  it('REQ-M0-030 : un rejet invalide les signatures par EsignService (motif audité)', async () => {
    const v = await inReviewVersion('SOP fictive rejetée');
    const reviewed = await sign(ids.qa!, v, 'reviewed');
    expect(reviewed.status).toBe(201);
    const rejected = await api('post', `/document-versions/${v}/reject`, ids.head!).send({
      reason: 'Contenu fictif à reprendre',
    });
    expect(rejected.status).toBe(200);
    const sig = await env.db.prisma.signature.findUniqueOrThrow({
      where: { id: reviewed.body.id },
    });
    expect(sig.invalidatedAt).not.toBeNull();
    expect(sig.invalidationReason).toBe('Contenu fictif à reprendre');
    const audit = await env.db.prisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM audit_events WHERE entity_id = $1::uuid AND action = 'signature_invalidated'`,
      reviewed.body.id,
    );
    expect(audit[0]?.n).toBe(1);
  });
});
