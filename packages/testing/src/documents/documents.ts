/**
 * Simulacre en mémoire de `DocumentService` (M0 §7.1.7) qui respecte la machine d'états des
 * versions (M0 §3.2) : `draft` → `in_review` → `approved` → `signed` → `submitted` /
 * `superseded` / `obsolete`, concurrence optimiste, gel et hachage à la revue, séparation des
 * tâches (auteur ≠ réviseur ou approbateur), invalidation des signatures au rejet.
 *
 * @packageDocumentation
 */
import {
  coreDocumentCreated,
  coreDocumentLegalHoldChanged,
  coreDocumentLinked,
  coreDocumentVersionCreated,
  coreDocumentVersionStatusChanged,
  createDocumentInputSchema,
  type Confidentiality,
  type CreateDocumentInput,
  type DocumentService,
  type DocumentType,
  type DocumentVersionStatus,
  type DocumentView,
  type EntityRef,
  type JsonValue,
  type RequestContext,
  type SignatureMeaning,
  type SignaturePlanStep,
  type TxClient,
  type TxRequestContext,
  type UUID,
  type VersionDiff,
  type VersionStatus,
  type VersionView,
} from '@biovigil/contracts';
import { canonicalize, sha256Hex } from '../core/jcs.js';
import {
  fail,
  m0Ref,
  parseOrFail,
  requirePermission,
  requireReason,
  resolveKit,
  sameEntity,
  type BusinessKit,
  type BusinessMockOptions,
} from '../business-support.js';
import type { InMemoryEsignService } from '../esign/esign.js';

/** Plan de signature par défaut : revue puis approbation. */
export const DEFAULT_SIGNATURE_PLAN: readonly SignaturePlanStep[] = [
  { order: 1, meaning: 'reviewed' },
  { order: 2, meaning: 'approved' },
];

interface StepRecord extends SignaturePlanStep {
  status: 'pending' | 'signed';
  signatureId?: UUID;
}

interface VersionRecord {
  id: UUID;
  documentId: UUID;
  major: number;
  minor: number;
  status: DocumentVersionStatus;
  content: JsonValue;
  binary: boolean;
  revision: number;
  hashSha256?: string;
  lockedAt?: string;
  authorId: UUID;
  steps: StepRecord[];
  renditions: VersionView['renditions'];
}

interface DocumentRecord {
  id: UUID;
  number: string;
  type: DocumentType;
  title: string;
  module: CreateDocumentInput['module'];
  language: string;
  confidentiality: Confidentiality;
  classificationCode: string;
  legalHoldIds: Set<UUID>;
  links: { entity: EntityRef; role: string }[];
  versionIds: UUID[];
  plan: SignaturePlanStep[];
}

/** Gel juridique (forme de `legalHoldViewSchema`, plus les documents visés). */
export interface LegalHoldRecord {
  id: UUID;
  reason: string;
  scope: { documentIds?: UUID[]; entity?: EntityRef };
  documentIds: UUID[];
  placedBy: UUID;
  placedAt: string;
  released: boolean;
  releasedBy?: UUID;
  releasedAt?: string;
}

const EDITABLE: readonly VersionStatus[] = ['draft'];
const RELEASED: readonly VersionStatus[] = ['signed', 'submitted'];

/** Durée du verrou WORM des rendus signés du simulacre (valeur synthétique, non réglementaire). */
export const SYNTHETIC_WORM_DAYS = 365;

const LINK_ROLES = ['subject', 'evidence', 'reference'] as const;
type LinkRole = (typeof LINK_ROLES)[number];

function linkRole(role: string | undefined): LinkRole {
  return (LINK_ROLES as readonly string[]).includes(role ?? '') ? (role as LinkRole) : 'reference';
}

/** Simulacre de `DocumentService`. */
export class InMemoryDocumentService implements DocumentService {
  readonly kit: BusinessKit;
  private readonly docs = new Map<UUID, DocumentRecord>();
  private readonly versions = new Map<UUID, VersionRecord>();
  private readonly holds = new Map<UUID, LegalHoldRecord>();
  /** Signatures déjà « consommées » (étape du plan, retrait, soumission) : non réutilisables. */
  private readonly consumedSignatures = new Set<UUID>();
  private esign: InMemoryEsignService | undefined;

  constructor(options: BusinessMockOptions & { esign?: InMemoryEsignService } = {}) {
    this.kit = resolveKit(options);
    if (options.esign) this.attachEsign(options.esign);
  }

  /** Branche le simulacre de signatures (dans les deux sens). */
  attachEsign(esign: InMemoryEsignService): void {
    this.esign = esign;
    esign.attachDocuments({
      versionHash: (id) => this.versions.get(id)?.hashSha256,
      versionStatus: (id) => this.versions.get(id)?.status,
      assertCanSign: (ctx, id, meaning) => this.assertCanSign(ctx, id, meaning),
      onSignatureApplied: (ctx, id, signatureId) => this.onSignatureApplied(ctx, id, signatureId),
    });
  }

  // ───── outils de test (hors contrat) ─────

  /** Contenu courant d'une version. */
  versionContent(versionId: UUID): JsonValue | undefined {
    const c = this.versions.get(versionId)?.content;
    return c === undefined ? undefined : structuredClone(c);
  }

  /** Révision courante d'une version. */
  versionRevision(versionId: UUID): number | undefined {
    return this.versions.get(versionId)?.revision;
  }

  /** Tous les documents (ordre de création), sans contrôle d'accès. */
  listAll(): DocumentView[] {
    return [...this.docs.values()].map((d) => this.view(d));
  }

  /** Version (vue) par identifiant : sans contrôle d'accès (un argument) ou `DocumentService.getVersion`. */
  getVersion(versionId: UUID): VersionView;
  getVersion(ctx: RequestContext, versionId: UUID): Promise<VersionView>;
  getVersion(a: UUID | RequestContext, b?: UUID): VersionView | Promise<VersionView> {
    if (typeof a === 'string') return this.versionView(this.requireVersion(a));
    return Promise.resolve().then(() => {
      const v = this.requireVersion(b as UUID);
      return this.get(a, v.documentId).then(() => this.versionView(v));
    });
  }

  /** Document (vue) par identifiant, sans contrôle d'accès. */
  peek(documentId: UUID): DocumentView {
    return this.view(this.requireDoc(documentId));
  }

  /** Document propriétaire d'une version. */
  documentIdOfVersion(versionId: UUID): UUID {
    return this.requireVersion(versionId).documentId;
  }

  /** Gel juridique (vue `legalHoldViewSchema`). */
  legalHold(holdId: UUID): {
    id: UUID;
    reason: string;
    scope: { documentIds?: UUID[]; entity?: EntityRef };
    placedBy: UUID;
    placedAt: string;
    releasedBy?: UUID;
    releasedAt?: string;
  } {
    const h = this.holds.get(holdId);
    if (!h) fail('NOT_FOUND', 'documents.errors.hold_not_found');
    return {
      id: h.id,
      reason: h.reason,
      scope: structuredClone(h.scope),
      placedBy: h.placedBy,
      placedAt: h.placedAt,
      ...(h.releasedBy ? { releasedBy: h.releasedBy } : {}),
      ...(h.releasedAt ? { releasedAt: h.releasedAt } : {}),
    };
  }

  // ───── vues ─────

  private versionView(v: VersionRecord): VersionView {
    return {
      id: v.id,
      version: `${v.major}.${v.minor}`,
      status: v.status,
      ...(v.hashSha256 ? { hashSha256: v.hashSha256 } : {}),
      ...(v.lockedAt ? { lockedAt: v.lockedAt } : {}),
      renditions: v.renditions.map((r) => ({ ...r })),
      signatures: this.esign ? this.esign.listSync({ documentVersionId: v.id }) : [],
      steps: v.steps.map((s) => ({
        order: s.order,
        meaning: s.meaning,
        ...(s.assigneeUserId
          ? { assignee: s.assigneeUserId }
          : s.assigneeRole
            ? { assignee: s.assigneeRole }
            : {}),
        status: s.status,
      })),
    };
  }

  private view(d: DocumentRecord): DocumentView {
    const versions = d.versionIds.map((id) => this.versions.get(id) as VersionRecord);
    const current = versions[versions.length - 1] as VersionRecord;
    const effective = [...versions].reverse().find((v) => RELEASED.includes(v.status));
    return {
      id: d.id,
      number: d.number,
      type: d.type,
      title: d.title,
      module: d.module,
      language: d.language,
      confidentiality: d.confidentiality,
      classificationCode: d.classificationCode,
      retentionClass: d.type === 'template' ? 'CORE_TEMPLATE_SYNTHETIC' : 'CORE_RECORDS_SYNTHETIC',
      legalHold: d.legalHoldIds.size > 0,
      lifecycle: 'active',
      currentVersion: this.versionView(current),
      ...(effective ? { effectiveVersion: this.versionView(effective) } : {}),
      links: d.links.map((l) => ({ entity: { ...l.entity }, role: l.role })),
    };
  }

  private requireDoc(id: UUID): DocumentRecord {
    const d = this.docs.get(id);
    if (!d) fail('NOT_FOUND', 'documents.errors.not_found', { documentId: id });
    return d;
  }

  private requireVersion(id: UUID): VersionRecord {
    const v = this.versions.get(id);
    if (!v) fail('NOT_FOUND', 'documents.errors.version_not_found', { versionId: id });
    return v;
  }

  private requireStatus(v: VersionRecord, allowed: readonly VersionStatus[]): void {
    if (!allowed.includes(v.status)) {
      fail('INVALID_STATE', 'documents.errors.invalid_state', {
        status: v.status,
        allowed: [...allowed],
      });
    }
  }

  private newVersionRecord(
    id: UUID,
    documentId: UUID,
    major: number,
    minor: number,
    content: JsonValue,
    binary: boolean,
    authorId: UUID,
    plan: SignaturePlanStep[],
  ): VersionRecord {
    return {
      id,
      documentId,
      major,
      minor,
      status: 'draft',
      content: structuredClone(content),
      binary,
      revision: 0,
      authorId,
      steps: plan.map((s) => ({ ...s, status: 'pending' })),
      renditions: [],
    };
  }

  /** Change le statut d'une version : audit `status_change` + `core.document_version.status_changed`. */
  private async setStatus(
    ctx: TxRequestContext,
    v: VersionRecord,
    to: VersionStatus,
    reason?: string,
  ): Promise<void> {
    const from = v.status;
    const d = this.requireDoc(v.documentId);
    this.kit.stage(ctx, v);
    v.status = to;
    await this.kit.audit(ctx, {
      action: 'status_change',
      entity: m0Ref('document_version', v.id),
      before: { status: from },
      after: { status: to, ...(v.hashSha256 ? { hashSha256: v.hashSha256 } : {}) },
      ...(reason ? { reason } : {}),
    });
    await this.kit.publish(ctx, coreDocumentVersionStatusChanged, {
      documentId: d.id,
      versionId: v.id,
      documentType: d.type,
      module: d.module,
      from,
      to,
      ...(v.hashSha256 ? { hashSha256: v.hashSha256 } : {}),
    });
  }

  // ───── service ─────

  async create(ctx: RequestContext, input: CreateDocumentInput): Promise<DocumentView> {
    const parsed = parseOrFail(createDocumentInputSchema, input);
    requirePermission(
      ctx,
      parsed.type === 'template' ? 'core.template.manage' : 'core.document.create',
    );
    let content: JsonValue = { type: 'doc', content: [] };
    let binary = false;
    switch (parsed.source.kind) {
      case 'template': {
        const tpl = this.requireDoc(parsed.source.templateDocumentId);
        if (tpl.type !== 'template') fail('VALIDATION', 'documents.errors.not_a_template');
        const effective = this.view(tpl).effectiveVersion;
        // Un gabarit n'est utilisable qu'une fois signé (M0 §10.1).
        if (!effective) fail('INVALID_STATE', 'documents.errors.template_not_signed');
        content = (this.versions.get(effective.id) as VersionRecord).content;
        break;
      }
      case 'upload':
        content = { type: 'binary', fileId: parsed.source.fileId };
        binary = true;
        break;
      case 'generated':
        content = parsed.source.tiptapJson as JsonValue;
        break;
      case 'blank':
        break;
    }
    return this.kit.run(ctx, async (tctx) => {
      const docId = this.kit.id();
      const versionId = this.kit.id();
      const plan = (parsed.signaturePlanOverride ?? [...DEFAULT_SIGNATURE_PLAN])
        .map((s) => ({ ...s }))
        .sort((a, b) => a.order - b.order);
      const links = (parsed.links ?? []).map((l) => ({
        entity: { ...l.entity },
        role: linkRole(l.role ?? 'subject'),
      }));
      const doc: DocumentRecord = {
        id: docId,
        number: this.kit.numbers.next('DOC'),
        type: parsed.type,
        title: parsed.title,
        module: parsed.module,
        language: parsed.language,
        confidentiality: parsed.confidentiality ?? 'internal',
        classificationCode: parsed.classificationCode,
        legalHoldIds: new Set(),
        links,
        versionIds: [versionId],
        plan,
      };
      const version = this.newVersionRecord(
        versionId,
        docId,
        1,
        0,
        content,
        binary,
        ctx.actor.id,
        plan,
      );
      this.docs.set(docId, doc);
      this.versions.set(versionId, version);
      this.kit.onRollback(tctx, () => {
        this.docs.delete(docId);
        this.versions.delete(versionId);
      });
      await this.kit.audit(tctx, {
        action: 'create',
        entity: m0Ref('document', docId),
        after: {
          number: doc.number,
          type: doc.type,
          module: doc.module,
          confidentiality: doc.confidentiality,
          versionId,
          source: parsed.source.kind,
        },
      });
      await this.kit.publish(tctx, coreDocumentCreated, {
        documentId: docId,
        number: doc.number,
        type: doc.type,
        module: doc.module,
        links: links.map((l) => l.entity),
      });
      await this.kit.publish(tctx, coreDocumentVersionCreated, {
        documentId: docId,
        versionId,
        version: '1.0',
      });
      return this.view(doc);
    });
  }

  async get(ctx: RequestContext, id: UUID): Promise<DocumentView> {
    requirePermission(ctx, 'core.document.read');
    return this.view(this.requireDoc(id));
  }

  async listForEntity(
    ctx: RequestContext,
    entity: EntityRef,
    filter: { types?: DocumentType[]; status?: VersionStatus[] } = {},
  ): Promise<DocumentView[]> {
    requirePermission(ctx, 'core.document.read');
    return [...this.docs.values()]
      .filter((d) => d.links.some((l) => sameEntity(l.entity, entity)))
      .map((d) => this.view(d))
      .filter((v) => !filter.types || filter.types.includes(v.type))
      .filter((v) => !filter.status || filter.status.includes(v.currentVersion.status));
  }

  async updateContent(
    ctx: RequestContext,
    versionId: UUID,
    input: { tiptapJson: JsonValue; revision: number },
  ): Promise<{ revision: number }> {
    requirePermission(ctx, 'core.document.edit');
    const v = this.requireVersion(versionId);
    // Une version en revue est figée ; une version signée est immuable.
    if (v.status !== 'draft') {
      fail('LOCKED', 'documents.errors.version_locked', { status: v.status });
    }
    if (v.binary) fail('INVALID_STATE', 'documents.errors.binary_content');
    if (input.revision !== v.revision) {
      fail('CONFLICT', 'documents.errors.stale_revision', {
        expected: v.revision,
        got: input.revision,
      });
    }
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, v);
      const before = v.revision;
      v.content = structuredClone(input.tiptapJson);
      v.revision += 1;
      await this.kit.audit(tctx, {
        action: 'update',
        entity: m0Ref('document_version', versionId),
        before: { revision: before },
        after: { revision: v.revision },
        reason: 'autosave',
      });
      return { revision: v.revision };
    });
  }

  async newVersion(
    ctx: RequestContext,
    documentId: UUID,
    input: { kind: 'minor' | 'major'; changeReason: string },
  ): Promise<VersionView> {
    requirePermission(ctx, 'core.document.edit');
    const reason = requireReason(input.changeReason, 'changeReason');
    const d = this.requireDoc(documentId);
    const current = this.versions.get(
      d.versionIds[d.versionIds.length - 1] as UUID,
    ) as VersionRecord;
    if (!['signed', 'submitted', 'superseded', 'obsolete'].includes(current.status)) {
      fail('INVALID_STATE', 'documents.errors.version_in_progress', { status: current.status });
    }
    return this.kit.run(ctx, async (tctx) => {
      const id = this.kit.id();
      const rec = this.newVersionRecord(
        id,
        documentId,
        input.kind === 'major' ? current.major + 1 : current.major,
        input.kind === 'major' ? 0 : current.minor + 1,
        current.content,
        current.binary,
        ctx.actor.id,
        d.plan,
      );
      this.kit.stage(tctx, d);
      this.versions.set(id, rec);
      d.versionIds.push(id);
      this.kit.onRollback(tctx, () => this.versions.delete(id));
      const version = `${rec.major}.${rec.minor}`;
      await this.kit.audit(tctx, {
        action: 'create',
        entity: m0Ref('document_version', id),
        after: { documentId, version, from: `${current.major}.${current.minor}` },
        reason,
      });
      await this.kit.publish(tctx, coreDocumentVersionCreated, {
        documentId,
        versionId: id,
        version,
      });
      return this.versionView(rec);
    });
  }

  async submitForReview(ctx: RequestContext, versionId: UUID): Promise<VersionView> {
    requirePermission(ctx, 'core.document.edit');
    const v = this.requireVersion(versionId);
    this.requireStatus(v, EDITABLE);
    if (v.steps.length === 0) fail('VALIDATION', 'documents.errors.empty_signature_plan');
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, v);
      // Gel : instantané du contenu (et des champs fusionnés) haché sous sa forme canonique.
      v.hashSha256 = sha256Hex(
        canonicalize({
          documentId: v.documentId,
          version: `${v.major}.${v.minor}`,
          content: v.content,
          mergeFields: {},
        }),
      );
      v.steps = v.steps.map(({ signatureId: _s, ...s }) => ({ ...s, status: 'pending' as const }));
      await this.setStatus(tctx, v, 'in_review');
      return this.versionView(v);
    });
  }

  async reject(ctx: RequestContext, versionId: UUID, reason: string): Promise<VersionView> {
    requirePermission(ctx, 'core.document.review');
    const why = requireReason(reason);
    const v = this.requireVersion(versionId);
    this.requireStatus(v, ['in_review']);
    return this.kit.run(ctx, async (tctx) => {
      await this.esign?.invalidateForVersion(tctx, versionId, why);
      this.kit.stage(tctx, v);
      delete v.hashSha256;
      v.steps = v.steps.map(({ signatureId: _s, ...s }) => ({ ...s, status: 'pending' as const }));
      await this.setStatus(tctx, v, 'draft', why);
      return this.versionView(v);
    });
  }

  /** Contrôles d'une signature sur une version (étape attendue, séparation des tâches). */
  async assertCanSign(
    ctx: RequestContext,
    versionId: UUID,
    meaning: SignatureMeaning,
  ): Promise<void> {
    const v = this.requireVersion(versionId);
    if (meaning === 'submitted') {
      this.requireStatus(v, ['signed']);
      return;
    }
    // Signature `approved` d'un retrait (version en vigueur).
    if (meaning === 'approved' && RELEASED.includes(v.status)) {
      requirePermission(ctx, 'core.document.retire');
      return;
    }
    this.requireStatus(v, ['in_review']);
    const next = v.steps.find((s) => s.status === 'pending');
    if (!next || next.meaning !== meaning) {
      fail('INVALID_STATE', 'documents.errors.unexpected_signature_step', {
        expected: next?.meaning ?? 'none',
        got: meaning,
      });
    }
    if (ctx.actor.id === v.authorId) {
      const flag =
        meaning === 'reviewed'
          ? 'sod.author_cannot_review'
          : meaning === 'approved'
            ? 'sod.author_cannot_approve'
            : undefined;
      if (flag && (await this.kit.core.settings.flag(flag))) {
        fail('FORBIDDEN', 'documents.errors.segregation_of_duties', { flag });
      }
    }
    if (meaning === 'reviewed') requirePermission(ctx, 'core.document.review');
    if (meaning === 'approved') requirePermission(ctx, 'core.document.approve');
    if (next.assigneeUserId && next.assigneeUserId !== ctx.actor.id) {
      fail('FORBIDDEN', 'documents.errors.not_assignee');
    }
    if (next.assigneeRole && !ctx.actor.roles.includes(next.assigneeRole)) {
      fail('FORBIDDEN', 'documents.errors.not_assignee');
    }
  }

  async onSignatureApplied(
    ctx: RequestContext & { tx: TxClient },
    versionId: UUID,
    signatureId: UUID,
  ): Promise<VersionView> {
    const v = this.requireVersion(versionId);
    const sig = this.esign?.getSignature(signatureId);
    if (!sig || sig.signedHash !== v.hashSha256 || sig.invalidatedAt) {
      fail('HASH_MISMATCH', 'documents.errors.signature_mismatch');
    }
    if (v.status !== 'in_review') return this.versionView(v);
    const step = v.steps.find((s) => s.status === 'pending');
    if (!step || step.meaning !== sig.meaning) return this.versionView(v);
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, v);
      step.status = 'signed';
      step.signatureId = signatureId;
      this.consumedSignatures.add(signatureId);
      this.kit.onRollback(tctx, () => this.consumedSignatures.delete(signatureId));
      if (v.steps.every((s) => s.status === 'signed')) {
        await this.setStatus(tctx, v, 'approved');
        await this.render(tctx, v);
        v.lockedAt = this.kit.now();
        await this.setStatus(tctx, v, 'signed');
        const d = this.requireDoc(v.documentId);
        for (const id of d.versionIds) {
          const other = this.versions.get(id) as VersionRecord;
          if (other.id !== v.id && RELEASED.includes(other.status)) {
            await this.setStatus(tctx, other, 'superseded');
          }
        }
      }
      return this.versionView(v);
    });
  }

  /** Rendu PDF/A factice déposé en stockage WORM (`approved` → `signed`). */
  private async render(ctx: TxRequestContext, v: VersionRecord): Promise<void> {
    const d = this.requireDoc(v.documentId);
    const text =
      `%PDF-1.7\n% BioVigil simulacre PDF/A-2u ${d.number} v${v.major}.${v.minor}\n` +
      `% sha256 ${v.hashSha256 ?? ''}\n%%EOF\n`;
    const retainUntil = new Date(
      this.kit.clock.now().getTime() + SYNTHETIC_WORM_DAYS * 86_400_000,
    ).toISOString();
    const stored = await this.kit.core.storage.put(ctx, {
      bytes: new TextEncoder().encode(text),
      mime: 'application/pdf',
      filename: `${d.number}_v${v.major}.${v.minor}.pdf`,
      worm: { retainUntil },
    });
    v.renditions.push({
      format: 'pdfa',
      language: d.language,
      fileId: stored.fileId,
      sha256: stored.sha256,
      conformance: 'PDF/A-2u',
    });
  }

  /** Exige une signature fraîche (non consommée) de la signification attendue sur la version. */
  private requireFreshSignature(
    signatureId: UUID,
    meaning: SignatureMeaning,
    v: VersionRecord,
  ): void {
    const sig = this.esign?.getSignature(signatureId);
    const target = this.esign?.targetOf(signatureId);
    if (
      !sig ||
      sig.meaning !== meaning ||
      sig.signedHash !== v.hashSha256 ||
      sig.invalidatedAt ||
      this.consumedSignatures.has(signatureId) ||
      target?.kind !== 'document_version' ||
      target.versionId !== v.id
    ) {
      fail('VALIDATION', 'documents.errors.signature_required', { meaning });
    }
  }

  async markSubmitted(
    ctx: RequestContext,
    versionId: UUID,
    submissionId: UUID,
    signatureId: UUID,
  ): Promise<VersionView> {
    // Appelé par M6 avec son compte de service (M0 §3.2).
    if (ctx.actor.kind !== 'service') fail('FORBIDDEN', 'documents.errors.service_account_only');
    const v = this.requireVersion(versionId);
    this.requireStatus(v, ['signed']);
    this.requireFreshSignature(signatureId, 'submitted', v);
    return this.kit.run(ctx, async (tctx) => {
      this.consumedSignatures.add(signatureId);
      this.kit.onRollback(tctx, () => this.consumedSignatures.delete(signatureId));
      await this.kit.audit(tctx, {
        action: 'submit',
        entity: m0Ref('document_version', versionId),
        after: { submissionId, signatureId },
      });
      await this.setStatus(tctx, v, 'submitted');
      return this.versionView(v);
    });
  }

  async retire(
    ctx: RequestContext,
    versionId: UUID,
    reason: string,
    signatureId: UUID,
  ): Promise<VersionView> {
    requirePermission(ctx, 'core.document.retire');
    const why = requireReason(reason);
    const v = this.requireVersion(versionId);
    this.requireStatus(v, RELEASED);
    this.requireFreshSignature(signatureId, 'approved', v);
    return this.kit.run(ctx, async (tctx) => {
      this.consumedSignatures.add(signatureId);
      this.kit.onRollback(tctx, () => this.consumedSignatures.delete(signatureId));
      await this.setStatus(tctx, v, 'obsolete', why);
      return this.versionView(v);
    });
  }

  async link(
    ctx: RequestContext,
    documentId: UUID,
    entity: EntityRef,
    role = 'subject',
  ): Promise<void> {
    requirePermission(ctx, 'core.document.edit');
    const d = this.requireDoc(documentId);
    const r = linkRole(role);
    if (d.links.some((l) => sameEntity(l.entity, entity))) return;
    await this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, d);
      d.links.push({ entity: { ...entity }, role: r });
      await this.kit.audit(tctx, {
        action: 'link',
        entity: m0Ref('document', documentId),
        after: { entity: { ...entity }, role: r },
      });
      await this.kit.publish(tctx, coreDocumentLinked, {
        documentId,
        entity: { ...entity },
        role: r,
      });
    });
  }

  async unlink(
    ctx: RequestContext,
    documentId: UUID,
    entity: EntityRef,
    reason: string,
  ): Promise<void> {
    requirePermission(ctx, 'core.document.edit');
    const why = requireReason(reason);
    const d = this.requireDoc(documentId);
    if (!d.links.some((l) => sameEntity(l.entity, entity))) {
      fail('NOT_FOUND', 'documents.errors.link_not_found');
    }
    await this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, d);
      d.links = d.links.filter((l) => !sameEntity(l.entity, entity));
      await this.kit.audit(tctx, {
        action: 'unlink',
        entity: m0Ref('document', documentId),
        before: { entity: { ...entity } },
        reason: why,
      });
    });
  }

  async setLegalHold(
    ctx: RequestContext,
    scope: { documentIds?: UUID[]; entity?: EntityRef },
    reason: string,
  ): Promise<{ holdId: UUID }> {
    requirePermission(ctx, 'core.legal_hold.manage');
    const why = requireReason(reason);
    const ids = new Set(scope.documentIds ?? []);
    if (scope.entity) {
      for (const d of this.docs.values()) {
        if (d.links.some((l) => sameEntity(l.entity, scope.entity as EntityRef))) ids.add(d.id);
      }
    }
    if (ids.size === 0) fail('VALIDATION', 'documents.errors.empty_hold_scope');
    for (const id of ids) this.requireDoc(id);
    return this.kit.run(ctx, async (tctx) => {
      const holdId = this.kit.id();
      this.holds.set(holdId, {
        id: holdId,
        reason: why,
        scope: {
          ...(scope.documentIds ? { documentIds: [...scope.documentIds] } : {}),
          ...(scope.entity ? { entity: { ...scope.entity } } : {}),
        },
        documentIds: [...ids],
        placedBy: ctx.actor.id,
        placedAt: this.kit.now(),
        released: false,
      });
      this.kit.onRollback(tctx, () => this.holds.delete(holdId));
      await this.kit.audit(tctx, {
        action: 'legal_hold',
        entity: m0Ref('legal_hold', holdId),
        after: { placed: true, documentIds: [...ids] },
        reason: why,
      });
      for (const id of ids) {
        const d = this.kit.stage(tctx, this.requireDoc(id));
        d.legalHoldIds.add(holdId);
        await this.kit.audit(tctx, {
          action: 'legal_hold',
          entity: m0Ref('document', id),
          after: { holdId, placed: true },
          reason: why,
        });
      }
      await this.kit.publish(tctx, coreDocumentLegalHoldChanged, {
        holdId,
        documentIds: [...ids],
        placed: true,
      });
      return { holdId };
    });
  }

  async releaseLegalHold(ctx: RequestContext, holdId: UUID, reason: string): Promise<void> {
    requirePermission(ctx, 'core.legal_hold.manage');
    const why = requireReason(reason);
    const hold = this.holds.get(holdId);
    if (!hold) fail('NOT_FOUND', 'documents.errors.hold_not_found');
    if (hold.released) fail('INVALID_STATE', 'documents.errors.hold_released');
    await this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, hold);
      hold.released = true;
      hold.releasedBy = ctx.actor.id;
      hold.releasedAt = this.kit.now();
      await this.kit.audit(tctx, {
        action: 'legal_hold',
        entity: m0Ref('legal_hold', holdId),
        after: { placed: false },
        reason: why,
      });
      for (const id of hold.documentIds) {
        const d = this.kit.stage(tctx, this.requireDoc(id));
        d.legalHoldIds.delete(holdId);
        await this.kit.audit(tctx, {
          action: 'legal_hold',
          entity: m0Ref('document', id),
          after: { holdId, placed: false },
          reason: why,
        });
      }
      await this.kit.publish(tctx, coreDocumentLegalHoldChanged, {
        holdId,
        documentIds: [...hold.documentIds],
        placed: false,
      });
    });
  }

  async compare(ctx: RequestContext, fromVersionId: UUID, toVersionId: UUID): Promise<VersionDiff> {
    requirePermission(ctx, 'core.document.read');
    const a = this.requireVersion(fromVersionId);
    const b = this.requireVersion(toVersionId);
    if (a.documentId !== b.documentId) {
      fail('VALIDATION', 'documents.errors.compare_other_document');
    }
    const blocksOf = (v: VersionRecord): string[] => {
      const c = v.content as { content?: unknown };
      return Array.isArray(c?.content)
        ? (c.content as JsonValue[]).map((x) => canonicalize(x))
        : [canonicalize(v.content)];
    };
    const ba = blocksOf(a);
    const bb = blocksOf(b);
    const blocks: VersionDiff['blocks'] = [];
    for (let i = 0; i < Math.max(ba.length, bb.length); i += 1) {
      const before = ba[i];
      const after = bb[i];
      const path = `/content/${i}`;
      if (before === after) blocks.push({ op: 'equal', path, before: before as string });
      else if (before === undefined) blocks.push({ op: 'insert', path, after: after as string });
      else if (after === undefined) blocks.push({ op: 'delete', path, before });
      else blocks.push({ op: 'modify', path, before, after });
    }
    return { blocks, mergeFieldChanges: [] };
  }
}
