/**
 * Données de test de M6 : paquet signé synthétique (rangées + charge utile WORM), doublure de
 * transport AS2 programmable. Données 100 % synthétiques.
 *
 * @packageDocumentation
 */
import { createHash, randomUUID } from 'node:crypto';
import type { UUID } from '@biovigil/contracts';
import {
  As2TransportError,
  type As2HttpRequest,
  type As2Inbound,
  type As2SendRequest,
  type As2SendResult,
  type As2Transport,
} from '@biovigil/gateway';
import { newId } from '../common/platform.js';
import { manifestSha256 } from '../packages/manifest.js';
import type { DossierRow, PackageFileRow, PackageRow, SubmissionRow } from '../store/model.js';
import type { M6TestBed } from './setup.js';

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const md5 = (b: Uint8Array) => createHash('md5').update(b).digest('hex');

/** Crée un dossier synthétique. */
export async function seedDossier(
  t: M6TestBed,
  dossierCode = 'e123456',
  format: DossierRow['format'] = 'ectd',
): Promise<DossierRow> {
  const row: DossierRow = {
    id: newId(t.clock),
    dossierCode,
    format,
    kind: 'human_drug',
    status: 'active',
    createdAt: t.clock.now(),
  };
  await t.core.transactions.run(t.system(), (tctx) => t.store.insertDossier(tctx, row));
  return row;
}

/**
 * Crée une soumission et un paquet **signé** synthétiques (charge utile `.tar.gz` factice dans
 * le stockage, manifeste scellé). Contourne l'assembleur (lots M6-07/M6-15).
 */
export async function seedSignedPackage(
  t: M6TestBed,
  opts: {
    dossier?: DossierRow;
    sequence?: string;
    authority?: SubmissionRow['authority'];
    totalBytes?: number;
    payload?: Uint8Array;
  } = {},
): Promise<{ submission: SubmissionRow; pkg: PackageRow; payload: Uint8Array }> {
  const payload = opts.payload ?? new TextEncoder().encode(`SYNTH-TARGZ-${randomUUID()}`);
  const stored = await t.core.storage.put(t.system(), {
    bytes: payload,
    mime: 'application/gzip',
    filename: 'paquet.tar.gz',
  });
  const now = t.clock.now();
  const submission: SubmissionRow = {
    id: newId(t.clock),
    authority: opts.authority ?? 'HC_MHPD',
    channel: 'CESG_AS2',
    payloadDocumentVersionIds: [],
    ...(opts.dossier ? { dossierId: opts.dossier.dossierCode } : {}),
    status: 'ready',
    sourceModule: 'm2',
    sourceRef: `synth:${randomUUID()}`,
    createdAt: now,
  };
  const pkgId = newId(t.clock);
  const file: PackageFileRow = {
    id: newId(t.clock),
    packageId: pkgId,
    relativePath: `${opts.dossier?.dossierCode ?? 'p000000'}/${opts.sequence ?? '0000'}/lettre.pdf`,
    fileName: 'lettre.pdf',
    bytes: 10,
    sha256: sha(new TextEncoder().encode('lettre')),
    md5: md5(new TextEncoder().encode('lettre')),
    mime: 'application/pdf',
  };
  const base: PackageRow = {
    id: pkgId,
    submissionId: submission.id,
    packageVersion: 1,
    ...(opts.dossier
      ? {
          dossierId: opts.dossier.id,
          format: opts.dossier.format,
          topLevelFolder: opts.dossier.dossierCode,
        }
      : {}),
    ...(opts.sequence ? { sequence: opts.sequence } : {}),
    tarGzRef: stored.fileId,
    archiveSha256: sha(payload),
    totalBytes: opts.totalBytes ?? payload.length,
    fileCount: 1,
    status: 'signed',
    lockedAt: now,
    createdById: newId(t.clock),
    createdAt: now,
  };
  const pkg: PackageRow = { ...base, manifestSha256: manifestSha256(base, [file]) };
  // Le verrouillage interdit l'ajout de fichiers : insertion d'abord, signature ensuite.
  const draft: PackageRow = { ...pkg, status: 'draft' };
  delete draft.lockedAt;
  await t.core.transactions.run(t.system(), async (tctx) => {
    await t.store.insertSubmission(tctx, submission);
    await t.store.insertPackage(tctx, draft);
    await t.store.insertPackageFiles(tctx, [file]);
    await t.store.updatePackage(tctx, pkg);
  });
  return { submission, pkg, payload };
}

/** Doublure de transport AS2 programmable (sans réseau). */
export class FakeAs2Transport implements As2Transport {
  readonly engine = 'fake';
  readonly sent: As2SendRequest[] = [];
  /** Résultats successifs : erreur ou succès (défaut : succès sans MDN synchrone). */
  readonly script: (As2TransportError | 'ok')[] = [];

  async send(request: As2SendRequest): Promise<As2SendResult> {
    this.sent.push(request);
    const next = this.script.shift() ?? 'ok';
    if (next !== 'ok') throw next;
    const messageId = request.messageId ?? `<synth-${randomUUID()}@biovigil.test>`;
    return {
      messageId,
      mic: `${createHash('sha256').update(request.payload).digest('base64')}, sha-256`,
      httpStatus: 200,
    };
  }

  async receive(_request: As2HttpRequest): Promise<As2Inbound> {
    throw new As2TransportError('AS2_NOT_SUPPORTED', false);
  }
}

/** Identifiant synthétique. */
export const synthId = (): UUID => randomUUID() as UUID;

/**
 * XML RT synthétique : seuls `product_name`, `company_id` et `software_version` sont des noms
 * d'éléments cités par la spec ; le numéro de dossier est placé dans un élément arbitraire.
 */
export function synthRtXml(
  dossierCode: string,
  version = '2025-09-10',
  companyId = '123456',
): string {
  return `<?xml version="1.0"?><synth_rt><software_version>${version}</software_version><company_id>${companyId}</company_id><product_name>PRODUIT SYNTH</product_name><x>${dossierCode}</x></synth_rt>`;
}

/** Dépose un XML RT synthétique et l'importe dans le paquet (lot M6-06). */
export async function importSynthRt(t: M6TestBed, packageId: UUID, dossierCode: string) {
  const file = await t.core.storage.put(t.system(), {
    bytes: new TextEncoder().encode(synthRtXml(dossierCode)),
    mime: 'application/xml',
    filename: `rt-${dossierCode}.xml`,
  });
  return t.rep.import(t.as('regulatory_affairs'), packageId, {
    kind: 'rt',
    file,
    fileName: `rt-${dossierCode}.xml`,
  });
}

/** Accepte chaque avertissement en attente du paquet (raison synthétique, lot M6-08). */
export async function acceptAllWarnings(
  t: M6TestBed,
  packageId: UUID,
  roles = ['regulatory_affairs'],
) {
  const ctx = t.as(...roles);
  for (const f of (await t.validation.pending(packageId)).unacceptedWarnings) {
    await t.validation.accept(ctx, packageId, f.id, {
      reason: 'Avertissement justifié (essai synthétique)',
    });
  }
}

/** Preuve de signature (jeton OIDC frais simulé) pour un défi. */
export function esignProof(
  t: M6TestBed,
  ctx: { actor: { id: string } },
  challenge: { challengeId: string },
) {
  const idToken = t.biz.oidc.issueIdToken({
    sub: ctx.actor.id,
    nonce: t.biz.esign.nonceOf(challenge.challengeId as UUID) ?? '',
  });
  return { challengeId: challenge.challengeId, idToken };
}

/**
 * Parcours jusqu'à la transmission en file d'un envoi hors CESG (paquet sans dossier) : demande
 * du module amont, assemblage, avertissements acceptés, signature (`qp_rsd` pour le BSC).
 */
export async function queueOffCesg(
  t: M6TestBed,
  input: {
    authority: SubmissionRow['authority'];
    channel: SubmissionRow['channel'];
    sourceModule?: 'm4' | 'm1' | 'm2' | 'm5' | 'm7';
    signerRoles?: string[];
    deadlineId?: UUID;
    pdf?: Uint8Array;
  },
) {
  const module = input.sourceModule ?? 'm4';
  const docId = await t.documents.add({
    bytes: input.pdf ?? new TextEncoder().encode('%PDF-1.7 SYNTH formulaire'),
    filename: 'formulaire.pdf',
    mime: 'application/pdf',
  });
  const { body } = await t.submissions.request(t.service(module), {
    sourceModule: module,
    sourceRef: `${module}:synth:${randomUUID()}`,
    authority: input.authority,
    channelHint: input.channel,
    documentVersionIds: [docId],
    ...(input.deadlineId ? { deadlineId: input.deadlineId } : {}),
  });
  const signer = t.as(...(input.signerRoles ?? ['regulatory_affairs']));
  const pkg = await t.packages.assemble(signer, body.package.id as UUID, { format: 'non_ectd' });
  await acceptAllWarnings(t, pkg.id, input.signerRoles);
  await t.packages.sign(signer, pkg.id, {
    esign: esignProof(t, signer, await t.packages.signChallenge(signer, pkg.id)),
  });
  const { transmission } = await t.transmissions.queue(signer, pkg.id, {
    channel: input.channel,
    environment: 'production',
  });
  return {
    submissionId: body.submission.id as UUID,
    packageId: pkg.id,
    transmissionId: transmission.id as UUID,
    signer,
  };
}
