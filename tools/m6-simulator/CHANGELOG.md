# Journal des modifications — @biovigil/m6-simulator (M6-13a)

## Non publié

### [M6-13a] Simulateur FDA ESG / HC / CVP

- Serveur HTTP sur la boucle locale (`startM6Simulator`, CLI `biovigil-m6-simulator`) :
  - `POST /fda/as2` : déchiffre et vérifie l'envoi AS2 (S/MIME, `@biovigil/gateway`), MDN signé
    avec MIC (synchrone ou asynchrone), puis accusé de la FDA (Message ID + Core ID) et _ACK
    Receipt_ de Santé Canada horodaté (REQ-M6-008) envoyés au récepteur de BioVigil en AS2
    signé et chiffré ;
  - `POST /cvp/as2` : MDN synchrone puis ACK E2B `AA`/`AE`/`AR` (R3 ou R2) produit par
    `@biovigil/e2b` et rapproché du lot N.1.2 ;
  - scénarios : `no_mdn`, `mdn_error`, `no_fda_ack`, `no_hc_ack`, `hc_reject`,
    `out_of_sequence` (A07), `http_503`, ACK E2B absent ; `POST /_sim/scenario`,
    `GET /_sim/health`.
- Aucune URL réelle : récepteur et MDN asynchrones contrôlés par `assertSandboxEndpoint`.
- Formats des accusés FDA et HC **simulés** (`BIOVIGIL-SIMULATOR/1`) : formats réels à confirmer
  (QO-25, P-01).
- `Dockerfile` + `docker-compose.yml` pour la CI (non exécutés ici : pas de Docker).
