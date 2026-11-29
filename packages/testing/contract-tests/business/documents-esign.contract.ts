/**
 * Suites de contrat de `DocumentService` (machine d'états M0 §3.2) et d'`EsignService`
 * (DC-M0-ESIGN : défi + jeton OIDC frais, `auth_time` ≤ 120 s, refus des comptes de service).
 *
 * @packageDocumentation
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type {
  DocumentService,
  EsignService,
  RequestContext,
  SignatureChallenge,
  SignatureMeaning,
  UUID,
} from '@biovigil/contracts';
import { HEX64, expectBiovigilError, syntheticEntity, type Setup } from './support.js';

/** Options d'un jeton de réauthentification de test. */
export interface IdTokenOptions {
  /** Âge de l'authentification en secondes (défaut 0). */
  authAgeSeconds?: number;
  /** Défaut `true`. */
  mfa?: boolean;
  /** Remplace le nonce du défi (test de rejeu). */
  nonce?: string;
  /** Identité portée par le jeton (défaut : l'acteur du contexte). */
  subject?: UUID;
}

/** Configuration commune des suites documents et signatures. */
export interface DocumentsEsignSetup {
  documents: DocumentService;
  esign: EsignService;
  /**
   * Trois utilisateurs humains distincts ayant les permissions documentaires ; l'approbateur a
   * aussi `core.document.retire` et `core.legal_hold.manage`.
   */
  author: RequestContext;
  reviewer: RequestContext;
  approver: RequestContext;
  /** Compte de service (M6) autorisé à `markSubmitted`. */
  service: RequestContext;
  /** Jeton OIDC de réauthentification pour un défi (IdP de test). */
  idTokenFor(
    ctx: RequestContext,
    challenge: SignatureChallenge,
    opts?: IdTokenOptions,
  ): string | Promise<string>;
  /** Avance l'horloge de l'implémentation. */
  advanceClock(ms: number): void;
}

async function signAs(
  s: DocumentsEsignSetup,
  ctx: RequestContext,
  versionId: UUID,
  meaning: SignatureMeaning,
) {
  const challenge = await s.esign.createChallenge(ctx, {
    target: { kind: 'document_version', documentVersionId: versionId },
    meaning,
  });
  return s.esign.sign(ctx, {
    challengeId: challenge.challengeId,
    idToken: await s.idTokenFor(ctx, challenge),
  });
}

async function newDraft(s: DocumentsEsignSetup) {
  return s.documents.create(s.author, {
    type: 'sop',
    title: 'PNF synthétique de test',
    module: 'm0',
    language: 'fr',
    classificationCode: 'TEST-SOP',
    links: [{ entity: syntheticEntity('m0'), role: 'subject' }],
    source: {
      kind: 'generated',
      tiptapJson: { type: 'doc', content: [{ type: 'paragraph', text: 'Version initiale' }] },
    },
  });
}

async function signedDocument(s: DocumentsEsignSetup) {
  const doc = await newDraft(s);
  const v = doc.currentVersion.id;
  await s.documents.submitForReview(s.author, v);
  await signAs(s, s.reviewer, v, 'reviewed');
  await signAs(s, s.approver, v, 'approved');
  return { doc: await s.documents.get(s.author, doc.id), versionId: v };
}

/** Suite de contrat de `DocumentService`. */
export function documentServiceContract(name: string, setup: Setup<DocumentsEsignSetup>): void {
  describe(`${name} — contrat DocumentService (M0 §3.2)`, () => {
    let s: DocumentsEsignSetup;
    beforeEach(async () => {
      s = await setup();
    });

    it('create : document numéroté, version brouillon', async () => {
      const doc = await newDraft(s);
      expect(doc.number).toMatch(/^BIO-/);
      expect(doc.currentVersion.status).toBe('draft');
      expect(doc.legalHold).toBe(false);
      expect((await s.documents.get(s.author, doc.id)).id).toBe(doc.id);
    });

    it('get : document inconnu → NOT_FOUND', async () => {
      await expectBiovigilError(
        s.documents.get(s.author, '0190a000-0000-7000-8000-ffffffffffff' as UUID),
        'NOT_FOUND',
      );
    });

    it('updateContent : concurrence optimiste (CONFLICT sur révision périmée)', async () => {
      const doc = await newDraft(s);
      const v = doc.currentVersion.id;
      const r1 = await s.documents.updateContent(s.author, v, {
        tiptapJson: { type: 'doc', content: [] },
        revision: 0,
      });
      expect(r1.revision).toBe(1);
      await expectBiovigilError(
        s.documents.updateContent(s.author, v, {
          tiptapJson: { type: 'doc', content: [] },
          revision: 0,
        }),
        'CONFLICT',
      );
    });

    it('@REQ-M0-027 submitForReview : gel et hachage ; contenu verrouillé ; double soumission refusée', async () => {
      const doc = await newDraft(s);
      const v = await s.documents.submitForReview(s.author, doc.currentVersion.id);
      expect(v.status).toBe('in_review');
      expect(v.hashSha256).toMatch(HEX64);
      await expectBiovigilError(
        s.documents.updateContent(s.author, v.id, {
          tiptapJson: { type: 'doc', content: [] },
          revision: 0,
        }),
        'LOCKED',
      );
      await expectBiovigilError(s.documents.submitForReview(s.author, v.id), 'INVALID_STATE');
    });

    it('@REQ-M0-030 reject : motif obligatoire ; retour en brouillon ; signatures invalidées', async () => {
      const doc = await newDraft(s);
      const v = doc.currentVersion.id;
      await s.documents.submitForReview(s.author, v);
      const sig = await signAs(s, s.reviewer, v, 'reviewed');
      await expectBiovigilError(s.documents.reject(s.reviewer, v, '  '), 'REASON_REQUIRED');
      const back = await s.documents.reject(s.reviewer, v, 'Corrections demandées');
      expect(back.status).toBe('draft');
      const sigs = await s.esign.listForTarget({ documentVersionId: v });
      expect(sigs.find((x) => x.id === sig.id)?.invalidatedAt).toBeDefined();
    });

    it('@REQ-M0-016 séparation des tâches : l’auteur ne peut pas réviser ni approuver sa version', async () => {
      const doc = await newDraft(s);
      const v = doc.currentVersion.id;
      await s.documents.submitForReview(s.author, v);
      await expectBiovigilError(signAs(s, s.author, v, 'reviewed'), 'FORBIDDEN');
    });

    it('@REQ-M0-033 plan de signature : revue puis approbation → approved → signed (verrou, rendu PDF/A)', async () => {
      const { doc, versionId } = await signedDocument(s);
      expect(doc.currentVersion.status).toBe('signed');
      expect(doc.currentVersion.lockedAt).toBeDefined();
      expect(doc.currentVersion.renditions.some((r) => r.format === 'pdfa')).toBe(true);
      expect(doc.effectiveVersion?.id).toBe(versionId);
      expect(doc.currentVersion.signatures.map((x) => x.meaning)).toEqual(['reviewed', 'approved']);
    });

    it('approbation avant la revue : étape inattendue refusée', async () => {
      const doc = await newDraft(s);
      const v = doc.currentVersion.id;
      await s.documents.submitForReview(s.author, v);
      await expectBiovigilError(signAs(s, s.approver, v, 'approved'), 'INVALID_STATE');
    });

    it('@REQ-M0-025 newVersion : motif obligatoire ; nouvelle version signée → la précédente superseded', async () => {
      const { doc, versionId } = await signedDocument(s);
      await expectBiovigilError(
        s.documents.newVersion(s.author, doc.id, { kind: 'minor', changeReason: '' }),
        'REASON_REQUIRED',
      );
      const v2 = await s.documents.newVersion(s.author, doc.id, {
        kind: 'minor',
        changeReason: 'Révision annuelle',
      });
      expect(v2.version).not.toBe(doc.currentVersion.version);
      expect(v2.status).toBe('draft');
      await expectBiovigilError(
        s.documents.newVersion(s.author, doc.id, { kind: 'major', changeReason: 'Autre' }),
        'INVALID_STATE',
      );
      await s.documents.submitForReview(s.author, v2.id);
      await signAs(s, s.reviewer, v2.id, 'reviewed');
      await signAs(s, s.approver, v2.id, 'approved');
      const after = await s.documents.get(s.author, doc.id);
      expect(after.effectiveVersion?.id).toBe(v2.id);
      const compare = await s.documents.compare(s.author, versionId, v2.id);
      expect(compare.blocks.length).toBeGreaterThan(0);
    });

    it('markSubmitted : compte de service + signature `submitted` ; refus d’un utilisateur', async () => {
      const { versionId } = await signedDocument(s);
      const submittedSig = await signAs(s, s.approver, versionId, 'submitted');
      const submissionId = '0190a000-0000-7000-8000-00000000abcd' as UUID;
      await expectBiovigilError(
        s.documents.markSubmitted(s.author, versionId, submissionId, submittedSig.id),
        'FORBIDDEN',
      );
      const v = await s.documents.markSubmitted(
        s.service,
        versionId,
        submissionId,
        submittedSig.id,
      );
      expect(v.status).toBe('submitted');
      // Une signature ne sert qu'une fois.
      await expectBiovigilError(
        s.documents.retire(s.approver, versionId, 'Retrait', submittedSig.id),
        'VALIDATION',
      );
    });

    it('retire : motif + signature `approved` fraîche ; brouillon non retirable', async () => {
      const { doc, versionId } = await signedDocument(s);
      const planApproval = doc.currentVersion.signatures.find((x) => x.meaning === 'approved');
      expect(planApproval).toBeDefined();
      // La signature d'approbation du plan ne peut pas servir au retrait.
      await expectBiovigilError(
        s.documents.retire(s.approver, versionId, 'Retrait', planApproval?.id as UUID),
        'VALIDATION',
      );
      const sig = await signAs(s, s.approver, versionId, 'approved');
      await expectBiovigilError(
        s.documents.retire(s.approver, versionId, '', sig.id),
        'REASON_REQUIRED',
      );
      const v = await s.documents.retire(s.approver, versionId, 'Procédure abandonnée', sig.id);
      expect(v.status).toBe('obsolete');
      const draft = await newDraft(s);
      await expectBiovigilError(
        s.documents.retire(s.approver, draft.currentVersion.id, 'x', sig.id),
        'INVALID_STATE',
      );
    });

    it('link / unlink (motif) et listForEntity', async () => {
      const doc = await newDraft(s);
      const entity = syntheticEntity('m4', 'recall');
      await s.documents.link(s.author, doc.id, entity, 'evidence');
      expect((await s.documents.listForEntity(s.author, entity)).map((x) => x.id)).toEqual([
        doc.id,
      ]);
      expect(await s.documents.listForEntity(s.author, entity, { types: ['form'] })).toEqual([]);
      await expectBiovigilError(
        s.documents.unlink(s.author, doc.id, entity, ''),
        'REASON_REQUIRED',
      );
      await s.documents.unlink(s.author, doc.id, entity, 'Rattachement erroné');
      expect(await s.documents.listForEntity(s.author, entity)).toEqual([]);
    });

    it('@REQ-M0-048 gel juridique : pose et levée motivées (`core.legal_hold.manage`)', async () => {
      const doc = await newDraft(s);
      // L'auteur (sans `core.legal_hold.manage`) ne pose pas de gel.
      await expectBiovigilError(
        s.documents.setLegalHold(s.author, { documentIds: [doc.id] }, 'Litige'),
        'FORBIDDEN',
      );
      const { holdId } = await s.documents.setLegalHold(
        s.approver,
        { documentIds: [doc.id] },
        'Litige synthétique',
      );
      expect((await s.documents.get(s.author, doc.id)).legalHold).toBe(true);
      await s.documents.releaseLegalHold(s.approver, holdId, 'Litige clos');
      expect((await s.documents.get(s.author, doc.id)).legalHold).toBe(false);
      await expectBiovigilError(
        s.documents.releaseLegalHold(s.approver, holdId, 'encore'),
        'INVALID_STATE',
      );
    });
  });
}

/** Suite de contrat d'`EsignService`. */
export function esignServiceContract(name: string, setup: Setup<DocumentsEsignSetup>): void {
  describe(`${name} — contrat EsignService (DC-M0-ESIGN)`, () => {
    let s: DocumentsEsignSetup;
    const snapshotTarget = () => ({
      kind: 'entity_snapshot' as const,
      entity: syntheticEntity('m1', 'icsr_case'),
      snapshot: { status: 'ready', version: 3 },
    });
    beforeEach(async () => {
      s = await setup();
    });

    it('défi : hachage figé, énoncé bilingue, URL de réauthentification', async () => {
      const c = await s.esign.createChallenge(s.reviewer, {
        target: snapshotTarget(),
        meaning: 'approved',
      });
      expect(c.targetHash).toMatch(HEX64);
      expect(c.statement.fr.length).toBeGreaterThan(0);
      expect(c.statement.en.length).toBeGreaterThan(0);
      expect(c.reauthUrl).toContain('prompt=login');
      expect(Date.parse(c.expiresAt)).toBeGreaterThan(0);
    });

    it('@REQ-M0-028 @REQ-M0-031 signature avec jeton frais : nom imprimé, signification, date, hachage ; vérifiable', async () => {
      const c = await s.esign.createChallenge(s.reviewer, {
        target: snapshotTarget(),
        meaning: 'approved',
      });
      const sig = await s.esign.sign(s.reviewer, {
        challengeId: c.challengeId,
        idToken: await s.idTokenFor(s.reviewer, c),
        reason: 'Approbation',
      });
      expect(sig.signerUserId).toBe(s.reviewer.actor.id);
      expect(sig.signerPrintedName.length).toBeGreaterThan(0);
      expect(sig.meaning).toBe('approved');
      expect(sig.signedHash).toBe(c.targetHash);
      expect(Date.parse(sig.signedAt)).toBeGreaterThan(0);
      const verification = await s.esign.verify(sig.id);
      expect(verification.valid).toBe(true);
      expect(verification.hashMatches).toBe(true);
    });

    it('@REQ-M0-029 défi à usage unique', async () => {
      const c = await s.esign.createChallenge(s.reviewer, {
        target: snapshotTarget(),
        meaning: 'approved',
      });
      const token = await s.idTokenFor(s.reviewer, c);
      await s.esign.sign(s.reviewer, { challengeId: c.challengeId, idToken: token });
      await expectBiovigilError(
        s.esign.sign(s.reviewer, { challengeId: c.challengeId, idToken: token }),
        'INVALID_STATE',
      );
    });

    it('@REQ-M0-032 auth_time > 120 s : REAUTH_FAILED ; 120 s exactement : accepté', async () => {
      const c1 = await s.esign.createChallenge(s.reviewer, {
        target: snapshotTarget(),
        meaning: 'approved',
      });
      await expectBiovigilError(
        s.esign.sign(s.reviewer, {
          challengeId: c1.challengeId,
          idToken: await s.idTokenFor(s.reviewer, c1, { authAgeSeconds: 121 }),
        }),
        'REAUTH_FAILED',
      );
      const c2 = await s.esign.createChallenge(s.reviewer, {
        target: snapshotTarget(),
        meaning: 'approved',
      });
      const ok = await s.esign.sign(s.reviewer, {
        challengeId: c2.challengeId,
        idToken: await s.idTokenFor(s.reviewer, c2, { authAgeSeconds: 120 }),
      });
      expect(ok.meaning).toBe('approved');
    });

    it('@REQ-M0-032 MFA absente, nonce rejoué ou identité différente : REAUTH_FAILED', async () => {
      const c = await s.esign.createChallenge(s.reviewer, {
        target: snapshotTarget(),
        meaning: 'approved',
      });
      await expectBiovigilError(
        s.esign.sign(s.reviewer, {
          challengeId: c.challengeId,
          idToken: await s.idTokenFor(s.reviewer, c, { mfa: false }),
        }),
        'REAUTH_FAILED',
      );
      await expectBiovigilError(
        s.esign.sign(s.reviewer, {
          challengeId: c.challengeId,
          idToken: await s.idTokenFor(s.reviewer, c, { nonce: 'autre-nonce' }),
        }),
        'REAUTH_FAILED',
      );
      await expectBiovigilError(
        s.esign.sign(s.reviewer, {
          challengeId: c.challengeId,
          idToken: await s.idTokenFor(s.reviewer, c, { subject: s.approver.actor.id }),
        }),
        'REAUTH_FAILED',
      );
    });

    it('@REQ-M0-013 compte de service : ne signe jamais', async () => {
      await expectBiovigilError(
        s.esign.createChallenge(s.service, { target: snapshotTarget(), meaning: 'submitted' }),
        'FORBIDDEN',
      );
      const c = await s.esign.createChallenge(s.reviewer, {
        target: snapshotTarget(),
        meaning: 'approved',
      });
      await expectBiovigilError(
        s.esign.sign(s.service, {
          challengeId: c.challengeId,
          idToken: await s.idTokenFor(s.reviewer, c),
        }),
        'FORBIDDEN',
      );
    });

    it('@REQ-M0-029 une seule signature `submitted` par cible (INT-04)', async () => {
      const target = snapshotTarget();
      const c1 = await s.esign.createChallenge(s.reviewer, { target, meaning: 'submitted' });
      const c2 = await s.esign.createChallenge(s.approver, { target, meaning: 'submitted' });
      await s.esign.sign(s.reviewer, {
        challengeId: c1.challengeId,
        idToken: await s.idTokenFor(s.reviewer, c1),
      });
      await expectBiovigilError(
        s.esign.sign(s.approver, {
          challengeId: c2.challengeId,
          idToken: await s.idTokenFor(s.approver, c2),
        }),
        'CONFLICT',
      );
      await expectBiovigilError(
        s.esign.createChallenge(s.approver, { target, meaning: 'submitted' }),
        'CONFLICT',
      );
      // Une autre signification sur la même cible reste possible.
      const c3 = await s.esign.createChallenge(s.approver, { target, meaning: 'approved' });
      expect(c3.meaning).toBe('approved');
      const { versionId } = await signedDocument(s);
      await signAs(s, s.approver, versionId, 'submitted');
      await expectBiovigilError(signAs(s, s.reviewer, versionId, 'submitted'), 'CONFLICT');
    });

    it('@REQ-M0-032 défi d’un autre utilisateur : refusé', async () => {
      const c = await s.esign.createChallenge(s.reviewer, {
        target: snapshotTarget(),
        meaning: 'approved',
      });
      await expectBiovigilError(
        s.esign.sign(s.approver, {
          challengeId: c.challengeId,
          idToken: await s.idTokenFor(s.approver, c),
        }),
        'FORBIDDEN',
      );
    });

    it('défi expiré : REAUTH_REQUIRED', async () => {
      const c = await s.esign.createChallenge(s.reviewer, {
        target: snapshotTarget(),
        meaning: 'approved',
      });
      s.advanceClock(24 * 3_600_000);
      await expectBiovigilError(
        s.esign.sign(s.reviewer, {
          challengeId: c.challengeId,
          idToken: await s.idTokenFor(s.reviewer, c),
        }),
        'REAUTH_REQUIRED',
      );
    });

    it('@REQ-M0-027 cible modifiée entre le défi et la signature : HASH_MISMATCH', async () => {
      const doc = await s.documents.create(s.author, {
        type: 'report',
        title: 'Rapport synthétique',
        module: 'm0',
        language: 'en',
        classificationCode: 'TEST',
        source: { kind: 'blank' },
      });
      const v = doc.currentVersion.id;
      await s.documents.submitForReview(s.author, v);
      const c = await s.esign.createChallenge(s.reviewer, {
        target: { kind: 'document_version', documentVersionId: v },
        meaning: 'reviewed',
      });
      await s.documents.reject(s.approver, v, 'Retour en rédaction');
      await s.documents.updateContent(s.author, v, {
        tiptapJson: { type: 'doc', content: [{ type: 'paragraph' }] },
        revision: 0,
      });
      await s.documents.submitForReview(s.author, v);
      await expectBiovigilError(
        s.esign.sign(s.reviewer, {
          challengeId: c.challengeId,
          idToken: await s.idTokenFor(s.reviewer, c),
        }),
        'HASH_MISMATCH',
      );
    });

    it('invalidateForVersion : interdit après `signed`', async () => {
      const { versionId } = await signedDocument(s);
      await expectBiovigilError(
        s.esign.invalidateForVersion(
          { ...s.author, tx: s.author.tx ?? ({} as never) },
          versionId,
          'Tentative',
        ),
        'INVALID_STATE',
      );
    });
  });
}
