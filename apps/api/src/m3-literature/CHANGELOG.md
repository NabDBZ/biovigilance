# Journal des modifications — M3 (veille bibliographique, `apps/api/src/m3-literature`)

## Non publié — [M3-03] Stratégies versionnées

- Plateforme (`common/platform.ts`), dépôt générique par table (`store/`, en mémoire et PostgreSQL), manifeste applicatif, module Nest `M3LiteratureModule`, fabrique `apps/api/src/modules/m3.ts` (manifeste seul tant que la coquille ne publie pas les services M0 requis).
- `StrategyService` : brouillon (copie d'une version), édition par l'auteur seulement, termes et requêtes (empreinte SHA-256), aperçu du nombre PubMed, différences, soumission (catégories `inn`, `indexed_term`, `brand_name`, `drug_class` ; une requête par source active non manuelle ; fréquence ≤ 14 j ou justification), refus, approbation par le `pv_head` (e-sign `approved`, signataire ≠ auteur, `TPL-M3-STRATEGY`, `literature.strategy.approved`, `M3_LIT_STRATEGY_REVIEW`), activation à `effectiveFrom` et retrait de la version précédente la veille, revue « sans changement » signée.
- Migration `m3_03_strategy_soft_delete` : suppression logique des termes et requêtes d'un brouillon ; termes et requêtes figés hors brouillon (déclencheur).
- Écart : route locale `POST /strategies/:id/sign-challenge` (convention `EsignProof`), absente du catalogue `M3_ROUTES`.
