/**
 * Signatures simulées (en attendant `EsignService` de M0-25) : même séquence que le service réel
 * côté serveur — contrôle de l'étape (`assertCanSign`, équivalent de `createChallenge`), puis,
 * dans une transaction : audit `sign`, enregistrement `Signature` (hachage de la version figée),
 * événement `core.signature.applied` et `DocumentLifecycle.onSignatureApplied`. Seule la
 * réauthentification OIDC est omise. Données synthétiques.
 */
import {
  coreSignatureApplied,
  type SignatureMeaning,
  type TxClient,
  type UUID,
  type VersionView,
} from '@biovigil/contracts';
import type { DocumentLifecycle } from '@biovigil/documents/lifecycle';
import { uuidv7 } from '@biovigil/security';
import { SIGNATURE_STATEMENTS } from '@biovigil/testing/business';
import type { PlatformTestEnv } from './platform.js';

/** Contexte de service d'un utilisateur synthétique (rôles lus en base par l'autorisation). */
export function userContext(id: UUID) {
  return {
    actor: { kind: 'user' as const, id, roles: [], permissions: new Set<string>() },
    locale: 'fr' as const,
    correlationId: `corr-sign-${id}`,
  };
}

/** Signature simulée d'une version en revue. */
export async function simulateSignature(
  env: PlatformTestEnv,
  lifecycle: DocumentLifecycle,
  input: {
    signerId: UUID;
    versionId: UUID;
    meaning: SignatureMeaning;
    printedName: string;
    title?: string;
    /** Hachage présenté (par défaut, celui de la version) : permet de simuler une altération. */
    signedHash?: string;
    /** Ne contrôle pas l'étape (signature hors plan : retrait, soumission). */
    outsidePlan?: boolean;
  },
): Promise<{ signatureId: UUID; view?: VersionView }> {
  const ctx = userContext(input.signerId);
  if (!input.outsidePlan) await lifecycle.assertCanSign(ctx, input.versionId, input.meaning);
  return env.db.prisma.$transaction(async (tx) => {
    const tctx = { ...ctx, tx: tx as unknown as TxClient };
    const version = await tx.documentVersion.findUniqueOrThrow({ where: { id: input.versionId } });
    const signedHash = input.signedHash ?? (version.hashSha256 as string);
    const signatureId = uuidv7();
    const ref = await env.platform.audit.record(tctx, {
      action: 'sign',
      entity: { module: 'm0', type: 'document_version', id: input.versionId },
      after: { signatureId, meaning: input.meaning, signedHash },
      metadata: { authMethod: 'simulated_test' },
    });
    const statement = SIGNATURE_STATEMENTS[input.meaning];
    const signedAt = new Date();
    await tx.signature.create({
      data: {
        id: signatureId,
        targetKind: 'document_version',
        documentVersionId: input.versionId,
        signerUserId: input.signerId,
        signerPrintedName: input.printedName,
        ...(input.title ? { signerTitle: input.title } : {}),
        meaning: input.meaning,
        meaningStatementFr: statement.fr,
        meaningStatementEn: statement.en,
        signedAt,
        authMethod: 'oidc_reauth_mfa',
        authTime: signedAt,
        signedHash,
        auditEventId: ref.id,
      },
    });
    await env.platform.events.publish(tctx, coreSignatureApplied, {
      signatureId,
      target: { kind: 'document_version', id: input.versionId },
      meaning: input.meaning,
      signerUserId: input.signerId,
      signedAt: signedAt.toISOString(),
      signedHash,
    });
    if (input.outsidePlan) return { signatureId };
    const view = await lifecycle.onSignatureApplied(tctx, input.versionId, signatureId);
    return { signatureId, view };
  });
}
