# Évaluation des risques de BioVigil v1 — BROUILLON (gabarit `TPL-M7-RISK`)

> Cotes **proposées** (G gravité, P probabilité, D détectabilité ; F faible, M moyenne, É élevée) pour revue
> par l'AQ. Aucune cote n'est approuvée. Détail par module : `docs/validation/m6/analyse-risques-m6.md`,
> `docs/validation/m0-oq-evidence/`.

## Fonctions et cotes

| # | Fonction | Risque | G | P | D | Niveau |
|---|---|---|---|---|---|---|
| V1 | Échéances réglementaires (M0-06, M1, M4) | Échéance mal calculée ou manquée (15 j, 24 h/72 h) | É | F | F | Moyen |
| V2 | Signatures électroniques | Signature sans réauthentification fraîche ou sans lien à la version | É | F | F | Moyen |
| V3 | Piste d'audit chaînée | Rupture de chaîne, écriture sans audit | É | F | F | Moyen |
| V4 | Protection des PII (Loi 25) | Fuite, démasquage massif, PII hors Québec | É | M | M | Élevé |
| V5 | Soumissions (M6) | Transmission réelle involontaire, double envoi | É | F | F | Moyen |
| V6 | Génération E2B (M1) | XML invalide, XSD non officielles (B-01) | É | M | M | Élevé |
| V7 | Rappels et RSD (M4) | Délai police 24 h / ministre 72 h manqué | É | F | M | Moyen |
| V8 | Documents et PDF/A | Rendu non conforme, perte d'immutabilité | M | F | M | Faible |
| V9 | Homologations et veille (M5) | Jalon ou VAN erronés (données financières absentes) | M | M | M | Moyen |
| V10 | Environnement d'hébergement | Région hors Québec, sauvegarde non restaurable | É | M | F | Élevé |
| V11 | Statistiques (M8, spec v0.2) | Indicateur non validé interprété comme officiel | M | M | M | Moyen |

## Contrôles

| Risque | Contrôles en place | Preuve |
|---|---|---|
| V1 | Moteur unique `@biovigil/deadlines`, registre 04 §2, valeurs prudentes | tests `packages/deadlines`, acceptation M1/M4 |
| V2 | `@biovigil/esign` (défi, jeton frais, instantané serveur) | acceptation M0, démo D1 |
| V3 | `@biovigil/audit` chaîné, vérification quotidienne 02:00 HE | acceptation M0 audit |
| V4 | Chiffrement en enveloppe, masquage, `TransferGuard`, signaux Loi 25, route `privacy-notice` | acceptation M0 confidentialité, `privacy-security.test.ts` |
| V5 | Mode `package` par défaut, barrière du §11.1 de M6 | acceptation M6 |
| V6 | Validation XSD + règles ; **à refaire avec les XSD officielles** | `packages/e2b`, D2 |
| V7 | Échéances propres au module, démos D3/D4 | acceptation M4 |
| V8 | PDF/A-2b, WORM, contrôle minimal (veraPDF absent) | D1 |
| V9 | Moteur VAN marqué « non validé » | acceptation M5 |
| V10 | IQ-06 à IQ-10 (à exécuter en Azure Canada Est) | `tools/iq` : **non exécutable en local** |
| V11 | Statut « à confirmer » des REQ M8 | spec M8 |

**Risques résiduels à faire accepter par l'AQ** : V6 et V10 (non couverts tant que les XSD officielles et
l'environnement de validation manquent), V4 (EFVP non approuvée).
