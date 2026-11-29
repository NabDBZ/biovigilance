# Gabarit du récit — H.5.r (français)

Gabarit `m1-narrative@1.0.0` (M1-24, QO-08 : H.1 en anglais, H.5.r en français, langue `fre`).
Source : `apps/api/src/m1-icsr/narrative/template.ts` (un test garde ce fichier aligné).

Le brouillon est construit à partir des seuls champs structurés (ni nom, ni coordonnées, ni date de
naissance). Le spécialiste en pharmacovigilance le relit et le complète dans l'éditeur ; le
détecteur de PII refuse tout récit qui contient un nom ou des coordonnées.

## Phrases

1. Introduction — une fois :
   `Ce cas {{source}} a été déclaré par un {{qualification}} au pays {{country}}. Biomed en a pris connaissance pour la première fois le {{receiptDate}}.`
2. Patient — une fois :
   `Patient : sexe {{sex}}, âge {{age}}.`
3. Produit suspect ou en interaction — un par produit :
   `Produit suspect {{seq}} : {{product}}{{dose}}{{route}}{{indication}}.`
4. Effet — un par réaction (terme MedDRA de la version de codage) :
   `Effet {{seq}} : {{term}} (MedDRA {{version}}, LLT {{llt}}), début {{start}} ; {{seriousness}} ; évolution : {{outcome}}.`
5. Causalité — une par évaluation :
   `Évaluation de la causalité ({{method}}, {{assessor}}) pour le produit {{product}} et l’effet {{event}} : {{result}}.`
6. Conclusion — une fois :
   `Brouillon de récit généré à partir des données structurées (gabarit {{templateVersion}}) ; à relire et à compléter par le spécialiste en pharmacovigilance.`

## Substitutions

| Substitution | Source (sans PII) |
|---|---|
| `source` | `IcsrCase.sourceNature` (spontané / sollicité) |
| `qualification`, `country` | déclarant principal C.2.r.4, C.2.r.3 |
| `receiptDate` | C.1.4, date civile à l'heure de l'Est |
| `sex`, `age` | D.5, D.2.2 |
| `product`, `dose`, `route`, `indication` | G.k.2.2, G.k.4.r, G.k.7.r |
| `term`, `version`, `llt`, `start`, `seriousness`, `outcome` | E.i.2.1, E.i.4, E.i.3.2, E.i.7 |
| `method`, `assessor`, `result` | G.k.9.i.2.r |
