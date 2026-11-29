/**
 * Import et contrôle du XML REP (lot M6-06 ; REQ-M6-015, REQ-M6-017 : règles I06, I08, I09,
 * I10, I11 des règles non-eCTD v5.3). Le XML RT (`rt-*.xml`, un par transaction) ou PI est
 * produit par le modèle de Santé Canada : M6 ne le modifie pas, il l'analyse.
 *
 * Ce que la spec fixe : `product_name` et `company_id` non vides (I09), `software_version`
 * acceptée (I11), numéro de dossier du XML égal au dossier de premier niveau (I06) et conforme au
 * format (I08). Ce qu'elle ne fixe pas : le nom de l'élément qui porte le numéro de dossier. Le
 * numéro est donc **cherché dans tout le texte du document** (valeurs conformes au format I08),
 * sans supposer de nom d'élément ; plusieurs numéros distincts sont un constat. Les éléments du
 * type d'activité et de la description de transaction ne sont lus que si leur nom est fourni par
 * les paramètres (`fieldMap`, vide par défaut). La validation XSD n'est faite que si un schéma
 * est fourni (feuilles de style REP obtenues par la démarche 1, P-02) ; sinon un avertissement
 * à justifier est émis (valeur prudente).
 *
 * @packageDocumentation
 */
import { DOMParser, type Document, type Element, type Node } from '@xmldom/xmldom';
import { clipPath, type RuleFinding } from '../validation/finding.js';

/** Format d'un numéro de dossier (I08 ; préfixe `e` à confirmer, QO-28). */
export const M6_REP_DOSSIER_CODE_PATTERN = /^(e\d{6}|[pdmvcq]\d{6}|f\d{7})$/;
const CODE_IN_TEXT = /\b(e\d{6}|[pdmvcq]\d{6}|f\d{7})\b/g;

/**
 * Versions des modèles REP au 2026-11-28 (REQ-M6-015). Valeurs par défaut de la liste des
 * `software_version` acceptées (I11) ; la correspondance exacte entre `software_version` et la
 * version publiée du modèle est à confirmer (QO-27) : la liste est un paramètre.
 */
export const M6_REP_TEMPLATE_VERSIONS = {
  co: '2026-10-15',
  rt: '2025-09-10',
  pi: '2024-02-12',
} as const;

/** Type de modèle importé. */
export type RepKind = 'rt' | 'pi';

/** Options de l'analyse. */
export interface RepAnalysisOptions {
  kind: RepKind;
  /** Nom du fichier importé (contrôle `rt-*.xml`). */
  fileName: string;
  /** Dossier de premier niveau du paquet (I06). */
  expectedDossierCode?: string;
  /** `software_version` acceptées (I11). */
  acceptedVersions: readonly string[];
  /** Numéro de compagnie du profil (contrôle de cohérence BioVigil). */
  profileCompanyId?: string;
  /** Noms d'éléments supplémentaires à lire (aucun par défaut). */
  fieldMap?: { regulatoryActivityType?: string; transactionDescription?: string };
  /** Validation XSD optionnelle (renvoie les erreurs du schéma). */
  xsdValidate?: (xml: string) => Promise<string[]> | string[];
}

/** Résultat de l'analyse. */
export interface RepAnalysis {
  wellFormed: boolean;
  templateVersion?: string;
  templateVersionAccepted: boolean;
  dossierCode?: string;
  companyId?: string;
  productName?: string;
  regulatoryActivityType?: string;
  transactionDescription?: string;
  findings: RuleFinding[];
}

function texts(doc: Document, localName: string): string[] {
  const out: string[] = [];
  const all = doc.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all.item(i);
    if (el && (el.localName ?? el.nodeName) === localName) out.push((el.textContent ?? '').trim());
  }
  return out;
}

function allText(node: Node, acc: string[] = []): string[] {
  if (node.nodeType === 3 || node.nodeType === 4) acc.push(node.nodeValue ?? '');
  if (node.nodeType === 1) {
    const el = node as Element;
    for (let i = 0; i < el.attributes.length; i++) acc.push(el.attributes.item(i)?.value ?? '');
  }
  for (let c = node.firstChild; c; c = c.nextSibling) allText(c, acc);
  return acc;
}

/** Analyse un XML REP (RT ou PI) : règles I06, I08, I09, I11 et nom du fichier. */
export async function analyzeRepXml(xml: string, opts: RepAnalysisOptions): Promise<RepAnalysis> {
  const findings: RuleFinding[] = [];
  const path = clipPath(opts.fileName);
  const add = (
    ruleCode: string,
    severity: RuleFinding['severity'],
    key: string,
    params?: RuleFinding['messageParams'],
  ) =>
    findings.push({
      ruleCode,
      severity,
      filePath: path,
      messageKey: `m6.findings.${key}`,
      ...(params ? { messageParams: params } : {}),
    });

  const parseErrors: string[] = [];
  let doc: Document | undefined;
  try {
    doc = new DOMParser({
      onError: (level: string) => {
        if (level !== 'warning') parseErrors.push(level);
      },
    }).parseFromString(xml, 'text/xml');
  } catch {
    parseErrors.push('fatal');
  }
  if (parseErrors.length || !doc?.documentElement) {
    add('REP-XML', 'error', 'rep_not_well_formed');
    return { wellFormed: false, templateVersionAccepted: false, findings };
  }
  if (opts.kind === 'rt' && !/^rt-.+\.xml$/.test(opts.fileName)) {
    add('REP-NAME', 'warning', 'rep_rt_file_name');
  }
  if (opts.xsdValidate) {
    const errs = await opts.xsdValidate(xml);
    if (errs.length) add('REP-XSD', 'error', 'rep_schema_invalid', { count: errs.length });
  } else {
    add('REP-XSD', 'warning', 'rep_schema_unavailable');
  }

  const one = (name: string) => texts(doc, name).find((v) => v.length > 0);
  const productName = one('product_name');
  const companyId = one('company_id');
  const templateVersion = one('software_version');
  if (opts.kind === 'rt') {
    if (!productName) add('NONECTD-I09', 'error', 'rep_product_name_missing');
    if (!companyId) add('NONECTD-I09', 'error', 'rep_company_id_missing');
  }
  if (companyId && opts.profileCompanyId && companyId !== opts.profileCompanyId) {
    add('BV-REP-COMPANY', 'warning', 'rep_company_id_differs_from_profile');
  }
  const templateVersionAccepted =
    templateVersion !== undefined && opts.acceptedVersions.includes(templateVersion);
  if (!templateVersionAccepted) {
    add(
      'NONECTD-I11',
      'error',
      templateVersion ? 'rep_version_not_accepted' : 'rep_version_missing',
      templateVersion ? { version: templateVersion.slice(0, 50) } : undefined,
    );
  }

  const codes = [
    ...new Set(
      allText(doc.documentElement).flatMap((t) =>
        [...t.matchAll(CODE_IN_TEXT)].map((m) => m[1] as string),
      ),
    ),
  ];
  const dossierCode = codes.length === 1 ? codes[0] : undefined;
  if (opts.kind === 'rt') {
    if (codes.length === 0) add('NONECTD-I08', 'error', 'rep_dossier_code_missing');
    if (codes.length > 1)
      add('NONECTD-I06', 'error', 'rep_dossier_code_ambiguous', { count: codes.length });
    if (
      opts.expectedDossierCode &&
      codes.length >= 1 &&
      !codes.includes(opts.expectedDossierCode)
    ) {
      add('NONECTD-I06', 'error', 'rep_dossier_code_mismatch', {
        expected: opts.expectedDossierCode,
        found: codes.join(','),
      });
    }
  }
  const mapped = (name?: string) => (name ? one(name) : undefined);
  const regulatoryActivityType = mapped(opts.fieldMap?.regulatoryActivityType);
  const transactionDescription = mapped(opts.fieldMap?.transactionDescription);
  return {
    wellFormed: true,
    ...(templateVersion ? { templateVersion: templateVersion.slice(0, 50) } : {}),
    templateVersionAccepted,
    ...(dossierCode ? { dossierCode } : {}),
    ...(companyId ? { companyId: companyId.slice(0, 50) } : {}),
    ...(productName ? { productName: productName.slice(0, 500) } : {}),
    ...(regulatoryActivityType
      ? { regulatoryActivityType: regulatoryActivityType.slice(0, 100) }
      : {}),
    ...(transactionDescription
      ? { transactionDescription: transactionDescription.slice(0, 500) }
      : {}),
    findings,
  };
}
