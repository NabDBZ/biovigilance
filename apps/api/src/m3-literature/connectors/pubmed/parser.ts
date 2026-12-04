/**
 * Analyseur du XML PubMed (EFetch `retmode=xml`, `PubmedArticleSet`) vers {@link ParsedRecord} :
 * caractères accentués et entités, auteurs collectifs (`CollectiveName`), absence de résumé,
 * résumés structurés, publications rétractées, résumés de congrès, dates `MedlineDate` ;
 * abréviation NLM de la revue, volume, numéro et pages (bibliographie de l'annexe 7 du RSA).
 *
 * @packageDocumentation
 */
import { CONFERENCE_TYPES, RETRACTION_TYPES, yearOf, type ParsedRecord } from '../record.js';
import { children, find, findAll, parseXml, text, type XmlElement } from './xml.js';

function pubDate(article: XmlElement | undefined): string | undefined {
  const d = find(article, 'Journal/JournalIssue/PubDate');
  if (!d) return undefined;
  const medline = find(d, 'MedlineDate');
  if (medline) return text(medline);
  const parts = ['Year', 'Month', 'Day'].map((p) => text(find(d, p))).filter(Boolean);
  return parts.length ? parts.join(' ') : undefined;
}

/** Pages : `MedlinePgn`, sinon `StartPage`-`EndPage` (élément `Pagination`). */
function pagination(article: XmlElement | undefined): string | undefined {
  const medline = text(find(article, 'Pagination/MedlinePgn'));
  if (medline) return medline;
  const start = text(find(article, 'Pagination/StartPage'));
  const end = text(find(article, 'Pagination/EndPage'));
  return start ? (end ? `${start}-${end}` : start) : undefined;
}

/** Analyse un lot EFetch. */
export function parsePubmedXml(xml: string): ParsedRecord[] {
  const root = parseXml(xml);
  return findAll(root, 'PubmedArticleSet/PubmedArticle').map((pa) => {
    const citation = find(pa, 'MedlineCitation');
    const article = find(citation, 'Article');
    const ids = findAll(pa, 'PubmedData/ArticleIdList/ArticleId');
    const idOf = (type: string) => {
      const v = text(ids.find((i) => i.attrs.IdType === type));
      return v || undefined;
    };
    const abstract = findAll(article, 'Abstract/AbstractText')
      .map((a) => (a.attrs.Label ? `${a.attrs.Label}: ${text(a)}` : text(a)))
      .join('\n')
      .trim();
    const authors = findAll(article, 'AuthorList/Author').map((a) => {
      const collective = text(find(a, 'CollectiveName'));
      if (collective) return { last: collective };
      const fore = text(find(a, 'ForeName')) || text(find(a, 'Initials'));
      const affiliation = text(find(a, 'AffiliationInfo/Affiliation'));
      return {
        last: text(find(a, 'LastName')),
        ...(fore ? { fore } : {}),
        ...(affiliation ? { affiliation } : {}),
      };
    });
    const publicationTypes = findAll(article, 'PublicationTypeList/PublicationType').map(text);
    const date = pubDate(article);
    const pmid = text(find(citation, 'PMID')) || idOf('pubmed');
    const doi = idOf('doi');
    const journal = text(find(article, 'Journal/Title'));
    const journalAbbrev =
      text(find(article, 'Journal/ISOAbbreviation')) ||
      text(find(citation, 'MedlineJournalInfo/MedlineTA'));
    const volume = text(find(article, 'Journal/JournalIssue/Volume'));
    const issue = text(find(article, 'Journal/JournalIssue/Issue'));
    const pages = pagination(article);
    const language = text(children(article, 'Language')[0]);
    const year = yearOf(date);
    return {
      ...(pmid ? { pmid } : {}),
      ...(doi ? { doi } : {}),
      title: text(find(article, 'ArticleTitle')) || text(find(article, 'VernacularTitle')),
      ...(abstract ? { abstract } : {}),
      authors,
      ...(journal ? { journal } : {}),
      ...(journalAbbrev ? { journalAbbrev } : {}),
      ...(year ? { pubYear: year } : {}),
      ...(date ? { pubDate: date } : {}),
      ...(volume ? { volume } : {}),
      ...(issue ? { issue } : {}),
      ...(pages ? { pages } : {}),
      ...(language ? { language } : {}),
      publicationTypes,
      retracted: publicationTypes.some((t) => RETRACTION_TYPES.includes(t)),
      isConferenceAbstract: publicationTypes.some((t) => CONFERENCE_TYPES.includes(t)),
      raw: { format: 'pubmed_xml', pmid: pmid || null, title: text(find(article, 'ArticleTitle')) },
    };
  });
}
