# Narrative template — H.1 (English)

Template `m1-narrative@1.0.0` (M1-24, QO-08: H.1 in English, H.5.r in French). Source of truth:
`apps/api/src/m1-icsr/narrative/template.ts` (a test keeps this file aligned).

The draft is built from structured fields only (no name, no contact details, no date of birth).
The pharmacovigilance specialist reviews and completes it in the editor; the PII detector refuses
any narrative that contains names or contact details.

## Sentences

1. Introduction — once:
   `This {{source}} case was reported by a {{qualification}} in {{country}}. Biomed first became aware of the case on {{receiptDate}}.`
2. Patient — once:
   `Patient: sex {{sex}}, age {{age}}.`
3. Suspect or interacting product — one per product:
   `Suspect product {{seq}}: {{product}}{{dose}}{{route}}{{indication}}.`
4. Event — one per reaction (MedDRA term in the coding version):
   `Event {{seq}}: {{term}} (MedDRA {{version}}, LLT {{llt}}), onset {{start}}; {{seriousness}}; outcome: {{outcome}}.`
5. Causality — one per assessment:
   `Causality assessment ({{method}}, {{assessor}}) for product {{product}} and event {{event}}: {{result}}.`
6. Closing — once:
   `Draft narrative generated from structured data (template {{templateVersion}}); to be reviewed and completed by the pharmacovigilance specialist.`

## Placeholders

| Placeholder | Source (no PII) |
|---|---|
| `source` | `IcsrCase.sourceNature` (spontaneous / solicited) |
| `qualification`, `country` | primary reporter C.2.r.4, C.2.r.3 |
| `receiptDate` | C.1.4, Eastern Time calendar date |
| `sex`, `age` | D.5, D.2.2 |
| `product`, `dose`, `route`, `indication` | G.k.2.2, G.k.4.r, G.k.7.r |
| `term`, `version`, `llt`, `start`, `seriousness`, `outcome` | E.i.2.1, E.i.4, E.i.3.2, E.i.7 |
| `method`, `assessor`, `result` | G.k.9.i.2.r |
