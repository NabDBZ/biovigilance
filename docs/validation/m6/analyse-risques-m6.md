# Évaluation des risques de M6

> Gabarit : `docs/validation/templates/TPL-M7-RISK.fr.json` (signatures : rédigé, approuvé).
> Statut : **projet du lot M6-29**. Cotes qualitatives (G = gravité, P = probabilité, D = détectabilité ;
> F = faible, M = moyenne, É = élevée) proposées pour revue par QA (approche fondée sur le risque).

## Fonctions et cotes

| # | Fonction | Risque | G | P | D | Niveau |
|---|---|---|---|---|---|---|
| R1 | Transmission réelle involontaire | Envoi à une autorité sans décision humaine | É | F | F | Moyen |
| R2 | Renvoi après MDN | Doublon d'une transaction au CESG (REQ-M6-011) | É | F | M | Moyen |
| R3 | Échéance amont manquée (17 h HE, jour réputé) | Dépôt réputé reçu le jour ouvrable suivant (REQ-M6-009) | É | M | M | Élevé |
| R4 | Paquet modifié après signature | Perte d'intégrité (REQ-M6-037) | É | F | F | Moyen |
| R5 | PII dans un message, un courriel ou un journal | Atteinte à la vie privée (Loi 25) | É | F | M | Moyen |
| R6 | Accusé non rapproché ou absent | Soumission non confirmée (REQ-M6-008) | É | M | F | Moyen |
| R7 | Preuve d'envoi manuel manquante | Dépôt non démontrable (REQ-M6-029, 036) | M | M | F | Moyen |
| R8 | Certificat AS2 expiré | Canal direct inutilisable (REQ-M6-005) | M | M | F | Moyen |
| R9 | Version REP changée sans alerte | Rejet de validation (REQ-M6-015) | M | M | M | Moyen |
| R10 | Règle de validation de Santé Canada non confirmée (eCTD, mappage PDF) | Faux positif ou négatif de validation | M | M | M | Moyen |
| R11 | Signature électronique non conforme | Preuve de signature contestée (REQ-M6-021) | É | F | F | Moyen |
| R12 | Canal en panne à l'approche de l'échéance | Retard évitable (REQ-M6-011, 024) | É | M | F | Moyen |

## Contrôles

| Risque | Contrôles en place | Preuve |
|---|---|---|
| R1 | Mode `package` par défaut ; barrière du §11.1 (démarches, certificat, OQ/PQ M7, double approbation, drapeau) ; adresses et URL vides ; transports désactivés ; doublures seulement | `m6-04`, `m6-17`, `m6-19`, `m6-28` |
| R2 | Machine à états : aucune reprise après `mdn_received` ; repli refusé après le MDN ; alertes sans renvoi | `m6-12`, `m6-14`, `m6-20` |
| R3 | `deemedReceiptDate` (17 h HE, `CA_FED` + `ON`) ; `M6_CUTOFF_RISK` planifiée et réévaluée aux rappels ; tableau de suivi avec compte à rebours | `m6-22`, `m6-23-board`, Playwright |
| R4 | Paquet `signed` verrouillé (WORM, trigger SQL), SHA-256 relu avant mise en file | `m6-11`, `m6-prisma-store` |
| R5 | Corps de courriel et page de garde sans PII ; contacts masqués selon le rôle ; événements sans PII | `m6-17`, `m6-19`, Playwright profil |
| R6 | Rapprochement quotidien, tâches d'anomalie, revue signée par `qa` | `m6-21` |
| R7 | Échéance `M6_PORTAL_PROOF`, numéro de confirmation et rapport obligatoires, anomalie `missing_delivery_proof` | `m6-18`, `m6-19`, `m6-21` |
| R8 | `M6_CERT_EXPIRY` (J-90 à J-7), mode direct bloqué à J-7, tableau de bord | `m6-05`, `m6-26` |
| R9 | Veille hebdomadaire, observations en ajout seulement, tâche de revue ; version jamais acceptée automatiquement | `m6-27` |
| R10 | Drapeaux `m6.ectd.rules_confirmed`, `m6.pdf.hc_mapping_confirmed` : avertissements tant que non confirmés | `m6-10`, `m6-09` |
| R11 | `esign` : défi, jeton OIDC frais, instantané calculé par le serveur ; une seule signature `submitted` | `m6-11`, Playwright paquet |
| R12 | Panne déclarée, tâche de repli immédiate si l'échéance amont < 24 h, repli lié à la transmission d'origine | `m6-20` |
