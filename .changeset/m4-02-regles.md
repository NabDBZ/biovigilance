---
'@biovigil/contracts': minor
---

[M4-02] Règles d'échéance de M4 : fonctions pures `selectShortageRule` (6 mois ; bascule tardive vers 5 jours), `selectDiscontinuationRule` (12 mois), `m4AddMonths` (« au jour précédent si le jour n'existe pas »), `recallClassRules` (avis aux clients et rapports préliminaires par classe) et `rsdIncidentRules` (prudence `undetermined` : police 24 h et ministre 72 h). Couverture de `deadlines/m4.ts` : 100 %.

[M4-02] Indicateurs de M4 (`M4_FEATURE_FLAGS`, `m4FeatureFlag`, déclarés à `m4Manifest.featureFlags`) avec leurs valeurs prudentes : QO-33, QO-34, QO-35, QO-36, QO-45, QO-64, QO-32, QO-41, P-14 et « aucun envoi réel ». Ajout seulement.
