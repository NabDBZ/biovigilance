/**
 * Signatures électroniques de bout en bout (lot M0-25) avec l'émetteur OIDC de développement réel
 * (`prompt=login`, code + PKCE, JWKS) contre PostgreSQL : défi, réauthentification fraîche,
 * signature, vérification, invalidation, déclaration. Données synthétiques seulement.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { ESIGN_DECLARATION, SIGNATURE_STATEMENTS, snapshotHash } from '../src/index.js';
import {
  createEnv,
  createUser,
  createVersion,
  hasDatabase,
  inTx,
  reauthenticate,
  signWith,
  type EsignEnv,
} from './support.js';

async function expectCode(p: Promise<unknown>, code: string, reason?: string) {
  const err = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(isBiovigilError(err), `erreur BiovigilError attendue (${code})`).toBe(true);
  if (!isBiovigilError(err)) return;
  expect(err.code).toBe(code);
  if (reason) expect(err.details?.reason).toBe(reason);
}

const CANARY = 'CANARI-PII-ESIGN-0001';

describe.skipIf(!hasDatabase)('@biovigil/esign — signatures (PostgreSQL + OIDC de dev)', () => {
  let env: EsignEnv;

  beforeAll(async () => {
    env = await createEnv('sign');
  });
  afterAll(async () => {
    await env?.close();
  });

  const docTarget = (id: UUID) => ({ kind: 'document_version' as const, documentVersionId: id });

  async function outbox(name: string) {
    return env.prisma.eventOutbox.findMany({ where: { name }, orderBy: { occurredAt: 'asc' } });
  }

  it('@REQ-M0-027 @REQ-M0-028 @REQ-M0-031 @REQ-M0-032 réauthentification fraîche acceptée : signature liée au hachage, auditée et publiée', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const approver = await createUser(env, ['qa'], { fullName: 'Approbatrice fictive' });
    const v = await createVersion(env, author.id);
    const c = await env.esign.createChallenge(approver.ctx, {
      target: docTarget(v),
      meaning: 'approved',
    });
    const reauthUrl = new URL(c.reauthUrl);
    expect(reauthUrl.searchParams.get('prompt')).toBe('login');
    expect(reauthUrl.searchParams.get('max_age')).toBe('0');
    expect(c.statement).toEqual(SIGNATURE_STATEMENTS.approved);
    const version = await env.prisma.documentVersion.findUniqueOrThrow({ where: { id: v } });
    expect(c.targetHash).toBe(version.hashSha256);
    expect(Date.parse(c.expiresAt) - env.now().getTime()).toBe(300_000);

    const sig = await signWith(env, approver, c, {}, 'Approbation finale');
    expect(sig).toMatchObject({
      signerUserId: approver.id,
      signerPrintedName: 'Approbatrice fictive',
      signerTitle: 'Titre fictif',
      meaning: 'approved',
      statement: SIGNATURE_STATEMENTS.approved,
      signedHash: version.hashSha256,
      signedAt: env.now().toISOString(),
      reason: 'Approbation finale',
    });
    const row = await env.prisma.signature.findUniqueOrThrow({ where: { id: sig.id } });
    expect(row).toMatchObject({
      targetKind: 'document_version',
      documentVersionId: v,
      authMethod: 'oidc_reauth_mfa',
      signedHash: version.hashSha256,
    });
    // Audit dans la transaction : l'événement `sign` désigne la signature.
    const ev = await env.prisma.auditEvent.findUniqueOrThrow({ where: { id: row.auditEventId } });
    expect(ev).toMatchObject({ action: 'sign', entityType: 'signature', entityId: sig.id });
    const applied = await outbox('core.signature.applied');
    expect(applied.at(-1)?.payload).toMatchObject({
      signatureId: sig.id,
      target: { kind: 'document_version', id: v },
      meaning: 'approved',
      signedHash: version.hashSha256,
    });
    const success = await env.prisma.authEvent.findFirst({
      where: { userId: approver.id, type: 'reauth_success' },
    });
    expect(success?.detail).toMatchObject({ purpose: 'esign', mfa: true });
    expect(await env.esign.verify(sig.id)).toEqual({
      valid: true,
      hashMatches: true,
      auditChainOk: true,
      signer: 'Approbatrice fictive',
      signedAt: sig.signedAt,
    });
    expect(await env.esign.listForTarget({ documentVersionId: v })).toHaveLength(1);
  });

  it('@REQ-IA-012 raison réservée à l’enregistrement (QO-IA-07) : stockée, auditée, figée', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const reviewer = await createUser(env, ['pv_head']);
    const v = await createVersion(env, author.id);
    const c = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
    });
    const mention = 'Rédaction assistée par IA : oui, modèle fictif-1, consignes v1';
    const sig = await signWith(env, reviewer, c, {}, mention, { reasonRecordOnly: true });
    expect(sig).toMatchObject({ reason: mention, reasonRecordOnly: true });
    const row = await env.prisma.signature.findUniqueOrThrow({ where: { id: sig.id } });
    expect(row).toMatchObject({ reason: mention, reasonRecordOnly: true });
    const ev = await env.prisma.auditEvent.findUniqueOrThrow({ where: { id: row.auditEventId } });
    expect(ev.after).toMatchObject({ reason: mention, reasonRecordOnly: true });
    expect((await env.esign.listForTarget({ documentVersionId: v }))[0]).toMatchObject({
      reasonRecordOnly: true,
    });
    // Figée avec la signature : le déclencheur d'ajout seulement refuse toute modification.
    await expect(
      env.prisma.signature.update({ where: { id: sig.id }, data: { reasonRecordOnly: false } }),
    ).rejects.toThrow(/BIOVIGIL_APPEND_ONLY/);
    // Sans raison, la marque est sans effet (contrainte `signatures_reason_record_only_chk`).
    const c2 = await env.esign.createChallenge(author.ctx, {
      target: docTarget(await createVersion(env, reviewer.id)),
      meaning: 'reviewed',
    });
    const plain = await signWith(env, author, c2, {}, undefined, { reasonRecordOnly: true });
    expect(plain.reason).toBeUndefined();
    expect(plain.reasonRecordOnly).toBeUndefined();
    expect(
      (await env.prisma.signature.findUniqueOrThrow({ where: { id: plain.id } })).reasonRecordOnly,
    ).toBe(false);
  });

  it('@REQ-M0-032 jeton de 121 s refusé ; 120 s accepté', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const reviewer = await createUser(env, ['pv_head']);
    const v = await createVersion(env, author.id);
    const c1 = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
    });
    await expectCode(
      signWith(env, reviewer, c1, { authTimeOffsetSeconds: -121 }),
      'REAUTH_FAILED',
      'auth_too_old',
    );
    const c2 = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
    });
    const ok = await signWith(env, reviewer, c2, { authTimeOffsetSeconds: -120 });
    expect(ok.meaning).toBe('reviewed');
    const failure = await env.prisma.authEvent.findFirst({
      where: { userId: reviewer.id, type: 'reauth_failure' },
    });
    expect(failure?.detail).toMatchObject({ purpose: 'esign', reason: 'auth_too_old' });
    // L'échec est aussi audité sur le défi.
    const audited = await env.prisma.auditEvent.findFirst({
      where: { entityType: 'signature_challenge', entityId: c1.challengeId, action: 'reauth' },
    });
    expect(audited).not.toBeNull();
  });

  it('@REQ-M0-032 absence de MFA refusée (auth_events.mfa_missing)', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const reviewer = await createUser(env, ['pv_head']);
    const v = await createVersion(env, author.id);
    const c = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
    });
    await expectCode(signWith(env, reviewer, c, { amr: ['pwd'] }), 'REAUTH_FAILED', 'mfa_missing');
    const ev = await env.prisma.authEvent.findFirst({
      where: { userId: reviewer.id, type: 'mfa_missing' },
    });
    expect(ev?.detail).toMatchObject({ purpose: 'esign' });
  });

  it('@REQ-M0-032 jeton d’un autre utilisateur refusé', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const reviewer = await createUser(env, ['pv_head']);
    const other = await createUser(env, ['qa']);
    const v = await createVersion(env, author.id);
    const c = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
    });
    await expectCode(
      signWith(env, reviewer, c, { sub: other.sub }),
      'REAUTH_FAILED',
      'subject_mismatch',
    );
  });

  it('@REQ-M0-032 jeton sans auth_time, nonce étranger et jeton altéré : refusés', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const v = await createVersion(env, author.id);
    const cases = [
      [{ omitAuthTime: true }, 'auth_time_missing'],
      [{ tamper: { nonce: 'nonce-etranger' } }, 'nonce_mismatch'],
      [{ tamper: { foreignKey: true } }, 'id_token_invalid'],
    ] as const;
    for (const [profile, reason] of cases) {
      const reviewer = await createUser(env, ['pv_head']);
      const c = await env.esign.createChallenge(reviewer.ctx, {
        target: docTarget(v),
        meaning: 'reviewed',
      });
      await expectCode(signWith(env, reviewer, c, profile), 'REAUTH_FAILED', reason);
    }
  });

  it('deux échecs de réauthentification en 15 min bloquent la signature 15 min (M0 P3.5)', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const reviewer = await createUser(env, ['pv_head']);
    const v = await createVersion(env, author.id);
    const challenge = () =>
      env.esign.createChallenge(reviewer.ctx, { target: docTarget(v), meaning: 'reviewed' });
    await expectCode(signWith(env, reviewer, await challenge(), { amr: ['pwd'] }), 'REAUTH_FAILED');
    const c2 = await challenge();
    await expectCode(signWith(env, reviewer, c2, { amr: ['pwd'] }), 'REAUTH_FAILED');
    await expectCode(challenge(), 'LOCKED');
    env.advance(14 * 60_000);
    await expectCode(challenge(), 'LOCKED');
    env.advance(61_000);
    const ok = await signWith(env, reviewer, await challenge());
    expect(ok.meaning).toBe('reviewed');
  });

  it('@REQ-M0-029 défi à usage unique ; défi d’un autre utilisateur ; défi expiré', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const reviewer = await createUser(env, ['pv_head']);
    const other = await createUser(env, ['qa']);
    const v = await createVersion(env, author.id);
    const c = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
    });
    const { idToken } = await reauthenticate(env, reviewer, c.reauthUrl);
    await env.esign.sign(reviewer.ctx, { challengeId: c.challengeId, idToken });
    await expectCode(
      env.esign.sign(reviewer.ctx, { challengeId: c.challengeId, idToken }),
      'INVALID_STATE',
    );
    const c2 = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
    });
    const t2 = await reauthenticate(env, reviewer, c2.reauthUrl);
    await expectCode(
      env.esign.sign(other.ctx, { challengeId: c2.challengeId, idToken: t2.idToken }),
      'FORBIDDEN',
    );
    const c3 = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
    });
    const t3 = await reauthenticate(env, reviewer, c3.reauthUrl);
    env.advance(301_000);
    await expectCode(
      env.esign.sign(reviewer.ctx, { challengeId: c3.challengeId, idToken: t3.idToken }),
      'REAUTH_REQUIRED',
    );
    // Réauthentification commencée par un utilisateur, terminée par un autre : refusée.
    const c4 = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
    });
    env.issuer.nextLogin({ sub: reviewer.sub });
    const back = await env.issuer.authorize(c4.reauthUrl);
    await expectCode(
      env.reauth.complete({
        userId: other.id,
        state: back.searchParams.get('state') ?? '',
        code: back.searchParams.get('code') ?? '',
      }),
      'FORBIDDEN',
    );
  });

  it('@REQ-M0-027 @REQ-M0-030 hachage modifié entre le défi et la signature : HASH_MISMATCH', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const reviewer = await createUser(env, ['pv_head']);
    const v = await createVersion(env, author.id);
    const c = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
    });
    // Altération directe en base, déclencheurs contournés (superutilisateur) : depuis M0-24, une
    // modification ordinaire du contenu figé est refusée par la base ; on simule donc une
    // altération malveillante, que le contrôle du hachage à la signature doit détecter.
    await env.prisma.$transaction([
      env.prisma.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`),
      env.prisma.$executeRawUnsafe(
        `UPDATE document_versions SET hash_sha256 = $1 WHERE id = $2::uuid`,
        'f'.repeat(64),
        v,
      ),
    ]);
    await expectCode(signWith(env, reviewer, c), 'HASH_MISMATCH');
    expect(await env.prisma.signature.count({ where: { documentVersionId: v } })).toBe(0);
  });

  it('@REQ-M0-013 @REQ-M0-016 compte de service, « pour le compte de » et admin système : ne signent jamais', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const v = await createVersion(env, author.id);
    const svc = await createUser(env, [], { isServiceAccount: true });
    await expectCode(
      env.esign.createChallenge(svc.ctx, { target: docTarget(v), meaning: 'reviewed' }),
      'FORBIDDEN',
    );
    // Compte de service présenté comme utilisateur : refusé d'après la base.
    await expectCode(
      env.esign.createChallenge(
        { ...svc.ctx, actor: { ...svc.ctx.actor, kind: 'user' } },
        { target: docTarget(v), meaning: 'reviewed' },
      ),
      'FORBIDDEN',
    );
    const reviewer = await createUser(env, ['pv_head']);
    await expectCode(
      env.esign.createChallenge(
        { ...reviewer.ctx, actor: { ...reviewer.ctx.actor, onBehalfOf: author.id } },
        { target: docTarget(v), meaning: 'reviewed' },
      ),
      'FORBIDDEN',
    );
    const admin = await createUser(env, ['admin_system']);
    const err = await env.esign
      .createChallenge(admin.ctx, { target: docTarget(v), meaning: 'reviewed' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.code).toBe('FORBIDDEN');
    expect(isBiovigilError(err) && err.i18nKey).toBe('esign.errors.admin_cannot_sign');
    // Le défi d'un humain ne peut pas être consommé par un compte de service.
    const c = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
    });
    const { idToken } = await reauthenticate(env, reviewer, c.reauthUrl);
    await expectCode(env.esign.sign(svc.ctx, { challengeId: c.challengeId, idToken }), 'FORBIDDEN');
  });

  it('séparation des tâches : l’auteur ne revoit ni n’approuve sa version ; permission exigée', async () => {
    const author = await createUser(env, ['qa']);
    const v = await createVersion(env, author.id);
    await expectCode(
      env.esign.createChallenge(author.ctx, { target: docTarget(v), meaning: 'approved' }),
      'FORBIDDEN',
    );
    await expectCode(
      env.esign.createChallenge(author.ctx, { target: docTarget(v), meaning: 'reviewed' }),
      'FORBIDDEN',
    );
    const specialist = await createUser(env, ['pv_specialist']);
    // `pv_specialist` n'a pas `core.document.approve`.
    await expectCode(
      env.esign.createChallenge(specialist.ctx, { target: docTarget(v), meaning: 'approved' }),
      'FORBIDDEN',
    );
    // Signification sans règle (refus par défaut).
    await expectCode(
      env.esign.createChallenge(specialist.ctx, { target: docTarget(v), meaning: 'witnessed' }),
      'FORBIDDEN',
    );
    // État de version incompatible.
    const draft = await createVersion(env, author.id, 'draft');
    const qa = await createUser(env, ['qa']);
    await expectCode(
      env.esign.createChallenge(qa.ctx, { target: docTarget(draft), meaning: 'approved' }),
      'INVALID_STATE',
    );
  });

  it('plan de signature : étape assignée exigée, puis signée', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const reviewer = await createUser(env, ['pv_head']);
    const outsider = await createUser(env, ['pv_head']);
    const qa = await createUser(env, ['qa']);
    const v = await createVersion(env, author.id);
    const review = await env.prisma.signatureStep.create({
      data: { documentVersionId: v, order: 1, meaning: 'reviewed', assigneeUserId: reviewer.id },
    });
    await env.prisma.signatureStep.create({
      data: { documentVersionId: v, order: 2, meaning: 'approved', assigneeRole: 'qa' },
    });
    await expectCode(
      env.esign.createChallenge(outsider.ctx, { target: docTarget(v), meaning: 'reviewed' }),
      'FORBIDDEN',
    );
    await expectCode(
      env.esign.createChallenge(qa.ctx, { target: docTarget(v), meaning: 'approved' }),
      'INVALID_STATE',
    );
    const c = await env.esign.createChallenge(reviewer.ctx, {
      target: docTarget(v),
      meaning: 'reviewed',
      stepId: review.id as UUID,
    });
    const sig = await signWith(env, reviewer, c);
    const step = await env.prisma.signatureStep.findUniqueOrThrow({ where: { id: review.id } });
    expect(step).toMatchObject({ status: 'signed', signatureId: sig.id });
    const ca = await env.esign.createChallenge(qa.ctx, {
      target: docTarget(v),
      meaning: 'approved',
    });
    await signWith(env, qa, ca);
  });

  it('@REQ-M0-030 invalidation : une seule fois, version draft/in_review/approved, motif obligatoire, publiée', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const reviewer = await createUser(env, ['pv_head']);
    const v = await createVersion(env, author.id);
    const sig = await signWith(
      env,
      reviewer,
      await env.esign.createChallenge(reviewer.ctx, { target: docTarget(v), meaning: 'reviewed' }),
    );
    await expectCode(
      inTx(env, (tx) => env.esign.invalidateForVersion({ ...author.ctx, tx }, v, ' ')),
      'REASON_REQUIRED',
    );
    const n = await inTx(env, (tx) =>
      env.esign.invalidateForVersion({ ...author.ctx, tx }, v, 'Retour en rédaction'),
    );
    expect(n).toBe(1);
    const row = await env.prisma.signature.findUniqueOrThrow({ where: { id: sig.id } });
    expect(row.invalidationReason).toBe('Retour en rédaction');
    expect(row.invalidatedAt).not.toBeNull();
    // Deuxième invalidation : rien à invalider.
    expect(
      await inTx(env, (tx) => env.esign.invalidateForVersion({ ...author.ctx, tx }, v, 'Encore')),
    ).toBe(0);
    // Le déclencheur refuse une seconde invalidation directe.
    await expect(
      env.prisma.signature.update({
        where: { id: sig.id },
        data: { invalidatedAt: new Date(), invalidationReason: 'x' },
      }),
    ).rejects.toThrow(/BIOVIGIL_APPEND_ONLY/);
    const verification = await env.esign.verify(sig.id);
    expect(verification.valid).toBe(false);
    const published = await outbox('core.signature.invalidated');
    expect(published.at(-1)?.payload).toEqual({
      documentVersionId: v,
      count: 1,
      reason: 'Retour en rédaction',
    });
    // Version signée : invalidation interdite.
    const signedVersion = await createVersion(env, author.id, 'signed');
    await expectCode(
      inTx(env, (tx) =>
        env.esign.invalidateForVersion({ ...author.ctx, tx }, signedVersion, 'Interdit'),
      ),
      'INVALID_STATE',
    );
  });

  it('@REQ-M0-027 instantané d’entité calculé côté serveur : PII chiffrées, hachage lié, altération détectée, jamais invalidé', async () => {
    const head = await createUser(env, ['pv_head']);
    const entity = {
      module: 'm1' as const,
      type: 'synthetic_case',
      id: crypto.randomUUID() as UUID,
    };
    const snapshot = { status: 'ready', patient: { initials: CANARY }, version: 3 };
    const c = await env.esign.createChallenge(head.ctx, {
      target: { kind: 'entity_snapshot', entity, snapshot },
      meaning: 'approved',
    });
    const stored = await env.prisma.signedSnapshot.findFirstOrThrow({
      where: { entityId: entity.id },
    });
    expect(JSON.stringify(stored.canonicalJson)).not.toContain(CANARY);
    expect(stored.hashSha256).toBe(c.targetHash);
    expect(snapshotHash(entity, stored.canonicalJson as never)).toBe(c.targetHash);
    const sig = await signWith(env, head, c);
    const row = await env.prisma.signature.findUniqueOrThrow({ where: { id: sig.id } });
    expect(row).toMatchObject({ targetKind: 'entity_snapshot', snapshotId: stored.id });
    expect((await env.esign.verify(sig.id)).valid).toBe(true);
    expect(await env.esign.listForTarget({ snapshotId: stored.id as UUID })).toHaveLength(1);
    // Une signature d'instantané n'est jamais invalidée (déclencheur de M0-04).
    await expect(
      env.prisma.signature.update({
        where: { id: sig.id },
        data: { invalidatedAt: new Date(), invalidationReason: 'x' },
      }),
    ).rejects.toThrow(/BIOVIGIL_APPEND_ONLY/);
    // Altération de l'instantané (propriétaire du schéma) : détectée.
    await env.prisma.$executeRawUnsafe(
      `UPDATE signed_snapshots SET canonical_json = jsonb_set(canonical_json, '{status}', '"draft"') WHERE id = $1::uuid`,
      stored.id,
    );
    const v = await env.esign.verify(sig.id);
    expect(v).toMatchObject({ valid: false, hashMatches: false });
    // Aucun canari dans l'audit ni dans l'outbox.
    const audit = await env.prisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM audit_events WHERE after::text LIKE $1`,
      `%${CANARY}%`,
    );
    expect(audit[0]?.n).toBe(0);
    const out = await env.prisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM event_outbox WHERE payload::text LIKE $1`,
      `%${CANARY}%`,
    );
    expect(out[0]?.n).toBe(0);
    // Type d'entité sans règle : refus par défaut.
    await expectCode(
      env.esign.createChallenge(head.ctx, {
        target: {
          kind: 'entity_snapshot',
          entity: { module: 'm1', type: 'autre_type', id: entity.id },
          snapshot: {},
        },
        meaning: 'approved',
      }),
      'FORBIDDEN',
    );
  });

  it('INT-04 une seule signature `submitted` par cible ; désignation exigée par la politique', async () => {
    const head = await createUser(env, ['pv_head'], { designation: 'pv_head' });
    const head2 = await createUser(env, ['pv_head'], { designation: 'pv_head' });
    const undesignated = await createUser(env, ['pv_head']);
    const entity = {
      module: 'm1' as const,
      type: 'synthetic_case',
      id: crypto.randomUUID() as UUID,
    };
    const target = { kind: 'entity_snapshot' as const, entity, snapshot: { status: 'ready' } };
    await expectCode(
      env.esign.createChallenge(undesignated.ctx, { target, meaning: 'submitted' }),
      'FORBIDDEN',
    );
    const c1 = await env.esign.createChallenge(head.ctx, { target, meaning: 'submitted' });
    const c2 = await env.esign.createChallenge(head2.ctx, { target, meaning: 'submitted' });
    await signWith(env, head, c1);
    await expectCode(signWith(env, head2, c2), 'CONFLICT');
    await expectCode(
      env.esign.createChallenge(head2.ctx, { target, meaning: 'submitted' }),
      'CONFLICT',
    );
    // Version signée : `submitted` une seule fois.
    const author = await createUser(env, ['pv_specialist']);
    const ra = await createUser(env, ['regulatory_affairs']);
    const ra2 = await createUser(env, ['regulatory_affairs']);
    const v = await createVersion(env, author.id, 'signed');
    const s1 = await env.esign.createChallenge(ra.ctx, {
      target: docTarget(v),
      meaning: 'submitted',
    });
    const s2 = await env.esign.createChallenge(ra2.ctx, {
      target: docTarget(v),
      meaning: 'submitted',
    });
    await signWith(env, ra, s1);
    await expectCode(signWith(env, ra2, s2), 'CONFLICT');
  });

  it('INT-04 deux signatures `submitted` concurrentes : une seule réussit', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const v = await createVersion(env, author.id, 'signed');
    const signers = await Promise.all([
      createUser(env, ['regulatory_affairs']),
      createUser(env, ['regulatory_affairs']),
    ]);
    const prepared = [];
    for (const u of signers) {
      const c = await env.esign.createChallenge(u.ctx, {
        target: docTarget(v),
        meaning: 'submitted',
      });
      const { idToken } = await reauthenticate(env, u, c.reauthUrl);
      prepared.push({ u, c, idToken });
    }
    const results = await Promise.allSettled(
      prepared.map((p) =>
        env.esign.sign(p.u.ctx, { challengeId: p.c.challengeId, idToken: p.idToken }),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      await env.prisma.signature.count({ where: { documentVersionId: v, meaning: 'submitted' } }),
    ).toBe(1);
  });

  it('@REQ-M0-021 table signatures en ajout seulement', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const reviewer = await createUser(env, ['pv_head']);
    const v = await createVersion(env, author.id);
    const sig = await signWith(
      env,
      reviewer,
      await env.esign.createChallenge(reviewer.ctx, { target: docTarget(v), meaning: 'reviewed' }),
    );
    await expect(
      env.prisma.signature.update({ where: { id: sig.id }, data: { signedHash: '0'.repeat(64) } }),
    ).rejects.toThrow(/BIOVIGIL_APPEND_ONLY/);
    await expect(
      env.prisma.$executeRawUnsafe('DELETE FROM signatures WHERE id = $1::uuid', sig.id),
    ).rejects.toThrow(/BIOVIGIL_APPEND_ONLY/);
  });
});

describe.skipIf(!hasDatabase)('@biovigil/esign — déclaration de signature', () => {
  let env: EsignEnv;

  beforeAll(async () => {
    env = await createEnv('decl');
  });
  afterAll(async () => {
    await env?.close();
  });

  it('@REQ-M0-026 @REQ-M0-029 déclaration exigée avant la première signature, acceptée après réauthentification', async () => {
    const author = await createUser(env, ['pv_specialist']);
    const reviewer = await createUser(env, ['pv_head'], { declaration: false });
    const v = await createVersion(env, author.id);
    const err = await env.esign
      .createChallenge(reviewer.ctx, {
        target: { kind: 'document_version', documentVersionId: v },
        meaning: 'reviewed',
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.i18nKey).toBe('esign.errors.declaration_required');
    expect(isBiovigilError(err) && err.code).toBe('FORBIDDEN');

    // Sans réauthentification : refus.
    await expectCode(
      env.declaration.accept(reviewer.ctx, { declarationVersion: ESIGN_DECLARATION.version }),
      'REAUTH_REQUIRED',
    );
    // Réauthentification sans MFA : refus.
    const bad = await env.declaration.beginReauth(reviewer.ctx);
    env.issuer.nextLogin({ sub: reviewer.sub, amr: ['pwd'] });
    const backBad = await env.issuer.authorize(bad.reauthUrl);
    const doneBad = await env.reauth.complete({
      userId: reviewer.id,
      state: backBad.searchParams.get('state') ?? '',
      code: backBad.searchParams.get('code') ?? '',
    });
    await expectCode(env.declaration.confirmReauth(reviewer.ctx, doneBad), 'REAUTH_FAILED');

    const start = await env.declaration.beginReauth(reviewer.ctx);
    expect(new URL(start.reauthUrl).searchParams.get('prompt')).toBe('login');
    env.issuer.nextLogin({ sub: reviewer.sub });
    const back = await env.issuer.authorize(start.reauthUrl);
    const done = await env.reauth.complete({
      userId: reviewer.id,
      state: back.searchParams.get('state') ?? '',
      code: back.searchParams.get('code') ?? '',
    });
    expect(done.purpose).toBe('declaration');
    await env.declaration.confirmReauth(reviewer.ctx, done);
    await expectCode(
      env.declaration.accept(reviewer.ctx, { declarationVersion: '0.9' }),
      'VALIDATION',
    );
    // La preuve n'a pas été consommée par le refus de version : nouvelle réauthentification.
    const again = await env.declaration.beginReauth(reviewer.ctx);
    env.issuer.nextLogin({ sub: reviewer.sub });
    const back2 = await env.issuer.authorize(again.reauthUrl);
    await env.declaration.confirmReauth(
      reviewer.ctx,
      await env.reauth.complete({
        userId: reviewer.id,
        state: back2.searchParams.get('state') ?? '',
        code: back2.searchParams.get('code') ?? '',
      }),
    );
    const accepted = await env.declaration.accept(reviewer.ctx, {
      declarationVersion: ESIGN_DECLARATION.version,
    });
    expect(accepted.acceptedAt).toBe(env.now().toISOString());
    const user = await env.prisma.user.findUniqueOrThrow({ where: { id: reviewer.id } });
    expect(user.esignDeclarationVersion).toBe(ESIGN_DECLARATION.version);
    const ev = await env.prisma.eventOutbox.findFirst({
      where: { name: 'core.user.esign_declaration_accepted' },
    });
    expect(ev?.payload).toEqual({
      userId: reviewer.id,
      declarationVersion: ESIGN_DECLARATION.version,
    });
    const audited = await env.prisma.auditEvent.findFirst({
      where: { entityType: 'user', entityId: reviewer.id, action: 'update' },
    });
    expect(audited?.reason).toMatch(/déclaration/);
    // La preuve est à usage unique.
    await expectCode(
      env.declaration.accept(reviewer.ctx, { declarationVersion: ESIGN_DECLARATION.version }),
      'REAUTH_REQUIRED',
    );
    // Désormais, la signature est possible.
    const c = await env.esign.createChallenge(reviewer.ctx, {
      target: { kind: 'document_version', documentVersionId: v },
      meaning: 'reviewed',
    });
    expect((await signWith(env, reviewer, c)).meaning).toBe('reviewed');
  });

  it('@REQ-M0-026 preuve périmée (plus de 120 s après auth_time) : nouvelle réauthentification exigée', async () => {
    const user = await createUser(env, ['pv_head'], { declaration: false });
    const start = await env.declaration.beginReauth(user.ctx);
    env.issuer.nextLogin({ sub: user.sub });
    const back = await env.issuer.authorize(start.reauthUrl);
    await env.declaration.confirmReauth(
      user.ctx,
      await env.reauth.complete({
        userId: user.id,
        state: back.searchParams.get('state') ?? '',
        code: back.searchParams.get('code') ?? '',
      }),
    );
    env.advance(121_000);
    await expectCode(
      env.declaration.accept(user.ctx, { declarationVersion: ESIGN_DECLARATION.version }),
      'REAUTH_REQUIRED',
    );
  });
});
