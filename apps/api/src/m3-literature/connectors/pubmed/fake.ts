/**
 * Doublure du connecteur PubMed (tests, démonstration) : notices **synthétiques** filtrées par
 * date d'entrée (`edat`) dans la fenêtre, XML PubMed généré par {@link toPubmedXml}. Aucun appel
 * réseau. Les appels sont journalisés ; des pannes peuvent être programmées.
 *
 * @packageDocumentation
 */
import type { IsoDate } from '@biovigil/contracts';
import { PubmedError, type PubmedConnector, type PubmedSearchResult } from './connector.js';

/** Notice synthétique. */
export interface FakePubmedRecord {
  pmid: string;
  title: string;
  abstract?: string;
  authors: { last: string; fore?: string; affiliation?: string; collective?: string }[];
  journal?: string;
  /** Abréviation NLM (`ISOAbbreviation`), volume, numéro et pages (`MedlinePgn`). */
  journalAbbrev?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  pubYear?: number;
  pubDate?: string;
  doi?: string;
  language?: string;
  publicationTypes?: string[];
  /** Date d'entrée dans PubMed (`edat`). */
  edat: IsoDate;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** XML PubMed (`PubmedArticleSet`) d'une liste de notices synthétiques. */
export function toPubmedXml(records: readonly FakePubmedRecord[]): string {
  const items = records.map((r) => {
    const [y, m, d] = r.edat.split('-');
    const authors = r.authors
      .map((a) =>
        a.collective
          ? `<Author><CollectiveName>${esc(a.collective)}</CollectiveName></Author>`
          : `<Author><LastName>${esc(a.last)}</LastName>${a.fore ? `<ForeName>${esc(a.fore)}</ForeName>` : ''}${
              a.affiliation
                ? `<AffiliationInfo><Affiliation>${esc(a.affiliation)}</Affiliation></AffiliationInfo>`
                : ''
            }</Author>`,
      )
      .join('');
    const types = (r.publicationTypes ?? ['Journal Article'])
      .map((t) => `<PublicationType>${esc(t)}</PublicationType>`)
      .join('');
    return `<PubmedArticle><MedlineCitation><PMID Version="1">${r.pmid}</PMID><Article><Journal><Title>${esc(
      r.journal ?? 'Synthetic Journal',
    )}</Title>${r.journalAbbrev ? `<ISOAbbreviation>${esc(r.journalAbbrev)}</ISOAbbreviation>` : ''}<JournalIssue>${r.volume ? `<Volume>${esc(r.volume)}</Volume>` : ''}${r.issue ? `<Issue>${esc(r.issue)}</Issue>` : ''}<PubDate>${r.pubDate ? `<MedlineDate>${esc(r.pubDate)}</MedlineDate>` : `<Year>${r.pubYear ?? y}</Year>`}</PubDate></JournalIssue></Journal><ArticleTitle>${esc(
      r.title,
    )}</ArticleTitle>${r.pages ? `<Pagination><MedlinePgn>${esc(r.pages)}</MedlinePgn></Pagination>` : ''}${r.abstract ? `<Abstract><AbstractText>${esc(r.abstract)}</AbstractText></Abstract>` : ''}<AuthorList>${authors}</AuthorList><Language>${
      r.language ?? 'eng'
    }</Language><PublicationTypeList>${types}</PublicationTypeList></Article></MedlineCitation><PubmedData><History><PubMedPubDate PubStatus="entrez"><Year>${y}</Year><Month>${m}</Month><Day>${d}</Day></PubMedPubDate></History><ArticleIdList><ArticleId IdType="pubmed">${r.pmid}</ArticleId>${
      r.doi ? `<ArticleId IdType="doi">${esc(r.doi)}</ArticleId>` : ''
    }</ArticleIdList></PubmedData></PubmedArticle>`;
  });
  return `<?xml version="1.0" ?>\n<PubmedArticleSet>${items.join('\n')}</PubmedArticleSet>\n`;
}

/** Appel journalisé. */
export interface FakePubmedCall {
  op: 'esearch' | 'efetch';
  term?: string;
  window?: { from: IsoDate; to: IsoDate };
  retstart?: number;
  retmax?: number;
}

/** Connecteur PubMed simulé. */
export class FakePubmedConnector implements PubmedConnector {
  enabled = true;
  records: FakePubmedRecord[] = [];
  readonly calls: FakePubmedCall[] = [];
  /** Nombre de résultats imposé (ex. 15 000 pour la bissection) ; `undefined` : réel. */
  countFor?: (window: { from: IsoDate; to: IsoDate }) => number | undefined;
  /** Pannes programmées (codes), consommées dans l'ordre. */
  failures: PubmedError[] = [];
  private readonly histories = new Map<string, FakePubmedRecord[]>();
  private seq = 0;

  private matching(window: { from: IsoDate; to: IsoDate }) {
    return this.records.filter((r) => r.edat >= window.from && r.edat <= window.to);
  }

  async esearch(term: string, window: { from: IsoDate; to: IsoDate }): Promise<PubmedSearchResult> {
    this.calls.push({ op: 'esearch', term, window });
    const f = this.failures.shift();
    if (f) throw f;
    const found = this.matching(window);
    this.seq += 1;
    const webEnv = `SYNTH_WEBENV_${this.seq}`;
    this.histories.set(webEnv, found);
    return { count: this.countFor?.(window) ?? found.length, webEnv, queryKey: '1' };
  }

  async efetch(history: PubmedSearchResult, retstart: number, retmax: number): Promise<string> {
    this.calls.push({ op: 'efetch', retstart, retmax });
    const f = this.failures.shift();
    if (f) throw f;
    const all = this.histories.get(history.webEnv);
    if (!all) throw new PubmedError('pubmed.history_expired', true);
    return toPubmedXml(all.slice(retstart, retstart + retmax));
  }
}
