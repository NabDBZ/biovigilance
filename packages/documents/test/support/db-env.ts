/**
 * Environnement d'intégration du paquet (base PostgreSQL jetable migrée par `packages/db`) :
 * dépôt documentaire, cycle de vie, signatures en table, stockage objet local, doublures
 * d'audit, d'événements et d'autorisation. Données synthétiques seulement.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import {
  BiovigilError,
  type AuditRecordInput,
  type AuthzResource,
  type AuthzService,
  type EntityRef,
  type EventBus,
  type EventDef,
  type JsonValue,
  type RequestContext,
  type SignatureMeaning,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { DocumentLifecycle, type DocumentLifecycleDeps } from '../../src/lifecycle/lifecycle.js';
import { DocumentRepository } from '../../src/repository/repository.js';
import { PrismaSignatureRecords } from '../../src/repository/signature-records.js';
import type { ObjectEncryption } from '../../src/storage/encryption.js';
import { LocalFsObjectBackend } from '../../src/storage/local-backend.js';
import { PrismaObjectStore } from '../../src/storage/object-store.js';
import { SpyAudit, createMigratedDb, type ScratchDb } from '../../src/storage/__tests__/helpers.js';

export { errorCodeOf, hasDatabase, SpyAudit } from '../../src/storage/__tests__/helpers.js';

/** Code du nœud de classement synthétique (confidentialité `internal`). */
export const NODE_CODE = 'PV-03-02';
/** Nœud dont la confidentialité minimale est `confidential`. */
export const RESTRICTED_NODE_CODE = 'PV-RESTR';
/** Nœud dont la classe de conservation est d'un an (destruction). */
export const SHORT_NODE_CODE = 'QA-01';
/** Nœud dont la classe est permanente. */
export const PERMANENT_NODE_CODE = 'REG-01';

/** Bus d'événements espion : exige la transaction (outbox) et garde les publications. */
export class RecordingBus implements EventBus {
  readonly published: { name: string; payload: unknown }[] = [];
  async publish<T>(ctx: RequestContext & { tx: TxClient }, def: EventDef<T>, payload: T) {
    if (!ctx.tx) throw new Error('transaction obligatoire');
    def.payload.parse(payload);
    this.published.push({ name: def.name, payload });
    return { eventId: '0190b000-0000-7000-8000-0000000000ee' as UUID };
  }
  subscribe(): void {
    throw new Error('hors sujet');
  }
  names(): string[] {
    return this.published.map((p) => p.name);
  }
}

/** Autorisation réglable : tout est permis sauf les refus déclarés. */
export class TestAuthz implements AuthzService {
  readonly calls: { permission: string; actor: string; resource?: AuthzResource }[] = [];
  /** Refus `(permission, acteur)` ; `*` vaut pour tout acteur. */
  private readonly denied = new Set<string>();

  deny(permission: string, actorId = '*'): void {
    this.denied.add(`${permission}|${actorId}`);
  }
  reset(): void {
    this.denied.clear();
    this.calls.length = 0;
  }
  async can(ctx: RequestContext, permission: string, resource?: AuthzResource) {
    this.calls.push({ permission, actor: ctx.actor.id, ...(resource ? { resource } : {}) });
    return !(
      this.denied.has(`${permission}|*`) || this.denied.has(`${permission}|${ctx.actor.id}`)
    );
  }
  async assert(ctx: RequestContext, permission: string, resource?: AuthzResource) {
    if (!(await this.can(ctx, permission, resource))) {
      throw new BiovigilError('FORBIDDEN', 'errors.authz.forbidden', { permission });
    }
  }
  async listAuthorizedUsers(): Promise<never[]> {
    return [];
  }
}

/** Chiffrement factice AES-256-GCM (clé par portée ; effacement par `shred`). */
export class FakeEncryption implements ObjectEncryption {
  private readonly keys = new Map<string, Buffer>();
  private keyIdOf(scope: EntityRef): UUID {
    const hex = Buffer.from(`${scope.type}:${scope.id}`).toString('hex').padEnd(12, '0');
    return `0190b000-0000-7000-8000-${hex.slice(-12)}` as UUID;
  }
  async encrypt(scope: EntityRef, plaintext: Uint8Array) {
    const id = this.keyIdOf(scope);
    const key = this.keys.get(id) ?? randomBytes(32);
    this.keys.set(id, key);
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([c.update(plaintext), c.final()]);
    return {
      ciphertext: new Uint8Array(Buffer.concat([iv, c.getAuthTag(), body])),
      encryptionKeyId: id,
    };
  }
  async decrypt(id: UUID, ciphertext: Uint8Array) {
    const key = this.keys.get(id);
    if (!key) throw new BiovigilError('INVALID_STATE', 'errors.storage.key_destroyed');
    const buf = Buffer.from(ciphertext);
    const d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return new Uint8Array(Buffer.concat([d.update(buf.subarray(28)), d.final()]));
  }
}

/**
 * Audit espion qui écrit aussi `audit_events` dans la transaction (chaînage minimal accepté par la
 * garde SQL) : pour les services qui relisent la piste d'audit (approbations de destruction).
 */
export class TableAudit extends SpyAudit {
  override async record(ctx: TxRequestContext, input: AuditRecordInput) {
    const ref = await super.record(ctx, input);
    const tx = ctx.tx as unknown as PrismaClient;
    await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(2026112804)');
    const last = await tx.auditEvent.findFirst({ orderBy: { seq: 'desc' } });
    const prevHash = last?.hash ?? '0'.repeat(64);
    const hash = createHash('sha256')
      .update(`${prevHash}|${JSON.stringify(input)}|${randomBytes(8).toString('hex')}`)
      .digest('hex');
    const row = await tx.auditEvent.create({
      data: {
        actorType: ctx.actor.kind,
        actorId: ctx.actor.id,
        action: input.action,
        module: input.entity.module,
        entityType: input.entity.type,
        entityId: input.entity.id,
        changedPaths: [],
        correlationId: ctx.correlationId,
        prevHash,
        hash,
        ...(input.reason ? { reason: input.reason } : {}),
        ...(input.metadata ? { metadata: input.metadata as never, schemaVersion: 2 } : {}),
      },
    });
    return { ...ref, id: row.id as UUID, hash };
  }
}

/** Énoncés synthétiques des significations. */
const STATEMENTS: Record<SignatureMeaning, { fr: string; en: string }> = {
  authored: { fr: 'Je suis l’auteur.', en: 'I am the author.' },
  reviewed: { fr: 'J’ai révisé.', en: 'I reviewed.' },
  approved: { fr: 'J’approuve.', en: 'I approve.' },
  acknowledged: { fr: 'J’ai pris connaissance.', en: 'I acknowledge.' },
  witnessed: { fr: 'J’atteste.', en: 'I witness.' },
  submitted: { fr: 'Je soumets.', en: 'I submit.' },
};

/** Environnement d'intégration. */
export interface DocEnv {
  db: ScratchDb;
  prisma: PrismaClient;
  audit: SpyAudit;
  events: RecordingBus;
  authz: TestAuthz;
  signatures: PrismaSignatureRecords;
  repository: DocumentRepository;
  lifecycle: DocumentLifecycle;
  store: PrismaObjectStore;
  encryption: FakeEncryption;
  approved: UUID[];
  fx: { productId: string; presentationId: string; din: string };
  /** Crée un utilisateur actif (rôle facultatif, attribution approuvée). */
  user(role?: string, name?: string): Promise<UUID>;
  close(): Promise<void>;
}

/** Contexte d'un utilisateur (ou d'un compte de service). */
export function ctxOf(id: UUID, kind: 'user' | 'service' | 'system' = 'user'): RequestContext {
  return {
    actor: { kind, id, roles: [], permissions: new Set<string>() },
    locale: 'fr',
    correlationId: `test-${randomBytes(4).toString('hex')}`,
  };
}

/** Contenu TipTap synthétique. */
export function sopContent(text: string, extra: JsonValue[] = []): JsonValue {
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Objet' }] },
      { type: 'paragraph', content: [{ type: 'text', text }] },
      ...extra,
    ],
  };
}

async function seedReferenceData(prisma: PrismaClient) {
  for (const code of ['qa', 'pv_head', 'pv_specialist', 'regulatory_affairs']) {
    await prisma.role.create({ data: { code, labelKey: `roles.${code}`, permissions: [] } });
  }
  await prisma.retentionClass.createMany({
    data: [
      {
        code: 'PV_RECORDS_25Y',
        version: 1,
        titleFr: 'Dossiers PV (25 ans)',
        titleEn: 'PV records (25 years)',
        legalBasis: 'RAD C.01.020(2)',
        trigger: 'created',
        durationYears: 25,
        endAction: 'review',
      },
      {
        code: 'QA_SHORT_1Y',
        version: 1,
        titleFr: 'Dossiers fictifs (1 an)',
        titleEn: 'Synthetic records (1 year)',
        legalBasis: 'Synthétique',
        trigger: 'created',
        durationYears: 1,
        endAction: 'destroy',
      },
      {
        code: 'REG_PERMANENT',
        version: 1,
        titleFr: 'Dossiers permanents fictifs',
        titleEn: 'Synthetic permanent records',
        legalBasis: 'Synthétique',
        trigger: 'created',
        durationYears: 1,
        endAction: 'keep_permanent',
      },
    ],
  });
  await prisma.classificationNode.createMany({
    data: [
      {
        code: NODE_CODE,
        titleFr: 'Procédures PV',
        titleEn: 'PV procedures',
        defaultRetentionClass: 'PV_RECORDS_25Y',
        defaultConfidentiality: 'internal',
      },
      {
        code: RESTRICTED_NODE_CODE,
        titleFr: 'Dossiers PV restreints',
        titleEn: 'Restricted PV records',
        defaultRetentionClass: 'PV_RECORDS_25Y',
        defaultConfidentiality: 'confidential',
      },
      {
        code: SHORT_NODE_CODE,
        titleFr: 'Dossiers à courte conservation',
        titleEn: 'Short retention records',
        defaultRetentionClass: 'QA_SHORT_1Y',
        defaultConfidentiality: 'internal',
      },
      {
        code: PERMANENT_NODE_CODE,
        titleFr: 'Dossiers permanents',
        titleEn: 'Permanent records',
        defaultRetentionClass: 'REG_PERMANENT',
        defaultConfidentiality: 'internal',
      },
    ],
  });
  await prisma.documentTypePolicy.create({
    data: {
      documentType: 'sop',
      requiredSteps: [
        { order: 1, meaning: 'reviewed', role: 'qa' },
        { order: 2, meaning: 'approved', role: 'pv_head' },
      ],
      numberingPattern: 'BIO-SOP-{area}-{seq:3}',
      defaultRetention: 'PV_RECORDS_25Y',
      periodicReviewMonths: 24,
    },
  });
  const product = await prisma.product.create({
    data: {
      brandName: 'Bio-Produit fictif ER',
      dosageForm: 'tablet_er',
      route: 'oral',
      status: 'marketed',
    },
  });
  const presentation = await prisma.productPresentation.create({
    data: { productId: product.id, strength: '36 mg', din: '99000001', dinStatus: 'marketed' },
  });
  return { productId: product.id, presentationId: presentation.id, din: '99000001' };
}

/** Crée l'environnement (base jetable, migrations, données de référence). */
export async function createDocEnv(
  label: string,
  options: {
    lifecycle?: Partial<Omit<DocumentLifecycleDeps, 'repository'>>;
    /** Écrit aussi la piste d'audit en base ({@link TableAudit}). */
    auditTable?: boolean;
  } = {},
): Promise<DocEnv> {
  const db = await createMigratedDb(label);
  const prisma = new PrismaClient({ datasourceUrl: db.url });
  const root = await mkdtemp(path.join(os.tmpdir(), `biovigil-doccov-${label}-`));
  const audit = options.auditTable ? new TableAudit() : new SpyAudit();
  const events = new RecordingBus();
  const authz = new TestAuthz();
  const encryption = new FakeEncryption();
  const signatures = new PrismaSignatureRecords({ prisma, audit, events });
  const repository = new DocumentRepository({ prisma, audit, events, authz, signatures });
  const approved: UUID[] = [];
  const lifecycle = new DocumentLifecycle({
    repository,
    onApproved: (id) => approved.push(id),
    ...options.lifecycle,
  });
  const backend = new LocalFsObjectBackend({
    root,
    bucket: 'biovigil-test',
    signingKey: 'cle-de-test-synthetique-non-secrete-0123456789',
    publicBaseUrl: 'http://localhost:3001/api/v1/m0/files/local',
  });
  const store = new PrismaObjectStore({ prisma, backend, audit, encryption });
  await store.init();
  const fx = await seedReferenceData(prisma);
  return {
    db,
    prisma,
    audit,
    events,
    authz,
    signatures,
    repository,
    lifecycle,
    store,
    encryption,
    approved,
    fx,
    async user(role, name) {
      const n = randomBytes(4).toString('hex');
      const u = await prisma.user.create({
        data: {
          oidcIssuer: 'https://idp.example.test/synthetique',
          oidcSubject: `synthetic-${n}`,
          email: `doc.${n}@example.test`,
          displayName: name ?? `Utilisateur fictif ${n}`,
          status: 'active',
        },
      });
      if (role) {
        await prisma.userRoleAssignment.create({
          data: {
            userId: u.id,
            roleCode: role,
            validFrom: new Date('2026-01-01T00:00:00Z'),
            requestedBy: u.id,
            approvedBy: '019acb00-0000-7000-8000-0000000fffff',
          },
        });
      }
      return u.id as UUID;
    },
    async close() {
      await prisma.$disconnect();
      await db.drop();
      await rm(root, { recursive: true, force: true });
    },
  };
}

/**
 * Signature en table d'une version (même séquence que le service réel, sans réauthentification) :
 * contrôle de l'étape, insertion de la `Signature` dans une transaction, puis
 * `DocumentLifecycle.onSignatureApplied` (sauf signature hors plan).
 */
export async function signVersion(
  env: DocEnv,
  input: {
    signerId: UUID;
    versionId: UUID;
    meaning: SignatureMeaning;
    signedHash?: string;
    signedAt?: Date;
    outsidePlan?: boolean;
    /** Signataire déclaré différent de l'acteur qui applique (contrôle `signerMismatch`). */
    actorId?: UUID;
  },
) {
  const ctx = ctxOf(input.actorId ?? input.signerId);
  if (!input.outsidePlan) await env.lifecycle.assertCanSign(ctx, input.versionId, input.meaning);
  return env.prisma.$transaction(async (tx) => {
    const version = await tx.documentVersion.findUniqueOrThrow({ where: { id: input.versionId } });
    const signedAt = input.signedAt ?? new Date();
    const sig = await tx.signature.create({
      data: {
        targetKind: 'document_version',
        documentVersionId: input.versionId,
        signerUserId: input.signerId,
        signerPrintedName: 'Signataire fictif',
        meaning: input.meaning,
        meaningStatementFr: STATEMENTS[input.meaning].fr,
        meaningStatementEn: STATEMENTS[input.meaning].en,
        signedAt,
        authMethod: 'oidc_reauth_mfa',
        authTime: signedAt,
        signedHash: input.signedHash ?? (version.hashSha256 as string),
        auditEventId: '0190b000-0000-7000-8000-000000000001',
      },
    });
    const signatureId = sig.id as UUID;
    if (input.outsidePlan) return { signatureId };
    const view = await env.lifecycle.onSignatureApplied(
      { ...ctx, tx: tx as unknown as TxClient },
      input.versionId,
      signatureId,
    );
    return { signatureId, view };
  });
}

/** Signature d'un instantané d'entité (`entity_snapshot`, ex. demande de destruction). */
export async function signSnapshot(
  prisma: PrismaClient,
  input: { entity: EntityRef; signerId: UUID; meaning: SignatureMeaning; invalidated?: boolean },
): Promise<UUID> {
  const hash = randomBytes(32).toString('hex');
  const snap = await prisma.signedSnapshot.create({
    data: {
      entityModule: input.entity.module,
      entityType: input.entity.type,
      entityId: input.entity.id,
      canonicalJson: { id: input.entity.id },
      hashSha256: hash,
    },
  });
  const at = new Date();
  const sig = await prisma.signature.create({
    data: {
      targetKind: 'entity_snapshot',
      snapshotId: snap.id,
      signerUserId: input.signerId,
      signerPrintedName: 'Signataire fictif',
      meaning: input.meaning,
      meaningStatementFr: STATEMENTS[input.meaning].fr,
      meaningStatementEn: STATEMENTS[input.meaning].en,
      signedAt: at,
      authMethod: 'oidc_reauth_mfa',
      authTime: at,
      signedHash: hash,
      auditEventId: '0190b000-0000-7000-8000-000000000001',
      ...(input.invalidated ? { invalidatedAt: at, invalidationReason: 'test' } : {}),
    },
  });
  return sig.id as UUID;
}

/**
 * PDF minimal qui satisfait le contrôle PDF/A-2b du paquet (XMP `pdfaid` part 2 / B, intention de
 * sortie `GTS_PDFA1`, aucune police) : doublure d'un moteur PDF/A.
 */
export async function conformingPdf(options: { part?: string } = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]);
  const xmp = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>${options.part ?? '2'}</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  const stream = doc.context.stream(xmp, { Type: 'Metadata', Subtype: 'XML' });
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(stream));
  const intent = doc.context.obj({
    Type: 'OutputIntent',
    S: 'GTS_PDFA1',
    OutputConditionIdentifier: PDFString.of('sRGB'),
  });
  doc.catalog.set(PDFName.of('OutputIntents'), doc.context.obj([intent]));
  return doc.save({ useObjectStreams: false });
}
