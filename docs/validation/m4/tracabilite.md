# Matrice de traçabilité de M4 (générée)

Générée depuis les étiquettes `@REQ-M4-NNN` des tests (lot M4-22). Données synthétiques seulement.

| REQ | Exigence | Tests |
|---|---|---|
| REQ-M4-001 | Quand Biomed décide de rappeler une drogue, elle transmet **par écrit au ministre** : iden | `apps/api/tests/acceptance/m4/d3-m6.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/gabarits.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rappels-destinataires.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rappels.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/tableau-de-bord.acceptance.test.ts` |
| REQ-M4-002 | Fournir une copie de chaque communiqué prévu **avant le lancement** du rappel. Après le la | `apps/api/src/m4-recalls/m4-recalls.http.test.ts`<br>`apps/api/tests/acceptance/m4/d3-m6.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rappels-destinataires.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rappels.acceptance.test.ts`<br>`packages/db/test/m4/m4-verrous.test.ts` |
| REQ-M4-003 | Présenter le **plan d'action** (stratégie) du rappel et les mesures prévues pour éviter qu | `apps/api/tests/acceptance/m4/d3-m6.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rappels-destinataires.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rappels.acceptance.test.ts` |
| REQ-M4-004 | Transmettre les **résultats** du rappel et les mesures prises ou à prendre pour éviter qu' | `apps/api/tests/acceptance/m4/rappels-fin.acceptance.test.ts` |
| REQ-M4-005 | La partie responsable évalue le risque et attribue la classe : **type I** (conséquences gr | `apps/api/tests/acceptance/m4/ers.acceptance.test.ts` |
| REQ-M4-006 | Déclarer au moyen du formulaire **FRM-0356** (premier avis ou renseignements complémentair | `apps/api/tests/acceptance/m4/d3-m6.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/gabarits.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rappels-destinataires.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rappels.acceptance.test.ts` |
| REQ-M4-007 | Aviser les **clients directs**, en français et en anglais, avec : description du produit,  | `apps/api/tests/acceptance/m4/rappels-destinataires.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rappels.acceptance.test.ts`<br>`packages/contracts/test/m4/deadline-selection.test.ts` |
| REQ-M4-008 | La stratégie précise : échéancier, mise à jour de SC, besoin de communication publique (su | `apps/api/tests/acceptance/m4/ers.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rappels.acceptance.test.ts` |
| REQ-M4-009 | La partie responsable réalise et **documente** les vérifications d'efficacité (dates, répo | `apps/api/tests/acceptance/m4/rappels-fin.acceptance.test.ts`<br>`apps/worker/test/m4-jobs.test.ts`<br>`packages/contracts/test/m4/deadline-selection.test.ts` |
| REQ-M4-010 | Le **rapport final** indique les quantités récupérées, détruites ou introuvables, la date  | `apps/api/tests/acceptance/m4/rappels-fin.acceptance.test.ts` |
| REQ-M4-011 | Évaluer la **nécessité médicale** de la drogue rappelée (11 rubriques de l'annexe A) et in | `apps/api/tests/acceptance/m4/ers.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/gabarits.acceptance.test.ts` |
| REQ-M4-012 | Les produits rappelés et retournés sont **identifiés et entreposés séparément** dans un en | `apps/api/tests/acceptance/m4/retours.acceptance.test.ts` |
| REQ-M4-013 | Tenir un **système permettant le rappel rapide et complet** de tout lot. Procédure écrite  | `apps/api/tests/acceptance/m4/rappels.acceptance.test.ts` |
| REQ-M4-014 | Tenir des **dossiers de vente** qui permettent de retirer le lot du marché (y compris les  | `apps/api/tests/acceptance/m4/imports.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rappels-destinataires.acceptance.test.ts`<br>`packages/contracts/test/m4/import-parser.test.ts`<br>`packages/db/test/m4/m4-01-imports.test.ts` |
| REQ-M4-015 | **Rappel ordonné** par le ministre (LAD, art. 21.3) : fournir les renseignements et respec | `apps/api/tests/acceptance/m4/complements.acceptance.test.ts` |
| REQ-M4-016 | Sur réception d'une plainte ou d'un renseignement sur la qualité d'une drogue, ouvrir un * | `apps/api/tests/acceptance/m4/plaintes.acceptance.test.ts` |
| REQ-M4-017 | Examiner les plaintes selon des **procédures écrites** : consigner tous les détails initia | `apps/api/tests/acceptance/m4/plaintes.acceptance.test.ts` |
| REQ-M4-018 | Une drogue **retournée** ne peut être remise en vente sans l'approbation du responsable du | `apps/api/tests/acceptance/m4/retours.acceptance.test.ts` |
| REQ-M4-019 | Une plainte qui révèle une **réaction indésirable** est transmise à M1 sans délai. Le déla | `apps/api/tests/acceptance/m4/plaintes.acceptance.test.ts` |
| REQ-M4-020 | En cas de pénurie ou de probabilité de pénurie, le fabricant titulaire du DIN **affiche su | `apps/api/tests/acceptance/m4/penuries.acceptance.test.ts` |
| REQ-M4-021 | Pénurie prévue dans **plus de 6 mois** : afficher **au moins 6 mois avant** son début prév | `apps/api/src/m4-recalls/shortages/forecast/forecast.test.ts`<br>`apps/api/tests/acceptance/m4/penuries.acceptance.test.ts`<br>`apps/worker/test/m4-jobs.test.ts`<br>`packages/contracts/test/m4/deadline-selection.test.ts` |
| REQ-M4-022 | Pénurie prévue dans **6 mois ou moins** : afficher dans les **5 jours** suivant la prévisi | `apps/api/src/m4-recalls/shortages/forecast/forecast.test.ts`<br>`apps/api/tests/acceptance/m4/penuries.acceptance.test.ts`<br>`packages/contracts/test/m4/deadline-selection.test.ts` |
| REQ-M4-023 | Pénurie **non prévue** : afficher dans les **5 jours** suivant le constat. | `packages/contracts/test/m4/deadline-selection.test.ts` |
| REQ-M4-024 | Afficher tout **changement** des renseignements dans les **2 jours** suivant le changement | `apps/api/tests/acceptance/m4/penuries.acceptance.test.ts` |
| REQ-M4-025 | Signaler la **fin** de la pénurie dans les **2 jours** suivant la date à laquelle Biomed p | `apps/api/tests/acceptance/m4/penuries.acceptance.test.ts` |
| REQ-M4-026 | Une pénurie qui résulte d'une **décision de cesser la vente** suit le régime de la cessati | **Non couvert** — Requalification d’une pénurie en cessation (`converted_to_discontinuation`) non implémentée. |
| REQ-M4-027 | **Cessation de vente** : afficher, en français et en anglais, les renseignements a) à i) d | `apps/api/tests/acceptance/m4/penuries.acceptance.test.ts`<br>`packages/contracts/test/m4/deadline-selection.test.ts` |
| REQ-M4-028 | Après la cessation, transmettre **au ministre** : DIN, date de cessation, date limite d'ut | `apps/api/tests/acceptance/m4/penuries.acceptance.test.ts` |
| REQ-M4-029 | **Absence de vente pendant 12 mois** : aviser le ministre par écrit. | `apps/api/tests/acceptance/m4/penuries.acceptance.test.ts` |
| REQ-M4-030 | Le ministre peut demander des renseignements sur une pénurie (existence, cause, effets sur | `apps/api/tests/acceptance/m4/complements.acceptance.test.ts` |
| REQ-M4-031 | Le site désigné est **healthproductshortages.ca** (« Pénuries de produits de santé Canada  | `apps/api/tests/acceptance/m4/penuries.acceptance.test.ts` |
| REQ-M4-032 | Les délais de 5 et 2 jours sont des **jours civils** ; une pénurie commence le jour où le  | `apps/api/tests/acceptance/m4/penuries.acceptance.test.ts` |
| REQ-M4-033 | Sur demande du ministre, le fabricant fournit des renseignements sur ses **stocks et ses c | `apps/api/tests/acceptance/m4/penuries.acceptance.test.ts` |
| REQ-M4-034 | En cas de risque sérieux de rupture, le ministre peut suspendre les ententes d'approvision | **Non couvert** — Avis de la RAMQ (suspension des ententes, substitution) : consignation non implémentée. |
| REQ-M4-035 | L'engagement du fabricant (annexe I du règlement A-29.01, r. 2) **ne contient aucune claus | **Non couvert** — Avis à la RAMQ, aux grossistes et au CAG : gabarit livré, envoi non implémenté (QO-45, Q15, Q16). |
| REQ-M4-040 | **Vol** de substance désignée : rapport à un **corps policier**. | `apps/api/src/m4-recalls/m4-recalls.http.test.ts`<br>`apps/api/tests/acceptance/m4/rsd-incidents.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/tableau-de-bord.acceptance.test.ts`<br>`packages/contracts/test/m4/deadline-selection.test.ts`<br>`packages/db/test/m4/m4-verrous.test.ts` |
| REQ-M4-041 | **Vol** : rapport écrit de confirmation au **ministre**. | `apps/api/tests/acceptance/m4/rsd-incidents.acceptance.test.ts` |
| REQ-M4-042 | **Perte inexpliquée** : rapport écrit au ministre. | `apps/api/tests/acceptance/m4/rsd-incidents.acceptance.test.ts` |
| REQ-M4-043 | Le **mandataire** (ex. 3PL, transporteur) avise **immédiatement** Biomed d'une perte ou d' | `apps/api/tests/acceptance/m4/rsd-incidents.acceptance.test.ts` |
| REQ-M4-044 | Perte ou vol d'une **licence ou d'un permis** : rapport écrit au ministre (licences : cds- | `apps/api/tests/acceptance/m4/rsd-incidents.acceptance.test.ts` |
| REQ-M4-045 | **Transaction douteuse** (soupçon raisonnable de détournement) : rapport détaillé au minis | `apps/api/tests/acceptance/m4/rsd-incidents.acceptance.test.ts`<br>`packages/contracts/test/m4/deadline-selection.test.ts` |
| REQ-M4-046 | **Perte explicable** : consigner la date de connaissance, la substance ou le produit, la q | `apps/api/tests/acceptance/m4/rsd-incidents.acceptance.test.ts` |
| REQ-M4-047 | Tout **écart d'inventaire** fait l'objet d'une enquête interne (comparer l'inventaire théo | `apps/api/tests/acceptance/m4/rsd-incidents.acceptance.test.ts` |
| REQ-M4-048 | Canal de déclaration des pertes et vols : **Portail des services électroniques des substan | `apps/api/tests/acceptance/m4/gabarits.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rsd-incidents.acceptance.test.ts` |
| REQ-M4-049 | **Perte en transit** : déclarée par le **distributeur expéditeur** si la livraison n'est p | `apps/api/tests/acceptance/m4/complements.acceptance.test.ts` |
| REQ-M4-050 | **Rapport mensuel** au ministre sur les substances des annexes 1 à 4 et leurs mélanges ou  | `apps/api/tests/acceptance/m4/rsd-mensuel.acceptance.test.ts`<br>`apps/worker/test/m4-jobs.test.ts`<br>`packages/db/test/m4/m4-verrous.test.ts` |
| REQ-M4-051 | Utiliser le **modèle de la Section de surveillance nationale** (envoyé en janvier ou dans  | `apps/api/tests/acceptance/m4/rsd-mensuel.acceptance.test.ts` |
| REQ-M4-052 | **Inventaire physique à la fin de chaque mois** (dernier jour, ou avant les transactions d | `apps/api/tests/acceptance/m4/rsd-mensuel.acceptance.test.ts`<br>`apps/worker/test/m4-jobs.test.ts` |
| REQ-M4-053 | **Rapport final** quand la licence expire sans renouvellement ou est révoquée, avec l'inve | **Non couvert** — Rapport final 85(2) déclenché par `homologation.authorization.status_changed` non branché. |
| REQ-M4-054 | **Registres** : commande et réception (75), vente (76), entreposage (78), commandes écrite | `apps/api/tests/acceptance/m4/imports.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/rsd-destructions.acceptance.test.ts`<br>`packages/db/test/m4/m4-01-imports.test.ts` |
| REQ-M4-055 | **Destruction** : autorisation préalable du ministre ; demande (adresse, n° de licence, da | `apps/api/tests/acceptance/m4/rsd-destructions.acceptance.test.ts`<br>`packages/db/test/m4/m4-verrous.test.ts` |
| REQ-M4-056 | Destruction **à l'installation** : méthode conforme aux lois environnementales ; **2 témoi | `apps/api/tests/acceptance/m4/rsd-destructions.acceptance.test.ts`<br>`packages/db/test/m4/m4-verrous.test.ts` |
| REQ-M4-057 | Destruction **hors de l'installation** : entreprise spécialisée (ou vente à un distributeu | `apps/api/tests/acceptance/m4/rsd-destructions.acceptance.test.ts` |
| REQ-M4-058 | Consigner chaque destruction (personnes présentes, adresse, date, méthode, substances et q | `apps/api/tests/acceptance/m4/rsd-destructions.acceptance.test.ts` |
| REQ-M4-059 | **Retour d'un pharmacien** : il peut vendre ou fournir la substance au **distributeur auto | `apps/api/tests/acceptance/m4/retours.acceptance.test.ts` |
| REQ-M4-060 | Les **retours à un fournisseur** (concédant, autre distributeur) sont consignés comme des  | `apps/api/tests/acceptance/m4/retours.acceptance.test.ts` |
| REQ-M4-061 | **Ventes** seulement aux personnes permises (autre distributeur autorisé, pharmacien, prat | `apps/api/tests/acceptance/m4/imports.acceptance.test.ts` |
| REQ-M4-062 | Aucune opération à l'installation sans la **présence du RQ ou d'un RQS** (réception d'un r | `apps/api/tests/acceptance/m4/retours.acceptance.test.ts` |
| REQ-M4-063 | **Transport** d'un retour ou d'un envoi à destruction : contenant discret, scellé et invio | `apps/api/tests/acceptance/m4/retours.acceptance.test.ts` |
| REQ-M4-070 | Les renseignements personnels (déclarant d'une plainte, patient, coordonnées individuelles | `apps/api/tests/acceptance/m4/gabarits.acceptance.test.ts`<br>`apps/api/tests/acceptance/m4/plaintes.acceptance.test.ts` |
| REQ-M4-071 | Conservation : au moins le plus long de « 1 an après la DLU » (BPF : distribution, plainte | `packages/db/test/m4/m4-verrous.test.ts` |

Couverture : 57 / 61 exigences.
