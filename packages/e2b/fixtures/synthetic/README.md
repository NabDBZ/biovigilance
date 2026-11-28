# Fixtures E2B SYNTHETIC

Données **entièrement fictives** (préfixe `SYNTH`) : aucun nom, initiales, date de naissance ni
numéro réel. Les codes MedDRA sont **fictifs** (plage `19999xxx`) et les DIN aussi (`0000000x`).
Chaque fichier XML a un `*.canonical.json` attendu (modèle canonique normalisé ; pour `11`, la
projection R2). Fichiers générés par `UPDATE_FIXTURES=1 pnpm --filter @biovigil/e2b test`
(définitions : `test/support/fixture-cases.ts`).

⚠ La structure HL7 R3, la correspondance R2 et la structure des ACK ne sont pas encore
vérifiées contre le package ICH (voir `CHANGELOG.md`) : ces fichiers sont des instances
« golden » du sérialiseur BioVigil, pas des instances de référence ICH.

| Fichier                            | Contenu                                                              | REQ couverts                                               |
| ---------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------- |
| `01-grave-ca-initial.r3.xml`       | Cas grave canadien initial : hospitalisation, Bio-Méthylphénidate ER | REQ-M1-002, REQ-M1-005, REQ-M1-006, REQ-M1-021, REQ-M1-037 |
| `02-grave-ca-suivi-deces.r3.xml`   | Suivi du cas 01 : décès du patient (nouveau jour 0)                  | REQ-M1-014, REQ-M1-037                                     |
| `03-amendement-lot.r3.xml`         | Amendement sans renseignement nouveau : correction du numéro de lot  | REQ-M1-015, REQ-M1-040                                     |
| `04-annulation-doublon.r3.xml`     | Annulation d’un doublon confirmé                                     | REQ-M1-016, REQ-M1-040                                     |
| `05-etranger-grave-imprevu.r3.xml` | Cas étranger (US) grave et imprévu, marque non identifiable          | REQ-M1-003, REQ-M1-011                                     |
| `06-litterature.r3.xml`            | Cas de la littérature (référence Vancouver fictive)                  | REQ-M1-010                                                 |
| `07-parent-enfant.r3.xml`          | Deux cas liés parent / enfant (C.1.10.r)                             | REQ-M1-026                                                 |
| `08-abus-surdose-opioide.r3.xml`   | Bio-Oxycodone : surdose et abus (G.k.10.r = 2 et 9)                  | REQ-M1-023, REQ-M1-024                                     |
| `09-manque-efficacite.r3.xml`      | Manque d’efficacité inhabituel (drogue nouvelle, Q-05)               | REQ-M1-025                                                 |
| `10-psp-sollicite.r3.xml`          | Programme de soutien aux patients : cas sollicité (C.5, causalité)   | REQ-M1-008                                                 |
| `11-partenaire.r2.xml`             | Cas reçu du partenaire Concédant-Synth en E2B(R2)                    | REQ-M1-017, REQ-M1-019                                     |
| `ack-AA-CA.xml`                    | ACK : Lot accepté, message chargé                                    | REQ-M1-039                                                 |
| `ack-AE-CR.xml`                    | ACK : Lot avec erreurs, message rejeté                               | REQ-M1-039                                                 |
| `ack-AR.xml`                       | ACK : Lot rejeté (toute la transaction est à renvoyer)               | REQ-M1-039                                                 |
