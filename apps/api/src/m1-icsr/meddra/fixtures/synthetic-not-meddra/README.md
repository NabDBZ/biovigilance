# SYNTHETIC — NOT MedDRA

**Ces fichiers ne sont pas MedDRA.** Ils imitent seulement la **disposition** des fichiers ASCII
de la distribution MSSO (`llt.asc`, `pt.asc`, `hlt.asc`, `hlgt.asc`, `soc.asc`, `hlt_pt.asc`,
`hlgt_hlt.asc`, `soc_hlgt.asc`, `meddra_release.asc` ; champs séparés par `$`), pour développer et
tester le chargeur de M1 (lots M1-13 et M1-14) sans licence MedDRA (P-04, QO-54).

- Aucun terme ni code MedDRA réel : tous les libellés commencent par `SYNTH` (anglais) ou `Synth`
  (français) et tous les codes sont dans la plage fictive `19999xxx`, hors de la plage réelle
  (comme `packages/e2b/fixtures/synthetic`).
  - SOC `199999xx`, HLGT `199998xx`, HLT `199997xx`, PT `199990xx` (chaque PT est aussi un LLT de
    même code), LLT `199991xx`.
- Les numéros de version (`29.1`, `30.0`) ne servent qu'à exercer le changement de version
  (scénario REQ-M1-020).
- Différences entre `29.1` et `30.0` : le LLT `19999102` devient non courant ; le LLT `19999107`
  est ajouté. Le LLT `19999106` est non courant dans les deux versions.
- Le PT `19999004` est multiaxial (HLT `19999704` sous le SOC primaire `19999901`, et HLT
  `19999703` sous le SOC `19999903`).

Les fichiers MedDRA réels ne doivent **jamais** être versionnés dans le dépôt : ils sont téléversés
par `admin_system` (`POST /api/v1/m1/meddra/versions`) une fois l'abonnement MSSO de Biomed
confirmé.
