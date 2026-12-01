/**
 * Règles codées de M3 (`M3_veille_bibliographique.md` §3.2 à §3.4), fonctions pures partagées
 * par l'API, le travailleur et les tests :
 * - {@link computeLiteratureDay0} : jour 0 d'un cas de littérature (table du §3.2) ;
 * - {@link attributeProduct} : assistant d'attribution du produit (§3.4 ; décision finale par le
 *   PSQ) ;
 * - {@link normalizeDoi}, {@link fingerprintSource}, {@link dedupeKey} : dédoublonnage (§3.3 ;
 *   le hachage SHA-256 de l'empreinte est fait par l'appelant).
 *
 * @packageDocumentation
 */
import type { IsoDate, IsoInstant } from '../common.js';
import type { M3Day0Basis, M3ExclusionCriterion } from './enums.js';

/** Fuseau d'affichage et de calcul du jour 0 (`CLAUDE.md` §2). */
export const M3_TIMEZONE = 'America/Toronto';

const torontoDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: M3_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Date civile HE (America/Toronto) d'un instant UTC. */
export function torontoDateOf(instant: IsoInstant): IsoDate {
  const t = Date.parse(instant);
  if (Number.isNaN(t)) throw new RangeError(`instant attendu : ${instant}`);
  return torontoDate.format(new Date(t));
}

// ───────────────────────────── Jour 0 (§3.2) ─────────────────────────────

/** Où les 4 critères minimaux sont établis. */
export type M3CriteriaSource = 'notice' | 'full_text' | 'author_response';

/** Entrée de {@link computeLiteratureDay0}. */
export interface M3Day0Input {
  /** `M3Article.firstRetrievedAt` : première récupération de la notice. */
  firstRetrievedAt: IsoInstant;
  /** Où les 4 critères sont établis. */
  criteriaSource: M3CriteriaSource;
  /** Résumé de congrès. */
  isConferenceAbstract?: boolean;
  /** `M3ArticleCopy.receivedAt` (obligatoire si `criteriaSource = full_text`). */
  fullTextReceivedAt?: IsoInstant;
  /** Réponse de l'auteur qui réunit les critères (obligatoire si `author_response`). */
  authorCriteriaMetAt?: IsoInstant;
  /** Réception par un tiers sous contrat (fournisseur de veille, concédant mandaté). */
  receivedByContractorAt?: IsoInstant;
  /** Information de suivi importante : nouvelle date de réception (transmise à M1 en suivi). */
  followUpReceivedAt?: IsoInstant;
}

/** Résultat de {@link computeLiteratureDay0}. */
export interface M3Day0Result {
  day0: IsoDate;
  basis: M3Day0Basis;
}

/** Erreur : donnée obligatoire du §3.2 absente. */
export class M3Day0InputError extends Error {
  constructor(field: string) {
    super(`jour 0 : ${field} obligatoire`);
    this.name = 'M3Day0InputError';
  }
}

/**
 * Jour 0 d'un cas de littérature (§3.2, politique `m3.day0.policy = retrieval`, prudente) :
 * 1. information de suivi importante → nouvelle date de réception (`followup_information`) ;
 * 2. notice ou article transmis par un tiers sous contrat → réception par le tiers
 *    (`contractor_receipt`) ;
 * 3. critères réunis par la réponse de l'auteur → date de la réponse (`author_followup`) ;
 * 4. critères établis à la lecture du texte intégral → réception du texte (`full_text_receipt`) ;
 * 5. critères visibles dans la notice → première récupération (`conference_abstract` pour un
 *    résumé de congrès, sinon `notice_retrieval`).
 *
 * Le jour 0 est la date HE de l'instant retenu.
 */
export function computeLiteratureDay0(input: M3Day0Input): M3Day0Result {
  if (input.followUpReceivedAt) {
    return { day0: torontoDateOf(input.followUpReceivedAt), basis: 'followup_information' };
  }
  if (input.receivedByContractorAt) {
    return { day0: torontoDateOf(input.receivedByContractorAt), basis: 'contractor_receipt' };
  }
  switch (input.criteriaSource) {
    case 'author_response':
      if (!input.authorCriteriaMetAt) throw new M3Day0InputError('authorCriteriaMetAt');
      return { day0: torontoDateOf(input.authorCriteriaMetAt), basis: 'author_followup' };
    case 'full_text':
      if (!input.fullTextReceivedAt) throw new M3Day0InputError('fullTextReceivedAt');
      return { day0: torontoDateOf(input.fullTextReceivedAt), basis: 'full_text_receipt' };
    case 'notice':
      return {
        day0: torontoDateOf(input.firstRetrievedAt),
        basis: input.isConferenceAbstract ? 'conference_abstract' : 'notice_retrieval',
      };
  }
}

// ───────────────────────────── Attribution du produit (§3.4) ─────────────────────────────

/** Marque citée dans l'article. */
export type M3CitedBrand =
  /** Marque Biomed (`Bio-…`). */
  | 'biomed'
  /** Marque d'un autre titulaire. */
  | 'other_mah'
  /** Marque du concédant pour un produit identique (QO 2). */
  | 'licensor_identical'
  /** Aucune marque citée. */
  | 'none';

/**
 * Entrée de {@link attributeProduct}. Une valeur `undefined` signifie « inconnu » : le doute
 * conduit à présumer le produit de Biomed (étape 6).
 */
export interface M3AttributionInput {
  sameActiveIngredient?: boolean;
  /** L'auteur suspecte le produit (et non un autre produit en cause). */
  authorSuspectsProduct?: boolean;
  citedBrand?: M3CitedBrand;
  /** Pays de l'événement commercialisé par Biomed pour ce produit. */
  eventCountryMarketedByBiomed?: boolean;
  /** Forme pharmaceutique commercialisée par Biomed. */
  dosageFormMarketedByBiomed?: boolean;
  /** Exposition antérieure à la première vente du DIN Biomed. */
  exposureBeforeFirstSale?: boolean;
}

/** Proposition de l'assistant (la décision finale appartient au PSQ). */
export type M3AttributionDecision =
  | 'not_applicable'
  | 'other_mah_product_suspected'
  | 'own_product'
  | 'excluded_not_own_product'
  | 'presumed_own_product';

/** Résultat de {@link attributeProduct}. */
export interface M3AttributionProposal {
  decision: M3AttributionDecision;
  /** Étape du §3.4 qui a décidé (1 à 6). */
  step: 1 | 2 | 3 | 4 | 5 | 6;
  exclusionCriterion?: M3ExclusionCriterion;
  presumedOwnProduct: boolean;
  /** Mention « marque non identifiée » transmise à M1 (REQ-M3-011). */
  brandNotIdentified: boolean;
  /** Question ouverte à trancher (cas du concédant, QO 2). */
  openQuestion?: string;
}

const presumed = (
  step: 4 | 5 | 6,
  brandNotIdentified: boolean,
  openQuestion?: string,
): M3AttributionProposal => ({
  decision: 'presumed_own_product',
  step,
  presumedOwnProduct: true,
  brandNotIdentified,
  ...(openQuestion ? { openQuestion } : {}),
});

const excluded = (criterion: M3ExclusionCriterion, step: 4 | 5): M3AttributionProposal => ({
  decision: 'excluded_not_own_product',
  step,
  exclusionCriterion: criterion,
  presumedOwnProduct: false,
  brandNotIdentified: step === 5,
});

/**
 * Assistant d'attribution du produit (§3.4), appliqué dans l'ordre ; tout doute (valeur
 * inconnue) présume le produit de Biomed (étape 6). La marque du concédant pour un produit
 * identique reste « à confirmer » (QO 2) : par prudence, le produit est présumé de Biomed.
 */
export function attributeProduct(input: M3AttributionInput): M3AttributionProposal {
  if (input.sameActiveIngredient === false) {
    return {
      decision: 'not_applicable',
      step: 1,
      presumedOwnProduct: false,
      brandNotIdentified: false,
    };
  }
  if (input.authorSuspectsProduct === false) {
    return {
      decision: 'other_mah_product_suspected',
      step: 2,
      presumedOwnProduct: false,
      brandNotIdentified: false,
    };
  }
  if (input.sameActiveIngredient === undefined || input.authorSuspectsProduct === undefined) {
    return presumed(6, input.citedBrand !== 'biomed');
  }
  switch (input.citedBrand) {
    case 'biomed':
      return {
        decision: 'own_product',
        step: 3,
        presumedOwnProduct: false,
        brandNotIdentified: false,
      };
    case 'other_mah':
      return excluded('product_name', 4);
    case 'licensor_identical':
      return presumed(4, false, 'Q-02');
    case 'none': {
      if (input.eventCountryMarketedByBiomed === false) return excluded('country_of_marketing', 5);
      if (input.dosageFormMarketedByBiomed === false) return excluded('pharmaceutical_form', 5);
      if (input.exposureBeforeFirstSale === true) return excluded('marketing_status', 5);
      const known =
        input.eventCountryMarketedByBiomed !== undefined &&
        input.dosageFormMarketedByBiomed !== undefined &&
        input.exposureBeforeFirstSale !== undefined;
      return presumed(known ? 5 : 6, true);
    }
    case undefined:
      return presumed(6, true);
  }
}

// ───────────────────────────── Dédoublonnage (§3.3) ─────────────────────────────

/** DOI normalisé : minuscules, préfixes `https://doi.org/`, `http://dx.doi.org/`, `doi:` retirés. */
export function normalizeDoi(doi: string): string {
  return doi
    .trim()
    .toLowerCase()
    .replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/, '');
}

/** Titre normalisé pour l'empreinte : minuscules, sans accents ni ponctuation, espaces réduits. */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Chaîne dont le SHA-256 est l'empreinte d'un article (`normalize(title) + first_author_lastname
 * + pub_year`) ; métadonnées bibliographiques publiques, sans PII.
 */
export function fingerprintSource(
  title: string,
  firstAuthorLastName: string,
  pubYear: number,
): string {
  return `${normalizeTitle(title)}|${normalizeTitle(firstAuthorLastName)}|${pubYear}`;
}

/** Seuil de similarité de titre (`pg_trgm`) au-delà duquel une fusion est proposée (§3.3). */
export const M3_TITLE_SIMILARITY_THRESHOLD = 0.92;

/** Clé d'identité exacte d'un article, dans l'ordre PMID, DOI, PUI Embase (§3.3, étape 1). */
export function dedupeKey(ids: {
  pmid?: string;
  doi?: string;
  embasePui?: string;
}): { matchedBy: 'pmid' | 'doi' | 'pui'; value: string } | undefined {
  if (ids.pmid?.trim()) return { matchedBy: 'pmid', value: ids.pmid.trim() };
  if (ids.doi?.trim()) return { matchedBy: 'doi', value: normalizeDoi(ids.doi) };
  if (ids.embasePui?.trim()) return { matchedBy: 'pui', value: ids.embasePui.trim() };
  return undefined;
}
