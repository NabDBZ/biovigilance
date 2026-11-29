/**
 * Profil de l'entreprise et contacts réglementaires (lot M6-03 ; §7 « Profil et contacts »,
 * REQ-M6-015). Le numéro de compagnie REP s'obtient par le modèle CO (format à confirmer,
 * QO-28). Les coordonnées des contacts sont des renseignements personnels professionnels
 * (Loi 25) : masquées pour `read_only_auditor`, jamais écrites dans les événements ; la piste
 * d'audit ne retient que les noms des champs modifiés et leurs condensés.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  m6CreateContactBodySchema,
  m6UpdateCompanyProfileBodySchema,
  m6UpdateContactBodySchema,
  submissionCompanyProfileUpdated,
  submissionContactChanged,
  type M6CompanyProfileView,
  type M6ContactView,
} from '@biovigil/contracts/m6';
import type { M6ModuleOptions } from '../common/options.js';
import {
  audit,
  m6Fail,
  m6Ref,
  newId,
  parseM6Input,
  publish,
  sha256Hex,
  write,
  type M6Platform,
} from '../common/platform.js';
import type { CompanyProfileRow, ContactRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';

/** Champs PII d'un contact (jamais en clair dans l'audit ni les événements). */
const PII_FIELDS = ['fullName', 'email', 'phone', 'fax'] as const;

/** Vrai si le lecteur ne voit que des coordonnées masquées (§9 : `read_only_auditor`). */
export function contactsMaskedFor(ctx: RequestContext): boolean {
  const roles = ctx.actor.roles;
  return !roles.some((r) => r === 'pv_head' || r === 'regulatory_affairs' || r === 'qp_rsd');
}

/** Vue d'un contact (masquée selon le lecteur). */
export function contactView(c: ContactRow, masked: boolean): M6ContactView {
  return {
    id: c.id,
    companyProfileId: c.companyProfileId,
    ...(c.personId ? { personId: c.personId } : {}),
    role: c.role,
    ...(c.authority ? { authority: c.authority } : {}),
    fullName: masked ? '•••' : c.fullName,
    email: masked ? 'masque@masque.invalid' : c.email,
    ...(c.phone ? { phone: masked ? '•••' : c.phone } : {}),
    ...(c.fax ? { fax: masked ? '•••' : c.fax } : {}),
    validFrom: c.validFrom.toISOString(),
    ...(c.validTo ? { validTo: c.validTo.toISOString() } : {}),
    masked,
  };
}

/** Empreinte d'audit d'un contact : condensés des champs PII, valeurs non personnelles en clair. */
function contactAudit(c: ContactRow) {
  const out: Record<string, string | null> = {
    role: c.role,
    authority: c.authority ?? null,
    validFrom: c.validFrom.toISOString(),
    validTo: c.validTo?.toISOString() ?? null,
  };
  for (const f of PII_FIELDS) out[`${f}Sha256`] = c[f] ? sha256Hex(String(c[f])) : null;
  return out;
}

/** Profil de l'entreprise et contacts. */
export class ProfileService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    private readonly options: M6ModuleOptions = {},
  ) {}

  private async requireProfile(): Promise<CompanyProfileRow> {
    const profile = await this.store.getCompanyProfile();
    if (!profile) m6Fail('COMPANY_PROFILE_NOT_FOUND');
    return profile;
  }

  private async view(
    ctx: RequestContext,
    profile: CompanyProfileRow,
  ): Promise<M6CompanyProfileView> {
    const masked = contactsMaskedFor(ctx);
    const contacts = await this.store.listContacts(profile.id);
    return {
      id: profile.id,
      organizationId: profile.organizationId,
      ...(profile.hcCompanyId ? { hcCompanyId: profile.hcCompanyId } : {}),
      ...(profile.repCoDocumentVersionId
        ? { repCoDocumentVersionId: profile.repCoDocumentVersionId }
        : {}),
      ...(profile.repCoLastSentAt
        ? { repCoLastSentAt: profile.repCoLastSentAt.toISOString() }
        : {}),
      createdAt: profile.createdAt.toISOString(),
      updatedAt: profile.updatedAt.toISOString(),
      contacts: contacts.map((c) => contactView(c, masked)),
    };
  }

  /** `GET /company-profile`. */
  async get(ctx: RequestContext): Promise<M6CompanyProfileView> {
    await this.p.authz.assert(ctx, 'm6.profile.read');
    return this.view(ctx, await this.requireProfile());
  }

  /** `PUT /company-profile` (raison obligatoire ; crée le profil s'il est absent). */
  async update(ctx: RequestContext, raw: unknown): Promise<M6CompanyProfileView> {
    const body = parseM6Input(m6UpdateCompanyProfileBodySchema, raw);
    const existing = await this.store.getCompanyProfile();
    const now = this.p.clock.now();
    if (!existing && !this.options.organizationId) m6Fail('COMPANY_PROFILE_NOT_FOUND');
    if (body.repCoDocumentVersionId) {
      const v = await this.p.documents.getVersion(ctx, body.repCoDocumentVersionId as UUID);
      if (!v)
        m6Fail('DOCUMENT_VERSION_NOT_FOUND', { documentVersionId: body.repCoDocumentVersionId });
    }
    const next: CompanyProfileRow = {
      ...(existing ?? {
        id: newId(this.p.clock),
        organizationId: this.options.organizationId as UUID,
        createdAt: now,
      }),
      updatedAt: now,
      ...(body.hcCompanyId !== undefined ? { hcCompanyId: body.hcCompanyId } : {}),
      ...(body.repCoDocumentVersionId !== undefined
        ? { repCoDocumentVersionId: body.repCoDocumentVersionId as UUID, repCoLastSentAt: now }
        : {}),
    } as CompanyProfileRow;
    const saved = await write(this.p, ctx, 'm6.profile.manage', undefined, async (tctx) => {
      await this.store.saveCompanyProfile(tctx, next);
      await audit(this.p, tctx, {
        action: existing ? 'update' : 'create',
        entity: m6Ref('company_profile', next.id),
        before: existing
          ? {
              hcCompanyId: existing.hcCompanyId ?? null,
              repCoDocumentVersionId: existing.repCoDocumentVersionId ?? null,
            }
          : null,
        after: {
          hcCompanyId: next.hcCompanyId ?? null,
          repCoDocumentVersionId: next.repCoDocumentVersionId ?? null,
        },
        reason: body.reason,
      });
      await publish(this.p, tctx, submissionCompanyProfileUpdated, { companyProfileId: next.id });
      return next;
    });
    return this.view(ctx, saved);
  }

  /** `POST /company-profile/contacts`. */
  async createContact(ctx: RequestContext, raw: unknown): Promise<M6ContactView> {
    const body = parseM6Input(m6CreateContactBodySchema, raw);
    const profile = await this.requireProfile();
    const row: ContactRow = {
      id: newId(this.p.clock),
      companyProfileId: profile.id,
      ...(body.personId ? { personId: body.personId as UUID } : {}),
      role: body.role,
      ...(body.authority ? { authority: body.authority } : {}),
      fullName: body.fullName,
      email: body.email,
      ...(body.phone ? { phone: body.phone } : {}),
      ...(body.fax ? { fax: body.fax } : {}),
      validFrom: new Date(body.validFrom),
      ...(body.validTo ? { validTo: new Date(body.validTo) } : {}),
    };
    await this.saveContact(ctx, row, undefined, 'created', body.reason);
    return contactView(row, false);
  }

  /** `PATCH /company-profile/contacts/{id}`. */
  async updateContact(ctx: RequestContext, id: UUID, raw: unknown): Promise<M6ContactView> {
    const body = parseM6Input(m6UpdateContactBodySchema, raw);
    const before = await this.store.getContact(id);
    if (!before || before.deletedAt) m6Fail('CONTACT_NOT_FOUND', { contactId: id });
    const { reason, validFrom, validTo, ...rest } = body;
    const next: ContactRow = {
      ...before,
      ...(rest as Partial<ContactRow>),
      ...(validFrom ? { validFrom: new Date(validFrom) } : {}),
      ...(validTo ? { validTo: new Date(validTo) } : {}),
    };
    await this.saveContact(ctx, next, before, 'updated', reason);
    return contactView(next, false);
  }

  /** `DELETE /company-profile/contacts/{id}` : suppression logique motivée. */
  async deleteContact(ctx: RequestContext, id: UUID, reason: string): Promise<void> {
    const before = await this.store.getContact(id);
    if (!before || before.deletedAt) m6Fail('CONTACT_NOT_FOUND', { contactId: id });
    const next: ContactRow = { ...before, deletedAt: this.p.clock.now(), deletedReason: reason };
    await this.saveContact(ctx, next, before, 'deleted', reason);
  }

  private async saveContact(
    ctx: RequestContext,
    row: ContactRow,
    before: ContactRow | undefined,
    change: 'created' | 'updated' | 'deleted',
    reason: string,
  ): Promise<void> {
    await write(this.p, ctx, 'm6.profile.manage', undefined, async (tctx) => {
      await this.store.saveContact(tctx, row);
      await audit(this.p, tctx, {
        action: change === 'created' ? 'create' : change === 'deleted' ? 'soft_delete' : 'update',
        entity: m6Ref('regulatory_contact', row.id),
        before: before ? contactAudit(before) : null,
        after: contactAudit(row),
        reason,
      });
      await publish(this.p, tctx, submissionContactChanged, {
        contactId: row.id,
        companyProfileId: row.companyProfileId,
        change,
      });
    });
  }
}
