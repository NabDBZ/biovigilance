/**
 * Interface du connecteur PubMed (NCBI E-utilities) utilisée par l'API et le travailleur :
 * ESearch avec serveur d'historique (`usehistory=y`, `datetype=edat`, `mindate`, `maxdate`) et
 * EFetch XML par lots de 200 en POST. Implémentations : `EutilsPubmedConnector` (HTTP, limiteur de
 * débit, réessais ; **désactivé par défaut** : aucune clé, aucun appel réseau, P-15 / QO-56),
 * `FakePubmedConnector` (doublure de test sur fichiers fixes synthétiques) et
 * `DisabledPubmedConnector`.
 *
 * @packageDocumentation
 */
import type { IsoDate } from '@biovigil/contracts';

/** Résultat d'ESearch (serveur d'historique). */
export interface PubmedSearchResult {
  count: number;
  webEnv: string;
  queryKey: string;
}

/** Connecteur PubMed. */
export interface PubmedConnector {
  /** Faux si le connecteur n'est pas activé (mode dégradé : import manuel). */
  readonly enabled: boolean;
  esearch(term: string, window: { from: IsoDate; to: IsoDate }): Promise<PubmedSearchResult>;
  /** EFetch XML (`retmode=xml`) d'un lot (`retmax` ≤ 200) depuis l'historique. */
  efetch(history: PubmedSearchResult, retstart: number, retmax: number): Promise<string>;
}

/** Erreur du connecteur : code technique sans donnée personnelle (`pubmed.http_429`…). */
export class PubmedError extends Error {
  constructor(
    public readonly code: string,
    public readonly retryable: boolean,
  ) {
    super(code);
    this.name = 'PubmedError';
  }
}

/** Connecteur désactivé (valeur par défaut : aucun appel réseau). */
export class DisabledPubmedConnector implements PubmedConnector {
  readonly enabled = false;
  async esearch(): Promise<PubmedSearchResult> {
    throw new PubmedError('pubmed.disabled', false);
  }
  async efetch(): Promise<string> {
    throw new PubmedError('pubmed.disabled', false);
  }
}
