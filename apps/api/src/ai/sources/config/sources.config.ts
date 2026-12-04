/**
 * Configuration du module des sources IA (IA-01 §5.2, lot L3) : titres de section des
 * monographies canadiennes (ancien format, format numéroté 1 à 16, français et anglais),
 * rubriques des résumés structurés, libellés et taille des passages.
 *
 * **Aucune liste de titres dans la logique** : les découpeurs ne lisent que cet objet. Pour ajouter
 * un titre, modifier ce fichier (et ses tests), jamais le code des découpeurs.
 *
 * @packageDocumentation
 */

/** Titre de partie (niveau 0) : motif (RegExp, insensible à la casse) → libellé du chemin. */
export interface PartHeadingDef {
  pattern: string;
  /** Libellé ; `$1` est remplacé par le premier groupe capturé (numéro romain). */
  label: string;
}

/** Configuration de la découpe des monographies. */
export interface MonographConfig {
  /** Parties (PART I/II/III, PARTIE I/II/III). */
  parts: PartHeadingDef[];
  /** Titres de section de niveau 1 (comparaison exacte après normalisation). */
  sections: string[];
  /** Sous-titres connus (niveau 2), quel que soit le titre parent. */
  subsections: string[];
  /** Préfixe numérique facultatif des titres de niveau 1 (format numéroté 1 à 16). */
  sectionNumberPattern: string;
  /** Titre numéroté générique de niveau 1 (ex. `12 SPECIAL HANDLING INSTRUCTIONS`). */
  numberedSectionPattern: string;
  /** Sous-titre numéroté (`7.1 …` → niveau 2, `7.1.1 …` → niveau 3). */
  numberedSubsectionPattern: string;
  /** Longueur maximale d'un titre. */
  maxHeadingChars: number;
  /**
   * Sous-titres « mis en forme » : police différente du corps ou plus grande, ligne courte.
   * **Désactivés par défaut** (risque de faux titres) : seuls les sous-titres listés et numérotés
   * comptent tant que `enabled` est faux.
   */
  styledHeadings: { enabled: boolean; maxChars: number; minSizeRatio: number };
  /** Titres de table des matières (la page qui les porte sert au repli). */
  tocHeadings: string[];
  /** Entrée de table des matières : titre, points de conduite, numéro de page. */
  tocEntryPattern: string;
  /** Repli sur la table des matières si moins de N titres de niveau 1 sont reconnus. */
  tocFallbackMinSections: number;
  /** Lignes ignorées (en-têtes et pieds de page courants, numéros de page). */
  ignoredLinePatterns: string[];
  /** Libellé du chemin avant le premier titre. */
  frontMatterLabel: string;
}

/** Configuration des résumés PubMed. */
export interface AbstractConfig {
  /** Rubriques reconnues (insensible à la casse) en plus des libellés tout en majuscules. */
  knownLabels: string[];
  /** `LIBELLÉ: texte` en début de ligne (M3 joint les `AbstractText` étiquetés par `\n`). */
  labelPattern: string;
  titleLabel: string;
  abstractLabel: string;
  licence: string;
  /** URL d'une notice ; `{pmid}` est remplacé. */
  urlTemplate: string;
  /** Codes de langue PubMed (ISO 639-2) → codes courts. */
  languageMap: Record<string, string>;
}

/** Configuration des avis publics. */
export interface NoticeConfig {
  /** Libellés du chemin de section par type d'avis et par langue. */
  kindLabels: Record<'recall' | 'hc_announcement', Record<string, string>>;
  /** Libellés des champs d'un rappel, par langue. */
  recallFieldLabels: Record<string, Record<'title' | 'product' | 'issue' | 'category', string>>;
}

/** Configuration complète. */
export interface AiSourcesConfig {
  monograph: MonographConfig;
  abstract: AbstractConfig;
  notice: NoticeConfig;
  /** Taille visée d'un passage (coupé en fin de phrase au-delà). */
  targetPassageChars: number;
  /** Taille maximale d'un passage (coupé en fin de ligne au-delà). */
  maxPassageChars: number;
}

/** Configuration par défaut. */
export const AI_SOURCES_CONFIG: AiSourcesConfig = {
  monograph: {
    parts: [
      { pattern: '^PART\\s+(III|II|I)\\b', label: 'PART $1' },
      { pattern: '^PARTIE\\s+(III|II|I)\\b', label: 'PARTIE $1' },
    ],
    sections: [
      // Ancien format (avant 2016), anglais.
      'TABLE OF CONTENTS',
      'SUMMARY PRODUCT INFORMATION',
      'DESCRIPTION',
      'INDICATIONS AND CLINICAL USE',
      'CONTRAINDICATIONS',
      'SERIOUS WARNINGS AND PRECAUTIONS',
      'WARNINGS AND PRECAUTIONS',
      'ADVERSE REACTIONS',
      'DRUG INTERACTIONS',
      'DOSAGE AND ADMINISTRATION',
      'OVERDOSAGE',
      'ACTION AND CLINICAL PHARMACOLOGY',
      'STORAGE AND STABILITY',
      'SPECIAL HANDLING INSTRUCTIONS',
      'DOSAGE FORMS, COMPOSITION AND PACKAGING',
      'PHARMACEUTICAL INFORMATION',
      'CLINICAL TRIALS',
      'DETAILED PHARMACOLOGY',
      'MICROBIOLOGY',
      'TOXICOLOGY',
      'REFERENCES',
      // Partie III (ancien format), anglais.
      'ABOUT THIS MEDICATION',
      'INTERACTIONS WITH THIS MEDICATION',
      'PROPER USE OF THIS MEDICATION',
      'SIDE EFFECTS AND WHAT TO DO ABOUT THEM',
      'HOW TO STORE IT',
      'REPORTING SUSPECTED SIDE EFFECTS',
      'MORE INFORMATION',
      // Format numéroté (1 à 16), anglais.
      'RECENT MAJOR LABEL CHANGES',
      'INDICATIONS',
      'SERIOUS WARNINGS AND PRECAUTIONS BOX',
      'DOSAGE FORMS, STRENGTHS, COMPOSITION AND PACKAGING',
      'CLINICAL PHARMACOLOGY',
      'STORAGE, STABILITY AND DISPOSAL',
      'NON-CLINICAL TOXICOLOGY',
      'SUPPORTING PRODUCT MONOGRAPHS',
      'PATIENT MEDICATION INFORMATION',
      // Ancien format, français.
      'TABLE DES MATIÈRES',
      'RENSEIGNEMENTS SOMMAIRES SUR LE PRODUIT',
      'INDICATIONS ET UTILISATION CLINIQUE',
      'CONTRE-INDICATIONS',
      'MISES EN GARDE ET PRÉCAUTIONS IMPORTANTES',
      'MISES EN GARDE ET PRÉCAUTIONS',
      'EFFETS INDÉSIRABLES',
      'INTERACTIONS MÉDICAMENTEUSES',
      'POSOLOGIE ET ADMINISTRATION',
      'SURDOSAGE',
      "MODE D'ACTION ET PHARMACOLOGIE CLINIQUE",
      'MODE D’ACTION ET PHARMACOLOGIE CLINIQUE',
      'ENTREPOSAGE ET STABILITÉ',
      'INSTRUCTIONS PARTICULIÈRES DE MANIPULATION',
      'FORMES POSOLOGIQUES, COMPOSITION ET CONDITIONNEMENT',
      'RENSEIGNEMENTS PHARMACEUTIQUES',
      'ESSAIS CLINIQUES',
      'PHARMACOLOGIE DÉTAILLÉE',
      'MICROBIOLOGIE',
      'TOXICOLOGIE',
      'RÉFÉRENCES',
      // Format numéroté (1 à 16), français.
      'MODIFICATIONS IMPORTANTES APPORTÉES RÉCEMMENT À LA MONOGRAPHIE',
      'ENCADRÉ SUR LES MISES EN GARDE ET PRÉCAUTIONS IMPORTANTES',
      'FORMES POSOLOGIQUES, CONCENTRATIONS, COMPOSITION ET CONDITIONNEMENT',
      'PHARMACOLOGIE CLINIQUE',
      'CONSERVATION, STABILITÉ ET MISE AU REBUT',
      'PARTICULARITÉS DE MANIPULATION DU PRODUIT',
      'TOXICOLOGIE NON CLINIQUE',
      'MONOGRAPHIES DE PRODUIT DE SOUTIEN',
      'RENSEIGNEMENTS SUR LE MÉDICAMENT POUR LE PATIENT',
    ],
    subsections: [
      // WARNINGS AND PRECAUTIONS / MISES EN GARDE ET PRÉCAUTIONS.
      'General',
      'Carcinogenesis and Mutagenesis',
      'Cardiovascular',
      'Dependence/Tolerance',
      'Driving and Operating Machinery',
      'Ear/Nose/Throat',
      'Endocrine and Metabolism',
      'Gastrointestinal',
      'Genitourinary',
      'Hematologic',
      'Hepatic/Biliary/Pancreatic',
      'Immune',
      'Monitoring and Laboratory Tests',
      'Musculoskeletal',
      'Neurologic',
      'Ophthalmologic',
      'Peri-Operative Considerations',
      'Psychiatric',
      'Renal',
      'Reproductive Health: Female and Male Potential',
      'Respiratory',
      'Sensitivity/Resistance',
      'Sexual Function/Reproduction',
      'Skin',
      'Special Populations',
      'Pregnant Women',
      'Breast-feeding',
      'Nursing Women',
      'Pediatrics',
      'Geriatrics',
      'Généralités',
      'Carcinogenèse et mutagenèse',
      'Appareil cardiovasculaire',
      'Dépendance/tolérance',
      'Conduite de véhicules et utilisation de machines',
      'Système endocrinien et métabolisme',
      'Appareil digestif',
      'Système sanguin',
      'Fonctions hépatique, biliaire et pancréatique',
      'Système immunitaire',
      'Surveillance et examens de laboratoire',
      'Système nerveux',
      'Fonction rénale',
      'Appareil respiratoire',
      'Peau',
      'Populations particulières',
      'Femmes enceintes',
      'Allaitement',
      'Enfants',
      'Personnes âgées',
      // ADVERSE REACTIONS / EFFETS INDÉSIRABLES.
      'Adverse Drug Reaction Overview',
      'Clinical Trial Adverse Drug Reactions',
      'Less Common Clinical Trial Adverse Drug Reactions',
      'Abnormal Hematologic and Clinical Chemistry Findings',
      'Post-Market Adverse Drug Reactions',
      'Aperçu des effets indésirables',
      'Effets indésirables observés dans les essais cliniques',
      'Effets indésirables peu courants observés au cours des essais cliniques',
      'Résultats hématologiques et biochimiques anormaux',
      'Effets indésirables observés après la mise en marché',
      // DRUG INTERACTIONS / INTERACTIONS MÉDICAMENTEUSES.
      'Overview',
      'Drug-Drug Interactions',
      'Drug-Food Interactions',
      'Drug-Herb Interactions',
      'Drug-Laboratory Test Interactions',
      'Drug-Lifestyle Interactions',
      'Aperçu',
      'Interactions médicament-médicament',
      'Interactions médicament-aliment',
      'Interactions médicament-plante médicinale',
      'Effets du médicament sur les essais de laboratoire',
      'Interactions médicament-style de vie',
      // DOSAGE AND ADMINISTRATION / POSOLOGIE ET ADMINISTRATION.
      'Dosing Considerations',
      'Recommended Dose and Dosage Adjustment',
      'Missed Dose',
      'Administration',
      'Considérations posologiques',
      'Posologie recommandée et ajustement posologique',
      'Dose oubliée',
      // ACTION AND CLINICAL PHARMACOLOGY / MODE D'ACTION ET PHARMACOLOGIE CLINIQUE.
      'Mechanism of Action',
      'Pharmacodynamics',
      'Pharmacokinetics',
      'Special Populations and Conditions',
      "Mode d'action",
      'Mode d’action',
      'Pharmacodynamie',
      'Pharmacocinétique',
      'Populations et états pathologiques particuliers',
    ],
    sectionNumberPattern: '^\\d{1,2}\\.?\\s+',
    numberedSectionPattern: "^\\d{1,2}\\.?\\s+[A-ZÀ-Ÿ][A-ZÀ-Ÿ0-9 ,’'&/()-]{2,}$",
    numberedSubsectionPattern: '^(\\d{1,2}\\.\\d{1,2}(?:\\.\\d{1,2})?)\\.?\\s+\\S.*$',
    maxHeadingChars: 120,
    styledHeadings: { enabled: false, maxChars: 80, minSizeRatio: 1.15 },
    tocHeadings: ['TABLE OF CONTENTS', 'TABLE DES MATIÈRES'],
    tocEntryPattern: '^(.*?\\S)\\s*(?:\\.{3,}|…{2,}|\\s\\.\\s\\.)[.\\s…]*(\\d{1,3})$',
    tocFallbackMinSections: 3,
    ignoredLinePatterns: [
      '^(Page|p\\.)\\s*\\d+(\\s*(of|de|sur)\\s*\\d+)?$',
      '^\\d{1,3}$',
      '^(Product Monograph|Monographie de produit)\\b.*\\bPage\\s+\\d+\\s*(of|de|sur)\\s*\\d+$',
    ],
    frontMatterLabel: 'FRONT MATTER',
  },
  abstract: {
    knownLabels: [
      'Background',
      'Introduction',
      'Context',
      'Importance',
      'Objective',
      'Objectives',
      'Aim',
      'Aims',
      'Purpose',
      'Design',
      'Setting',
      'Participants',
      'Patients',
      'Interventions',
      'Methods',
      'Main outcome measures',
      'Measurements',
      'Results',
      'Findings',
      'Case presentation',
      'Case report',
      'Case summary',
      'Discussion',
      'Limitations',
      'Conclusion',
      'Conclusions',
      'Interpretation',
      'Trial registration',
    ],
    labelPattern: "^([A-Za-z][A-Za-z0-9 ,/&()'-]{1,60}):\\s+",
    titleLabel: 'Title',
    abstractLabel: 'Abstract',
    licence: 'PubMed abstract (NLM/NCBI); publisher copyright may apply (REQ-M3-020)',
    urlTemplate: 'https://pubmed.ncbi.nlm.nih.gov/{pmid}/',
    languageMap: { eng: 'en', fre: 'fr', fra: 'fr', spa: 'es', ger: 'de', deu: 'de' },
  },
  notice: {
    kindLabels: {
      recall: { en: 'Recall', fr: 'Rappel' },
      hc_announcement: { en: 'Health Canada announcement', fr: 'Avis de Santé Canada' },
    },
    recallFieldLabels: {
      en: { title: 'Title', product: 'Product', issue: 'Issue', category: 'Category' },
      fr: { title: 'Titre', product: 'Produit', issue: 'Problème', category: 'Catégorie' },
    },
  },
  targetPassageChars: 1200,
  maxPassageChars: 2400,
};
