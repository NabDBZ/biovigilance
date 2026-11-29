/**
 * Fournisseurs de champs fusionnés de M0 (§10.2) : `org`, `product`, `presentation`,
 * `authorization`, `person`, `doc`, `sys`.
 *
 * Les fournisseurs lisent les référentiels par un port ({@link M0MergeSources}) que l'API branche
 * sur `ReferentialService` et le dépôt documentaire ; les tests le branchent sur des données
 * synthétiques. Les valeurs sont mises en forme dans la langue du document (dates longues
 * `fr-CA` / `en-CA`, libellés d'énumérations de `@biovigil/i18n`).
 *
 * Écart : `doc.signatures_table` (tableau des signatures) n'est pas fourni ici ; il relève de la
 * page de signatures (M0-27).
 *
 * @packageDocumentation
 */
import { RSD_SCHEDULES } from '@biovigil/contracts';
import type {
  AuthorizationView,
  EntityRef,
  IsoDate,
  IsoInstant,
  Locale,
  MergeFieldProvider,
  OrganizationView,
  PersonView,
  PresentationView,
  ProductView,
  RegulatoryRole,
  RequestContext,
  SubstanceView,
  UUID,
} from '@biovigil/contracts';
import { messages } from '@biovigil/i18n';
import type { MergeFieldDef } from './registry.js';

/** Fuseau d'affichage et des dates « du jour » (CLAUDE.md §2 « Horodatage »). */
export const DISPLAY_TIME_ZONE = 'America/Toronto';

/** Vue minimale d'une version de document pour l'espace `doc`. */
export interface MergeDocumentVersion {
  number: string;
  version: string;
  title: string;
  effectiveAt?: IsoInstant;
}

/** Sources de données des fournisseurs M0 (port). */
export interface M0MergeSources {
  getOrganization(id: UUID): Promise<OrganizationView>;
  getProduct(id: UUID): Promise<ProductView>;
  getSubstance(id: UUID): Promise<SubstanceView>;
  getPresentation(id: UUID): Promise<PresentationView>;
  getAuthorization(id: UUID): Promise<AuthorizationView>;
  listPersonsByRole(role: RegulatoryRole, asOf?: IsoDate): Promise<PersonView[]>;
  getDocumentVersion(id: UUID): Promise<MergeDocumentVersion>;
  getUserDisplayName(id: UUID): Promise<string>;
  /** Horloge injectable (instant courant). */
  now(): Date;
}

type Resolved = Awaited<ReturnType<MergeFieldProvider['resolve']>>;
type Values = Record<string, string | null | undefined>;

const LANG_TAG: Record<Locale, string> = { fr: 'fr-CA', en: 'en-CA' };

/** Date longue d'une date civile (`2026-11-28` → « 28 novembre 2026 »). */
export function formatIsoDate(date: IsoDate | undefined, locale: Locale): string | null {
  if (!date) return null;
  return new Intl.DateTimeFormat(LANG_TAG[locale], {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

/** Date longue, en heure de l'Est, d'un instant. */
export function formatInstantDate(instant: Date | IsoInstant | undefined, locale: Locale) {
  if (!instant) return null;
  return new Intl.DateTimeFormat(LANG_TAG[locale], {
    dateStyle: 'long',
    timeZone: DISPLAY_TIME_ZONE,
  }).format(typeof instant === 'string' ? new Date(instant) : instant);
}

function values(locale: Locale) {
  return messages[locale].core.mergeFields.values;
}

const def = (key: string, type: MergeFieldDef['type'] = 'text', pii = false): MergeFieldDef => ({
  key,
  labelKey: `core.mergeFields.labels.${key}`,
  type,
  pii,
});

function result(
  keys: readonly string[],
  all: Values,
  sourceRef: EntityRef,
  asOf: IsoInstant,
): Resolved {
  const out: Resolved = {};
  for (const key of keys) {
    if (!(key in all)) continue;
    out[key] = { value: all[key] ?? null, sourceRef, asOf };
  }
  return out;
}

function provider(
  namespace: string,
  fields: MergeFieldDef[],
  compute: (entity: EntityRef, locale: Locale, keys: readonly string[]) => Promise<Values>,
  sources: M0MergeSources,
): MergeFieldProvider {
  return {
    namespace,
    fields,
    async resolve(_ctx: RequestContext, entity, keys, locale) {
      const asOf = sources.now().toISOString();
      return result(keys, await compute(entity, locale, keys), entity, asOf);
    },
  };
}

/** Rôles réglementaires exposés dans l'espace `person` (M0 §10.2). */
export const MERGE_PERSON_ROLES = ['rp', 'qp', 'pv_head', 'privacy_officer'] as const;

/** Crée les sept fournisseurs de M0. */
export function createM0MergeFieldProviders(sources: M0MergeSources): MergeFieldProvider[] {
  const org = provider(
    'org',
    [
      def('org.legal_name'),
      def('org.name_on_rsd_licence'),
      def('org.neq'),
      def('org.del_number'),
      def('org.address.full'),
    ],
    async (entity) => {
      const o = await sources.getOrganization(entity.id);
      const a = o.address;
      const address = [
        a.line1,
        a.line2,
        [a.city, a.province].filter(Boolean).join(' '),
        a.postalCode,
        a.country,
      ]
        .filter((part) => part && part.length > 0)
        .join(', ');
      return {
        'org.legal_name': o.legalName,
        // Nom tel qu'il figure sur la licence ; à défaut, la raison sociale (TPL-CORE-LETTER).
        'org.name_on_rsd_licence': o.nameOnRsdLicence ?? o.legalName,
        'org.neq': o.neq,
        'org.del_number': o.delNumber,
        'org.address.full': address,
      };
    },
    sources,
  );

  const product = provider(
    'product',
    [
      def('product.brand_name'),
      def('product.substances', 'list'),
      def('product.dosage_form'),
      def('product.route'),
      def('product.rsd_schedule_label'),
      def('product.rsd_symbol'),
      def('product.sterile'),
      def('product.storage_condition'),
    ],
    async (entity, locale, keys) => {
      const p = await sources.getProduct(entity.id);
      const v = values(locale);
      const needsSubstances = keys.some((k) =>
        ['product.substances', 'product.rsd_schedule_label', 'product.rsd_symbol'].includes(k),
      );
      const substances = needsSubstances
        ? await Promise.all(p.substanceIds.map((id) => sources.getSubstance(id)))
        : [];
      // Classement le plus restrictif des substances (ordre de RSD_SCHEDULES : annexe 1 d'abord).
      const schedule = substances
        .map((s) => s.rsdSchedule)
        .sort((a, b) => RSD_SCHEDULES.indexOf(a) - RSD_SCHEDULES.indexOf(b))[0];
      const symbol = substances.map((s) => s.symbol).find((s) => s !== 'none') ?? 'none';
      return {
        'product.brand_name': p.brandName,
        'product.substances': substances
          .map((s) => (locale === 'fr' ? s.innFr : s.innEn))
          .join(', '),
        'product.dosage_form': p.dosageForm,
        'product.route': p.route,
        'product.rsd_schedule_label': schedule ? v.rsdSchedule[schedule] : null,
        'product.rsd_symbol': substances.length > 0 ? v.rsdSymbol[symbol] : null,
        'product.sterile': p.sterile ? v.boolean.yes : v.boolean.no,
        'product.storage_condition': p.storageCondition,
      };
    },
    sources,
  );

  const presentation = provider(
    'presentation',
    [
      def('presentation.strength'),
      def('presentation.din'),
      def('presentation.din_status_label'),
      def('presentation.market_date', 'date'),
    ],
    async (entity, locale) => {
      const p = await sources.getPresentation(entity.id);
      return {
        'presentation.strength': p.strength,
        'presentation.din': p.din,
        'presentation.din_status_label': values(locale).dinStatus[p.dinStatus],
        'presentation.market_date': formatIsoDate(p.marketDate, locale),
      };
    },
    sources,
  );

  const authorization = provider(
    'authorization',
    [
      def('authorization.type_label'),
      def('authorization.number'),
      def('authorization.issued_at', 'date'),
      def('authorization.expires_at', 'date'),
    ],
    async (entity, locale) => {
      const a = await sources.getAuthorization(entity.id);
      return {
        'authorization.type_label': values(locale).authorizationType[a.type],
        'authorization.number': a.number,
        'authorization.issued_at': formatIsoDate(a.issuedAt, locale),
        'authorization.expires_at': formatIsoDate(a.expiresAt, locale),
      };
    },
    sources,
  );

  const person = provider(
    'person',
    MERGE_PERSON_ROLES.flatMap((role) => [
      def(`person.${role}.full_name`),
      def(`person.${role}.title`),
    ]),
    // Entité de contexte : l'organisation (Biomed) ; personne désignée en vigueur aujourd'hui.
    async (entity, _locale, keys) => {
      const today = sources.now().toISOString().slice(0, 10);
      const out: Values = {};
      for (const role of MERGE_PERSON_ROLES) {
        if (!keys.some((k) => k.startsWith(`person.${role}.`))) continue;
        const persons = await sources.listPersonsByRole(role, today);
        const found = persons.find((p) => p.organizationId === entity.id);
        out[`person.${role}.full_name`] = found?.fullName;
        out[`person.${role}.title`] = found?.title;
      }
      return out;
    },
    sources,
  );

  const doc = provider(
    'doc',
    [def('doc.number'), def('doc.version'), def('doc.title'), def('doc.effective_at', 'date')],
    async (entity, locale) => {
      const v = await sources.getDocumentVersion(entity.id);
      return {
        'doc.number': v.number,
        'doc.version': v.version,
        'doc.title': v.title,
        'doc.effective_at': formatInstantDate(v.effectiveAt, locale),
      };
    },
    sources,
  );

  const sys = provider(
    'sys',
    [def('sys.today', 'date'), def('sys.user.display_name')],
    // Entité de contexte : l'utilisateur courant.
    async (entity, locale, keys) => ({
      'sys.today': formatInstantDate(sources.now(), locale),
      ...(keys.includes('sys.user.display_name')
        ? { 'sys.user.display_name': await sources.getUserDisplayName(entity.id) }
        : {}),
    }),
    sources,
  );

  return [org, product, presentation, authorization, person, doc, sys];
}
