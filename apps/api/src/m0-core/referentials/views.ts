/**
 * Conversion des lignes Prisma des référentiels en vues du contrat (`referentialViewSchemas`).
 *
 * @packageDocumentation
 */
import type {
  Organization,
  Partner,
  PartnerAgreement,
  Person,
  PersonRegulatoryRole,
  Product,
  ProductPresentation,
  RegulatoryAuthorization,
  Substance,
} from '@prisma/client';
import type {
  AuthorizationView,
  OrganizationView,
  PartnerView,
  PersonView,
  PresentationView,
  ProductView,
  SubstanceView,
  UUID,
} from '@biovigil/contracts';
import type { m0Api } from '@biovigil/contracts';
import { isoDate, optDate } from './support.js';

type Opt<K extends string, V> = { [P in K]?: V };
function opt<K extends string, V>(key: K, value: V | null | undefined): Opt<K, V> {
  return (value === null || value === undefined ? {} : { [key]: value }) as Opt<K, V>;
}

export function substanceView(r: Substance): SubstanceView {
  return {
    id: r.id as UUID,
    innFr: r.innFr,
    innEn: r.innEn,
    rsdSchedule: r.rsdSchedule,
    symbol: r.symbol,
    ...opt('atcCode', r.atcCode),
  };
}

export function presentationView(r: ProductPresentation): PresentationView {
  return {
    id: r.id as UUID,
    productId: r.productId as UUID,
    strength: r.strength,
    ...opt('din', r.din),
    dinStatus: r.dinStatus,
    ...opt('marketDate', optDate(r.marketDate)),
    ...opt('upcGtin', r.upcGtin),
    ...opt('unitsPerPack', r.unitsPerPack),
    ...opt(
      'substanceAmountPerUnitMg',
      r.substanceAmountPerUnitMg === null ? null : Number(r.substanceAmountPerUnitMg),
    ),
    ...opt('baseUnit', r.baseUnit),
  };
}

export function productView(
  r: Product & { substances: { substanceId: string }[]; presentations: ProductPresentation[] },
): ProductView {
  return {
    id: r.id as UUID,
    brandName: r.brandName,
    dosageForm: r.dosageForm,
    route: r.route,
    sterile: r.sterile,
    ...opt('storageCondition', r.storageCondition),
    ...opt('licensorPartnerId', r.licensorPartnerId as UUID | null),
    status: r.status,
    substanceIds: r.substances.map((s) => s.substanceId as UUID).sort(),
    presentations: r.presentations
      .filter((p) => !p.deletedAt)
      .sort((a, b) => a.strength.localeCompare(b.strength))
      .map(presentationView),
  };
}

export function organizationView(r: Organization): OrganizationView {
  return {
    id: r.id as UUID,
    legalName: r.legalName,
    ...opt('nameOnRsdLicence', r.nameOnRsdLicence),
    ...opt('neq', r.neq),
    ...opt('delNumber', r.delNumber),
    address: r.address as OrganizationView['address'],
    countryCode: r.countryCode,
    ...opt('provinceCode', r.provinceCode),
    roles: [...r.roles],
    ...opt('smallBusinessStatusUntil', optDate(r.smallBusinessStatusUntil)),
  };
}

export function partnerView(r: Partner): PartnerView {
  return {
    id: r.id as UUID,
    organizationId: r.organizationId as UUID,
    partnerType: r.partnerType,
    active: r.active,
  };
}

export function designationView(r: PersonRegulatoryRole): PersonView['regulatoryRoles'][number] {
  return {
    id: r.id as UUID,
    role: r.role,
    ...opt('siteRef', r.siteRef),
    validFrom: isoDate(r.validFrom),
    ...opt('validTo', optDate(r.validTo)),
    ...opt('designationDocumentId', r.designationDocumentId as UUID | null),
  };
}

export function personView(r: Person & { roleTenures: PersonRegulatoryRole[] }): PersonView {
  return {
    id: r.id as UUID,
    ...opt('userId', r.userId as UUID | null),
    organizationId: r.organizationId as UUID,
    fullName: r.fullName,
    ...opt('title', r.title),
    ...opt('workEmail', r.workEmail),
    regulatoryRoles: [...r.roleTenures]
      .sort(
        (a, b) =>
          a.validFrom.getTime() - b.validFrom.getTime() ||
          a.createdAt.getTime() - b.createdAt.getTime(),
      )
      .map(designationView),
  };
}

export function authorizationView(r: RegulatoryAuthorization): AuthorizationView {
  return {
    id: r.id as UUID,
    type: r.type,
    ...opt('number', r.number),
    status: r.status,
    holderOrganizationId: r.holderOrganizationId as UUID,
    ...opt('productPresentationId', r.productPresentationId as UUID | null),
    ...opt('issuedAt', optDate(r.issuedAt)),
    ...opt('expiresAt', optDate(r.expiresAt)),
    ...opt('conditions', r.conditions),
  };
}

type AgreementView = m0Api.referentials.PartnerAgreementView;

export function agreementView(r: PartnerAgreement): AgreementView {
  return {
    id: r.id as UUID,
    partnerId: r.partnerId as UUID,
    kind: r.kind,
    documentId: r.documentId as UUID,
    effectiveFrom: isoDate(r.effectiveFrom),
    ...opt('effectiveTo', optDate(r.effectiveTo)),
    createdAt: r.createdAt.toISOString(),
  };
}
