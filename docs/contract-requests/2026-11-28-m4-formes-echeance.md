# Demande de contrat — M4 — Formes d'échéance non représentables

- **Demandeur** : M4 (lot M4-00), 2026-11-28.
- **Besoin** : déclarer toutes les règles actives de M4 (04 §2) avec la forme de calcul de M0 §6.1, sans inventer de valeur.

## 1. `M4_RSD_MONTH_END_COUNT` (QO-86) — bloquant pour la règle

- Registre : jour 0 = dernier jour du mois, 00 h 00 ; échéance « avant la première transaction du mois suivant (défaut : 1er jour, 08 h 00) » ; forme `anchor (fin de mois)`.
- Problème : `anchor` n'a pas d'heure locale. `{ anchor: 'day_of_next_month', day: 1 }` donnerait le 1er à 23 h 59 59 HE, plus tardif que le défaut de 08 h 00 (non prudent).
- **Proposé** : ajouter un champ facultatif `atLocalTime: 'HH:MM'` (America/Toronto) à la forme `anchor`, ou une ancre `first_day_of_next_month` avec heure ; éventuellement une clôture anticipée par l'événement « première transaction » (mouvement importé), par `markMet`.
- **En attendant** : la règle n'est pas déclarée au manifeste ; elle figure dans `M4_PENDING_RULES` (`deadlines/m4.ts`). M4-15 peut planifier une tâche au 1er, 08 h 00.

## 2. `M4_RECALL_FOLLOWUP_NONRESPONDER` — relances successives

- Registre : paramètre SOP, défaut 2 j, 5 j, 10 j (relances successives).
- Déclaré : `calendar_days` 2 (1re relance). Les relances de 5 et 10 jours exigent un délai paramétrable à la planification (ex. `ScheduleInput.days?`) ou trois codes distincts au registre.

## 3. Points mineurs (pas de changement de forme demandé)

- `M4_NO_SALE_12M_MINISTER_30D` : l'alerte préventive à « dernière vente + 10 mois » précède le jour 0 ; elle n'est pas un rappel du moteur (décalage relatif à l'échéance) ; M4-13 la planifie comme tâche.
- Règles en heures : la « notification immédiate à la création » n'est pas un rappel (`atFraction` > 0) ; le module la déclenche à la planification.
- Indicateur de jours ouvrables : M4 §6 nomme `m4.deadlines.businessDays` ; le registre (règle 3) impose `deadlines.business_days.<RULE_CODE>`. Le registre prime ; la spec M4 est à corriger.
- Escalade des règles en jours (« J−1 ») : destinataires non précisés au §6 ; déclaré : responsable de l'échéance + `qa` (+ `qp_rsd` pour les règles RSD). Règle RAMQ 24 h : pas de liste d'astreinte au §6 ; escalade `qa`. À confirmer par Biomed.

- **Modules impactés** : M0 (M0-06, forme `anchor`), M4 (M4-02, M4-15), M5 (règles ancrées similaires).
- **Décision M0** : _à trancher avant M0-06 final (QO-86)._
