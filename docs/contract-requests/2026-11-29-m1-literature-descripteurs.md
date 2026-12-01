# Demande de contrat — M1 — Descripteurs structurés du patient pour `POST /cases/from-literature`

- **Demandeur** : M1 (lot M1-38), 2026-11-29.
- **Modules impactés** : M1, M3 (DC-M3-01).

## Besoin

Le contrôle de validité de M1 (REQ-M1-006) refuse un critère « patient identifiable » sans
descripteur **structuré** (âge, tranche d'âge, sexe connu, initiales, numéro). Le corps
`literatureCaseCreateBodySchema` ne porte qu'un `patientDescriptor` en texte libre (PII, chiffré) :
M1 ne peut pas créer le cas sans deviner les descripteurs dans ce texte.

## Proposé

Champ facultatif `patientDescriptors` dans `literatureCaseCreateBodySchema`, de même forme que
`intakeValidityDescriptorsSchema.patient` (sans PII : `ageAtOnset`, `ageGroup`, `sex`,
`hasInitials`), rempli par M3 depuis son `patientDescriptorSchema` structuré. Sans ce champ, M1
crée l'intake `literature` mais le laisse `incomplete` (valeur prudente) et renvoie une erreur
`INVALID_STATE` à M3 (file de réessai), jamais un cas créé sur un descripteur deviné.

- **Décision M0** : _à trancher._
