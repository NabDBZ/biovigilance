# Demande de contrat — M6 — Formes des règles M6, classe de conservation, charges utiles

- **Demandeur** : M6 (lot M6-02), 2026-11-28.

## 1. Forme de calcul de deux règles (04 §2, lignes 137 et 138)

`M6_DOSSIER_ID_WINDOW` (jour 0 `plannedFilingDate`, alerte à J-10) et `M6_CERT_EXPIRY` (jour 0 `notAfter`, J-90 … J-7) comptent **avant** une date cible : c'est la forme `offset_before` (M4-00 a), mais le registre dit `calendar_days`. En attendant, `packages/contracts/src/deadlines/m6.ts` respecte le registre (le lint compare les formes) en déplaçant le jour 0 au début de la fenêtre : `plannedFilingDate − 56 j` + 46 jours (échéance J-10) ; `notAfter − 90 j` + 83 jours (échéance J-7, blocage du mode direct).

- **Proposé** : forme `offset_before` (`{amount: 10, unit: 'calendar_days'}` et `{amount: 7, unit: 'calendar_days'}`), jour 0 = date cible ; ou confirmer l'adaptation ci-dessus dans la colonne « Jour 0 ».

## 2. `M6_CUTOFF_RISK` (ligne 136)

Forme `hours` conservée : jour 0 = date (HE) de `Deadline.dueAt` amont, `day0At` = 00:00 HE, +16 h → 16 h HE. Le seuil de 16 h 30 publié pour les envois de plus de 5 Go n'est pas exprimable en heures entières ; 16 h (plus prudent) est retenu pour tous les envois. Un jour de changement d'heure, `day0At + 16 h` vaut 15 h ou 17 h HE : à corriger côté M6-22 (`day0At` = 16 h HE − 16 h) ou par une forme `explicit`.

- **Proposé** : confirmer, ou passer la ligne 136 en `explicit` (`dueAt` = J(due) 16 h HE fourni à la planification).

## 3. Classe de conservation des preuves de transmission (REQ-M6-036)

Les accusés, preuves et fichiers bruts de M6 sont conservés 25 ans (WORM), mais aucun code `M6_*_RETENTION_*` ne figure au registre 04 §2. M6-02 ne déclare donc ni `retentionClasses` ni `entityTypes` (`retentionClass` obligatoire).

- **Proposé** : ajouter `M6_TRANSMISSION_RETENTION_25Y` (classe de conservation, déclencheur `created`, 25 ans, `review`), ou rattacher M6 à la classe PV existante.

## 4. Charges utiles « voir l'API du module »

Le registre ne détaille pas 6 événements (`submission.certificate.registered`, `.company_profile.updated`, `.contact.changed`, `.dossier.created`, `.dossier_id.requested`, `.reconciliation.reviewed`). M6-02 fixe des charges utiles d'identifiants seulement (ex. `{contactId, companyProfileId, change}` ; `{dossierIdRequestId, productId?, plannedFilingDate, taskId}`). `submission.enrollment.status_changed` : `environment` facultatif (nul pour les démarches sans environnement).

- **Proposé** : reporter ces charges utiles dans 04 §3.3.

- **Modules impactés** : M0 (registre 04 §2 et §3.3, `gen:registry`), M7 (conservation).
- **Décision M0** : _à trancher._
