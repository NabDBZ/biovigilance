/**
 * Fixtures **synthétiques** des sources IA : monographies fictives générées en PDF (pdf-lib),
 * résumés et avis fictifs. Produit inventé (« Velquorastat », DIN fictif), aucune donnée réelle.
 *
 * @packageDocumentation
 */
import { PDFDocument, StandardFonts, type PDFFont } from 'pdf-lib';

/** Bloc de contenu d'une monographie fictive. */
export type Block =
  | { kind: 'title'; text: string }
  | { kind: 'h1'; text: string }
  | { kind: 'h2'; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'toc'; text: string; page: number }
  | { kind: 'break' };

const PAGE = { width: 612, height: 792, margin: 56 };

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) > width && line) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Génère le PDF d'une monographie fictive ; pied de page « Page n of N » sur chaque page. */
export async function buildMonographPdf(
  blocks: readonly Block[],
  footer: (n: number, total: number) => string = (n, t) => `Page ${n} of ${t}`,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('Synthetic product monograph');
  doc.setProducer('BioVigil synthetic fixture');
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - PAGE.margin;
  const width = PAGE.width - 2 * PAGE.margin;
  const newPage = () => {
    page = doc.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - PAGE.margin;
  };
  const draw = (text: string, font: PDFFont, size: number, gapBefore: number) => {
    y -= gapBefore;
    for (const line of wrap(text, font, size, width)) {
      if (y < PAGE.margin + 30) newPage();
      page.drawText(line, { x: PAGE.margin, y, size, font });
      y -= size * 1.3;
    }
  };
  for (const b of blocks) {
    switch (b.kind) {
      case 'break':
        newPage();
        break;
      case 'title':
        draw(b.text, bold, 18, 0);
        break;
      case 'h1':
        draw(b.text, bold, 12, 10);
        break;
      case 'h2':
        draw(b.text, bold, 10, 6);
        break;
      case 'p':
        draw(b.text, regular, 10, 4);
        break;
      case 'toc': {
        const num = String(b.page);
        let dots = ' ';
        const room = width - regular.widthOfTextAtSize(`${b.text} ${num}`, 10);
        while (regular.widthOfTextAtSize(`${dots}.`, 10) < room - 10) dots += '.';
        draw(`${b.text}${dots} ${num}`, regular, 10, 2);
        break;
      }
    }
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText(footer(i + 1, pages.length), {
      x: PAGE.width / 2 - 30,
      y: 30,
      size: 8,
      font: regular,
    });
  });
  return doc.save();
}

const LOREM =
  'In controlled studies of this fictitious product, the effect was evaluated in synthetic subjects only.';

/** Monographie fictive, ancien format anglais (PART I/II/III, titres en majuscules). */
export const LEGACY_EN_MONOGRAPH: Block[] = [
  { kind: 'title', text: 'PRODUCT MONOGRAPH' },
  { kind: 'p', text: 'Pr VELQUORASTAT' },
  {
    kind: 'p',
    text: 'Velquorastat tablets, 10 mg and 20 mg (synthetic test product, DIN 99999999)',
  },
  { kind: 'p', text: 'Fictitious Pharma Inc., Laval, Quebec. Date of revision: 2026-01-15' },
  { kind: 'break' },
  { kind: 'h1', text: 'TABLE OF CONTENTS' },
  { kind: 'toc', text: 'PART I: HEALTH PROFESSIONAL INFORMATION', page: 3 },
  { kind: 'toc', text: 'SUMMARY PRODUCT INFORMATION', page: 3 },
  { kind: 'toc', text: 'INDICATIONS AND CLINICAL USE', page: 3 },
  { kind: 'toc', text: 'CONTRAINDICATIONS', page: 3 },
  { kind: 'toc', text: 'WARNINGS AND PRECAUTIONS', page: 4 },
  { kind: 'toc', text: 'ADVERSE REACTIONS', page: 5 },
  { kind: 'toc', text: 'DRUG INTERACTIONS', page: 5 },
  { kind: 'toc', text: 'OVERDOSAGE', page: 6 },
  { kind: 'break' },
  { kind: 'h1', text: 'PART I: HEALTH PROFESSIONAL INFORMATION' },
  { kind: 'h1', text: 'SUMMARY PRODUCT INFORMATION' },
  { kind: 'p', text: 'Route of administration: oral. Dosage form: tablet, 10 mg and 20 mg.' },
  { kind: 'h1', text: 'INDICATIONS AND CLINICAL USE' },
  {
    kind: 'p',
    text:
      'VELQUORASTAT is indicated for the treatment of fictional condition X in adults. ' + LOREM,
  },
  { kind: 'h1', text: 'CONTRAINDICATIONS' },
  {
    kind: 'p',
    text: 'Patients who are hypersensitive to velquorastat or to any ingredient in the formulation.',
  },
  { kind: 'break' },
  { kind: 'h1', text: 'WARNINGS AND PRECAUTIONS' },
  { kind: 'h2', text: 'General' },
  {
    kind: 'p',
    text: 'VELQUORASTAT should be used with caution in synthetic populations. ' + LOREM,
  },
  { kind: 'h2', text: 'Hepatotoxicity' },
  {
    kind: 'p',
    text: 'Cases of elevated liver enzymes were reported with VELQUORASTAT in fictitious trials. Monitor liver function before and during treatment.',
  },
  { kind: 'h2', text: 'Renal' },
  { kind: 'p', text: 'No dose adjustment is required in mild renal impairment. ' + LOREM },
  { kind: 'break' },
  { kind: 'h1', text: 'ADVERSE REACTIONS' },
  { kind: 'h2', text: 'Adverse Drug Reaction Overview' },
  { kind: 'p', text: 'The most common adverse reactions were headache and nausea. ' + LOREM },
  { kind: 'h1', text: 'DRUG INTERACTIONS' },
  { kind: 'p', text: 'Velquorastat is not a substrate of the fictitious enzyme ZYP-9. ' + LOREM },
  { kind: 'break' },
  { kind: 'h1', text: 'OVERDOSAGE' },
  {
    kind: 'p',
    text: 'For management of a suspected drug overdose, contact your regional poison control centre.',
  },
  { kind: 'h1', text: 'PART II: SCIENTIFIC INFORMATION' },
  { kind: 'h1', text: 'PHARMACEUTICAL INFORMATION' },
  {
    kind: 'p',
    text: 'Proper name: velquorastat (fictitious). Molecular formula: C0H0 (synthetic).',
  },
];

/** Monographie fictive, format numéroté (1 à 16), en français. */
export const NUMBERED_FR_MONOGRAPH: Block[] = [
  { kind: 'title', text: 'MONOGRAPHIE DE PRODUIT' },
  { kind: 'p', text: 'Pr VELQUORASTAT, comprimés à 10 mg (produit fictif de test)' },
  { kind: 'break' },
  { kind: 'h1', text: 'PARTIE I : RENSEIGNEMENTS POUR LE PROFESSIONNEL DE LA SANTÉ' },
  { kind: 'h1', text: '1 INDICATIONS' },
  {
    kind: 'p',
    text: 'VELQUORASTAT est indiqué pour le traitement de l’affection fictive X chez l’adulte.',
  },
  { kind: 'h2', text: '1.1 Enfants' },
  { kind: 'p', text: 'Aucune donnée n’est disponible chez l’enfant (produit fictif).' },
  { kind: 'h1', text: '2 CONTRE-INDICATIONS' },
  {
    kind: 'p',
    text: 'Hypersensibilité au velquorastat ou à l’un des ingrédients de la préparation.',
  },
  { kind: 'h1', text: '7 MISES EN GARDE ET PRÉCAUTIONS' },
  { kind: 'h2', text: 'Fonctions hépatique, biliaire et pancréatique' },
  {
    kind: 'p',
    text: 'Des hausses des enzymes hépatiques ont été signalées dans des essais fictifs.',
  },
  { kind: 'h2', text: '7.1 Populations particulières' },
  { kind: 'h2', text: '7.1.1 Femmes enceintes' },
  {
    kind: 'p',
    text: 'Aucune étude adéquate n’a été menée chez la femme enceinte (données synthétiques).',
  },
  { kind: 'h1', text: '8 EFFETS INDÉSIRABLES' },
  {
    kind: 'p',
    text: 'Les effets indésirables les plus fréquents étaient la céphalée et la nausée.',
  },
  { kind: 'h1', text: '16 TOXICOLOGIE NON CLINIQUE' },
  { kind: 'p', text: 'Toxicologie générale : données synthétiques seulement.' },
];

/** Monographie fictive aux titres non standard : seule la table des matières les annonce. */
export const TOC_ONLY_MONOGRAPH: Block[] = [
  { kind: 'title', text: 'PRODUCT MONOGRAPH' },
  { kind: 'p', text: 'Pr VELQUORASTAT (synthetic)' },
  { kind: 'break' },
  { kind: 'h1', text: 'TABLE OF CONTENTS' },
  { kind: 'toc', text: 'THERAPEUTIC SCOPE', page: 3 },
  { kind: 'toc', text: 'SAFETY CONSIDERATIONS', page: 3 },
  { kind: 'toc', text: 'UNDESIRABLE EFFECTS', page: 3 },
  { kind: 'break' },
  { kind: 'h1', text: 'THERAPEUTIC SCOPE' },
  { kind: 'p', text: 'Velquorastat treats fictional condition X.' },
  { kind: 'h1', text: 'SAFETY CONSIDERATIONS' },
  { kind: 'p', text: 'Monitor liver function (synthetic statement).' },
  { kind: 'h1', text: 'UNDESIRABLE EFFECTS' },
  { kind: 'p', text: 'Headache was the most common synthetic adverse effect.' },
];

/** Résumé structuré fictif (format M3 : rubriques `LIBELLÉ: texte` jointes par `\n`). */
export const STRUCTURED_ABSTRACT = {
  title: 'Elevated liver enzymes with velquorastat: a synthetic case report',
  abstract: [
    'BACKGROUND: Velquorastat is a fictitious agent used only for software testing.',
    'CASE PRESENTATION: A synthetic subject developed elevated transaminases after 3 weeks.',
    'CONCLUSIONS: Clinicians should monitor liver function with velquorastat.',
  ].join('\n'),
};

/** Résumé non structuré fictif (deux paragraphes). */
export const PLAIN_ABSTRACT = {
  title: 'A synthetic review of velquorastat',
  abstract:
    'This fictitious review summarizes synthetic data on velquorastat.\nNo real patient data were used: all values are invented.',
};
