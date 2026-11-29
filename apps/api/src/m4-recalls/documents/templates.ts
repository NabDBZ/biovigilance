/**
 * Gabarits documentaires de M4 (lot M4-11 ; M4 §10), en français et en anglais, avec leurs champs
 * fusionnés. Le rendu produit le texte structuré que l'éditeur de M0 (TipTap) reprend pour créer
 * la version de document, signée puis rendue en PDF/A par M0 ; la version signée est transmise
 * par M6.
 *
 * - **FRM-0356** : gabarit Biomed (annexe de données) en attendant le formulaire officiel
 *   remplissable (P-14, QO-41 ; `m4.recall.frm0356_biomed_template`).
 * - **Déclaration de perte ou de vol** et **transaction douteuse** : aucun champ PII (REQ-M4-048,
 *   REQ-M4-070) ; le rendu refuse toute valeur qui ressemble à une donnée personnelle.
 * - Rapport mensuel RSD : XLSX + PDF, unités et mg (QO-35).
 * - Déclaration de destruction : signature manuscrite numérisée en plus (QO-33).
 *
 * @packageDocumentation
 */

/** Langue d'un rendu. */
export type M4Lang = 'fr' | 'en';

/** Gabarit de M4. */
export interface M4TemplateDef {
  key: string;
  /** Formats de sortie (M4 §10). */
  formats: readonly string[];
  /** Significations de signature attendues. */
  signatures: readonly string[];
  /** Champs fusionnés ; `pii: true` = interdit dans ce gabarit (rendu refusé). */
  fields: readonly string[];
  /** Aucune PII admise (déclarations au BSC). */
  noPii?: boolean;
  title: Record<M4Lang, string>;
  /** Corps avec des marqueurs `{{champ}}`. */
  body: Record<M4Lang, string>;
}

const t = (def: M4TemplateDef) => def;

/** Gabarits du §10. */
export const M4_TEMPLATES: readonly M4TemplateDef[] = [
  t({
    key: 'm4.hha',
    formats: ['docx', 'pdfa'],
    signatures: ['authored', 'reviewed', 'approved'],
    fields: [
      'number',
      'source',
      'hazard',
      'exposure',
      'probability',
      'severity',
      'class',
      'annexA',
    ],
    title: { fr: 'Évaluation des risques pour la santé', en: 'Health hazard assessment' },
    body: {
      fr: 'ERS {{number}} — source : {{source}}\nDanger : {{hazard}}\nPopulation exposée : {{exposure}}\nProbabilité : {{probability}} ; gravité : {{severity}}\nClasse proposée : {{class}}\nNécessité médicale (annexe A) : {{annexA}}',
      en: 'HHA {{number}} — source: {{source}}\nHazard: {{hazard}}\nExposed population: {{exposure}}\nProbability: {{probability}}; severity: {{severity}}\nProposed class: {{class}}\nMedical necessity (Appendix A): {{annexA}}',
    },
  }),
  t({
    key: 'm4.frm0356',
    formats: ['pdf'],
    signatures: ['submitted'],
    fields: [
      'reportType',
      'brandName',
      'din',
      'recallClass',
      'depth',
      'reason',
      'problemIdentifiedAt',
      'decisionAt',
      'plannedStartAt',
      'plannedEndAt',
      'company',
      'lots',
      'causesShortage',
      'licensor',
    ],
    title: {
      fr: 'FRM-0356 — Données du signalement de rappel (gabarit Biomed)',
      en: 'FRM-0356 — Recall report data (Biomed template)',
    },
    body: {
      fr: 'Sect. 1 — Type de rapport : {{reportType}}\nSect. 2 — Produit : {{brandName}} (DIN {{din}}) ; classe : {{recallClass}} ; étendue : {{depth}} ; raison : {{reason}}\nDates : décelé {{problemIdentifiedAt}} ; décision {{decisionAt}} ; début prévu {{plannedStartAt}} ; fin prévue {{plannedEndAt}}\nSect. 3 — Entreprise : {{company}}\nSect. 4 — Lots et quantités : {{lots}}\nPénurie prévue : {{causesShortage}}\nSect. 5 — Fabricant ou concédant : {{licensor}}\nDestinataire : Unité Est de la conformité des produits de santé (qoc-coq@hc-sc.gc.ca).',
      en: 'Sect. 1 — Report type: {{reportType}}\nSect. 2 — Product: {{brandName}} (DIN {{din}}); class: {{recallClass}}; depth: {{depth}}; reason: {{reason}}\nDates: identified {{problemIdentifiedAt}}; decision {{decisionAt}}; planned start {{plannedStartAt}}; planned end {{plannedEndAt}}\nSect. 3 — Company: {{company}}\nSect. 4 — Lots and quantities: {{lots}}\nShortage expected: {{causesShortage}}\nSect. 5 — Manufacturer or licensor: {{licensor}}\nRecipient: Health Products Compliance, Eastern Region (qoc-coq@hc-sc.gc.ca).',
    },
  }),
  t({
    key: 'm4.recall_strategy',
    formats: ['docx', 'pdfa'],
    signatures: ['approved'],
    fields: [
      'number',
      'levels',
      'justification',
      'timeline',
      'communications',
      'checks',
      'prevention',
    ],
    title: {
      fr: 'Stratégie et plan d’action du rappel (72 h)',
      en: 'Recall strategy and action plan (72 h)',
    },
    body: {
      fr: 'Rappel {{number}}\nNiveaux de distribution : {{levels}}\nJustification (niveau détaillant exclu) : {{justification}}\nÉchéancier : {{timeline}}\nCommunications : {{communications}}\nVérifications d’efficacité : {{checks}}\nMesures préventives : {{prevention}}',
      en: 'Recall {{number}}\nDistribution levels: {{levels}}\nJustification (retail level excluded): {{justification}}\nTimeline: {{timeline}}\nCommunications: {{communications}}\nEffectiveness checks: {{checks}}\nPreventive measures: {{prevention}}',
    },
  }),
  t({
    key: 'm4.recall_letter',
    formats: ['pdfa'],
    signatures: ['approved'],
    fields: [
      'date',
      'product',
      'strength',
      'lots',
      'expiry',
      'hazard',
      'class',
      'actions',
      'responseBy',
      'contact',
    ],
    title: { fr: 'Rappel urgent de médicament', en: 'Urgent drug recall' },
    body: {
      fr: '{{date}}\nRAPPEL URGENT DE MÉDICAMENT — classe {{class}}\nProduit : {{product}} {{strength}} ; lots : {{lots}} ; expiration : {{expiry}}\nDanger : {{hazard}}\nMesures demandées : {{actions}}\nRéponse attendue au plus tard le {{responseBy}}. Personne-ressource : {{contact}}',
      en: '{{date}}\nURGENT DRUG RECALL — class {{class}}\nProduct: {{product}} {{strength}}; lots: {{lots}}; expiry: {{expiry}}\nHazard: {{hazard}}\nActions required: {{actions}}\nPlease respond by {{responseBy}}. Contact: {{contact}}',
    },
  }),
  t({
    key: 'm4.recall_return_form',
    formats: ['pdfa'],
    signatures: [],
    fields: ['deadline', 'returnAddress', 'customer', 'product', 'lots'],
    title: { fr: 'Formulaire de retour', en: 'Return form' },
    body: {
      fr: 'Retour au plus tard le {{deadline}} à : {{returnAddress}}\nClient : {{customer}}\nProduit : {{product}} ; lots : {{lots}}\nQuantité retournée : ____ ; signature autorisée : ____',
      en: 'Return by {{deadline}} to: {{returnAddress}}\nCustomer: {{customer}}\nProduct: {{product}}; lots: {{lots}}\nQuantity returned: ____; authorized signature: ____',
    },
  }),
  t({
    key: 'm4.recall_final_report',
    formats: ['docx', 'pdfa'],
    signatures: ['approved', 'submitted'],
    fields: ['number', 'reconciliation', 'checks', 'endedAt', 'allNotified', 'rootCause', 'capa'],
    title: { fr: 'Rapport final du rappel', en: 'Recall final report' },
    body: {
      fr: 'Rappel {{number}} terminé le {{endedAt}}\nRapprochement par lot : {{reconciliation}}\nVérifications d’efficacité : {{checks}}\nTous les destinataires ont été avisés : {{allNotified}}\nCause fondamentale : {{rootCause}} ; CAPA : {{capa}}',
      en: 'Recall {{number}} ended on {{endedAt}}\nReconciliation by lot: {{reconciliation}}\nEffectiveness checks: {{checks}}\nAll consignees notified: {{allNotified}}\nRoot cause: {{rootCause}}; CAPA: {{capa}}',
    },
  }),
  t({
    key: 'm4.shortage_hps_fields',
    formats: ['text', 'pdfa'],
    signatures: [],
    fields: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'],
    title: {
      fr: 'Champs a) à l) pour le site des pénuries',
      en: 'Fields (a) to (l) for the shortages website',
    },
    body: {
      fr: 'a) {{a}}\nb) {{b}}\nc) {{c}}\nd) {{d}}\ne) {{e}}\nf) {{f}}\ng) {{g}}\nh) {{h}}\ni) {{i}}\nj) {{j}}\nk) {{k}}\nl) {{l}}',
      en: '(a) {{a}}\n(b) {{b}}\n(c) {{c}}\n(d) {{d}}\n(e) {{e}}\n(f) {{f}}\n(g) {{g}}\n(h) {{h}}\n(i) {{i}}\n(j) {{j}}\n(k) {{k}}\n(l) {{l}}',
    },
  }),
  t({
    key: 'm4.discontinuation_minister_notice',
    formats: ['pdfa'],
    signatures: ['submitted'],
    fields: ['din', 'discontinuationDate', 'latestExpiry', 'lot'],
    title: {
      fr: 'Avis de cessation de vente (C.01.014.7)',
      en: 'Notice of discontinuation of sale (C.01.014.7)',
    },
    body: {
      fr: 'DIN : {{din}}\nDate de cessation : {{discontinuationDate}}\nDate limite d’utilisation la plus tardive : {{latestExpiry}} (lot {{lot}})',
      en: 'DIN: {{din}}\nDiscontinuation date: {{discontinuationDate}}\nLatest expiry date: {{latestExpiry}} (lot {{lot}})',
    },
  }),
  t({
    key: 'm4.no_sale_notice',
    formats: ['pdfa'],
    signatures: ['submitted'],
    fields: ['din', 'lastSale'],
    title: { fr: 'Avis d’absence de vente (C.01.014.71)', en: 'Notice of no sale (C.01.014.71)' },
    body: {
      fr: 'DIN : {{din}}\nDernière vente : {{lastSale}}',
      en: 'DIN: {{din}}\nLast sale: {{lastSale}}',
    },
  }),
  t({
    key: 'm4.rsd_loss_theft_report',
    formats: ['pdf'],
    signatures: ['submitted'],
    noPii: true,
    fields: [
      'number',
      'licence',
      'type',
      'knowledgeAt',
      'agentDiscoveredAt',
      'substances',
      'circumstances',
      'police',
      'agent',
      'transport',
    ],
    title: {
      fr: 'Déclaration de perte ou de vol de substances désignées',
      en: 'Loss or theft report — controlled substances',
    },
    body: {
      fr: 'Incident {{number}} — licence {{licence}}\nType : {{type}}\nPrise de connaissance : {{knowledgeAt}} ; découverte par le mandataire : {{agentDiscoveredAt}}\nSubstances et quantités : {{substances}}\nCirconstances : {{circumstances}}\nPolice : {{police}}\nMandataire : {{agent}} ; transport : {{transport}}\nAucun renseignement personnel de patient.',
      en: 'Incident {{number}} — licence {{licence}}\nType: {{type}}\nKnowledge: {{knowledgeAt}}; discovery by agent: {{agentDiscoveredAt}}\nSubstances and quantities: {{substances}}\nCircumstances: {{circumstances}}\nPolice: {{police}}\nAgent: {{agent}}; transport: {{transport}}\nNo patient personal information.',
    },
  }),
  t({
    key: 'm4.rsd_suspicious_tx_report',
    formats: ['pdfa'],
    signatures: ['submitted'],
    noPii: true,
    fields: ['number', 'counterparty', 'transaction', 'grounds'],
    title: {
      fr: 'Déclaration de transaction douteuse (art. 69)',
      en: 'Suspicious transaction report (s. 69)',
    },
    body: {
      fr: 'Incident {{number}}\nContrepartie (organisation) : {{counterparty}}\nTransaction : {{transaction}}\nMotifs : {{grounds}}',
      en: 'Incident {{number}}\nCounterparty (organization): {{counterparty}}\nTransaction: {{transaction}}\nGrounds: {{grounds}}',
    },
  }),
  t({
    key: 'm4.rsd_monthly_report',
    formats: ['xlsx', 'pdfa'],
    signatures: ['authored', 'submitted'],
    fields: ['facility', 'period', 'lines', 'physicalCount', 'explainedLosses'],
    title: {
      fr: 'Rapport mensuel — substances désignées',
      en: 'Monthly report — controlled substances',
    },
    body: {
      fr: 'Installation {{facility}} — période {{period}}\nLignes (unités et mg) : {{lines}}\nInventaire physique : {{physicalCount}}\nPertes explicables : {{explainedLosses}}',
      en: 'Facility {{facility}} — period {{period}}\nLines (units and mg): {{lines}}\nPhysical count: {{physicalCount}}\nExplained losses: {{explainedLosses}}',
    },
  }),
  t({
    key: 'm4.rsd_monthly_nil',
    formats: ['pdfa'],
    signatures: ['submitted'],
    fields: ['facility', 'period'],
    title: { fr: 'Rapport mensuel « néant »', en: 'Monthly report — nil' },
    body: {
      fr: 'Installation {{facility}} — période {{period}} : aucune activité.',
      en: 'Facility {{facility}} — period {{period}}: no activity.',
    },
  }),
  t({
    key: 'm4.rsd_destruction_request',
    formats: ['pdfa'],
    signatures: ['authored'],
    fields: ['address', 'licence', 'plannedAt', 'method', 'lines', 'persons'],
    title: { fr: 'Demande de destruction (art. 73)', en: 'Destruction request (s. 73)' },
    body: {
      fr: 'Adresse : {{address}} ; licence : {{licence}}\nDate prévue : {{plannedAt}} ; méthode : {{method}}\nSubstances, DIN, quantités, valeur marchande : {{lines}}\nPersonnes proposées : {{persons}}',
      en: 'Address: {{address}}; licence: {{licence}}\nPlanned date: {{plannedAt}}; method: {{method}}\nSubstances, DIN, quantities, market value: {{lines}}\nProposed persons: {{persons}}',
    },
  }),
  t({
    key: 'm4.rsd_destruction_declaration',
    formats: ['pdfa'],
    signatures: ['witnessed', 'witnessed', 'approved'],
    fields: ['performer', 'witnesses', 'address', 'date', 'method', 'lines'],
    title: { fr: 'Déclaration commune de destruction', en: 'Joint destruction declaration' },
    body: {
      fr: 'Exécutant : {{performer}}\nTémoins (nom et titre en lettres moulées) : {{witnesses}}\nAdresse : {{address}} ; date : {{date}} ; méthode : {{method}}\nSubstances et quantités : {{lines}}\nSignature manuscrite numérisée jointe (QO-33).',
      en: 'Performer: {{performer}}\nWitnesses (printed name and title): {{witnesses}}\nAddress: {{address}}; date: {{date}}; method: {{method}}\nSubstances and quantities: {{lines}}\nScanned wet-ink signature attached (QO-33).',
    },
  }),
  t({
    key: 'm4.rsd_written_order_return',
    formats: ['pdfa'],
    signatures: ['approved'],
    fields: ['dealer', 'counterparty', 'date', 'lines', 'destruction', 'basis'],
    title: {
      fr: 'Commande écrite de retour (art. 92(3), 56)',
      en: 'Written order for return (s. 92(3), 56)',
    },
    body: {
      fr: 'Distributeur autorisé : {{dealer}}\nContrepartie : {{counterparty}}\nDate : {{date}} ; base : {{basis}}\nSubstance ou produit fini et quantité : {{lines}}\nDestruction : {{destruction}}',
      en: 'Licensed dealer: {{dealer}}\nCounterparty: {{counterparty}}\nDate: {{date}}; basis: {{basis}}\nSubstance or finished product and quantity: {{lines}}\nFor destruction: {{destruction}}',
    },
  }),
];

/** Gabarit par clé. */
export function m4Template(key: string): M4TemplateDef {
  const def = M4_TEMPLATES.find((x) => x.key === key);
  if (!def) throw new Error(`gabarit M4 inconnu : ${key}`);
  return def;
}

/** Motifs de données personnelles refusés dans un gabarit sans PII (contrôle automatique, §12-6). */
const PII_PATTERNS: readonly RegExp[] = [
  /\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/, // téléphone
  /\b\d{3}[-. ]\d{4}\b/, // téléphone court
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, // courriel personnel
  /\b(19|20)\d{2}-\d{2}-\d{2}\b.*\bnaissance\b/i, // date de naissance
  /\b[A-Z]{4}\s?\d{4}\s?\d{4}\b/, // n° d'assurance maladie (format RAMQ)
  /\bpatient(e)?\s*:/i,
];

/** Erreur de rendu (PII dans un gabarit sans PII, champ manquant). */
export class M4TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'M4TemplateError';
  }
}

/**
 * Rend un gabarit : remplace les marqueurs `{{champ}}` (champ absent : « — »). Un gabarit
 * `noPii` refuse toute valeur qui ressemble à une donnée personnelle (aucun PII n'est rendu).
 */
export function renderM4Template(
  key: string,
  lang: M4Lang,
  data: Record<string, string | number | boolean | null | undefined>,
): { title: string; text: string } {
  const def = m4Template(key);
  for (const k of Object.keys(data)) {
    if (!def.fields.includes(k)) throw new M4TemplateError(`champ inconnu de ${key} : ${k}`);
  }
  if (def.noPii) {
    for (const [k, v] of Object.entries(data)) {
      if (typeof v === 'string' && PII_PATTERNS.some((re) => re.test(v))) {
        throw new M4TemplateError(
          `valeur refusée dans ${key} (${k}) : donnée personnelle possible`,
        );
      }
    }
  }
  const text = def.body[lang].replace(/\{\{(\w+)\}\}/g, (_m, f: string) => {
    const v = data[f];
    if (v === undefined || v === null || v === '') return '—';
    if (typeof v === 'boolean') return lang === 'fr' ? (v ? 'oui' : 'non') : v ? 'yes' : 'no';
    return String(v);
  });
  return { title: def.title[lang], text };
}
