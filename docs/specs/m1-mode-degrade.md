# M1 — Procédure du mode dégradé (REQ-M1-022)

Lot M1-37. Exercée une fois par trimestre (M7, spec M1 §12 point 10). Code : `apps/api/src/m1-icsr/fallback/**`.

## Quand

BioVigil ou le canal électronique vers Canada Vigilance est indisponible : les signalements arrivent
par télécopie, poste ou courriel, et le formulaire **CIOMS I** est la forme préférée en mode papier
(LD-EI §2). Le délai réglementaire de 15 jours **continue de courir** : il part de la date réelle de
connaissance, jamais de la date de saisie.

## Procédure

1. **Déclarer** l'épisode (responsable PV, `POST /fallback/episodes`) : motif, début réel, indicateur
   « exercice » pour l'exercice trimestriel. Un seul épisode ouvert à la fois.
2. **Pendant l'indisponibilité** : consigner chaque signalement sur papier (date et heure réelles de
   réception, canal) ; remplir le CIOMS I à partir du modèle FR ou EN et l'envoyer par télécopie,
   poste ou courriel sécurisé ; conserver la confirmation d'envoi.
3. **À la reprise**, saisir **a posteriori** (`POST /fallback/episodes/{id}/paper-intakes`) : la date
   réelle de réception est conservée (le jour 0 et les échéances en découlent) ; la date de saisie et
   le délai de saisie sont audités. Une date antérieure au début de l'épisode ou postérieure à sa fin
   est refusée.
4. **Consigner l'envoi de chaque CIOMS I** (`POST .../cioms-sent`) : date réelle, canal, référence de
   la confirmation. Une tâche de rapprochement est assignée au responsable PV : (re)soumettre le cas
   par M6 dès la reprise et verser la confirmation de Santé Canada au dossier.
5. **Clôturer** l'épisode (`POST .../close`) : le rapport indique les saisies, les envois CIOMS, les
   réceptions encore à valider et le délai de saisie maximal.

## Contrôles

- Chaque étape est auditée (qui, quand, date réelle, date de saisie).
- Aucune PII dans les journaux ni les événements ; le texte libre du signalement est chiffré.
- L'écran `/pv/fallback` présente la procédure, l'épisode, les saisies et le rapport.
- Exercice simulé : épisode « exercice », deux saisies, un envoi CIOMS, clôture et rapport sans
  réception en retard de validation (test d'acceptation `mode-degrade`).

## Limites

Le CIOMS I est produit par M1-30 (PII masquée par prudence) : la version destinée au papier avec
renseignements d'identification exige le démasquage motivé (`m1.pii.unmask`) et reste une saisie
manuelle (question ouverte). L'envoi par télécopie ou courriel n'est pas fait par BioVigil (M6 hors
service) : il est seulement consigné.
