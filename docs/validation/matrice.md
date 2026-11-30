# Matrice de traçabilité des exigences (REQ)

> Fichier généré par `pnpm --filter @biovigil/tools-traceability generate` (lots M7-05 à M7-07). Ne pas modifier à la main.
> Sources : tableaux §2 des specs (`docs/specs/modules/*.md`) et étiquettes `REQ-…` des tests (Gherkin `@REQ-…`, titres Vitest et Playwright). Fichiers machine : `docs/validation/traceability/matrix.json` et `matrix.csv`.

## Synthèse

- Périmètre : M0, M1, M2, M3, M4, M5, M6, M7, M8 — **348 REQ** (320 confirmés, 28 à confirmer, 0 retirés).
- **REQ confirmés couverts par au moins un test : 281 / 320 (87.8 %)** ; par un test exécutable : 281 / 320 (87.8 %).
- Tous REQ : couverts 293, en échec 0, Gherkin seul 0, non couverts 55 (dont 39 sous dérogation transitoire).
- Tests citant au moins un REQ : 1023.
- Barrière CI : **verte** (0 échec(s), 0 avertissement(s)).

## Par module

| Module | REQ | Confirmés | À confirmer | Couverts | Gherkin seul | Non couverts | Dérogations | Confirmés avec test |
| ------ | --- | --------- | ----------- | -------- | ------------ | ------------ | ----------- | ------------------- |
| M0     | 66  | 62        | 4           | 49       | 0            | 17           | 16          | 74.2 %              |
| M1     | 43  | 41        | 2           | 31       | 0            | 12           | 11          | 73.2 %              |
| M2     | 36  | 36        | 0           | 36       | 0            | 0            | 0           | 100.0 %             |
| M3     | 23  | 22        | 1           | 23       | 0            | 0            | 0           | 100.0 %             |
| M4     | 61  | 59        | 2           | 60       | 0            | 1            | 1           | 98.3 %              |
| M5     | 28  | 26        | 2           | 26       | 0            | 2            | 0           | 100.0 %             |
| M6     | 37  | 32        | 5           | 23       | 0            | 14           | 11          | 65.6 %              |
| M7     | 42  | 42        | 0           | 42       | 0            | 0            | 0           | 100.0 %             |
| M8     | 12  | 0         | 12          | 3        | 0            | 9            | 0           | —                   |

## REQ confirmés sans test

- **M0** (16) : REQ-M0-001, REQ-M0-002, REQ-M0-004, REQ-M0-006, REQ-M0-007, REQ-M0-044, REQ-M0-045, REQ-M0-046, REQ-M0-049, REQ-M0-051, REQ-M0-053, REQ-M0-054, REQ-M0-055, REQ-M0-056, REQ-M0-057, REQ-M0-059
- **M1** (11) : REQ-M1-001, REQ-M1-009, REQ-M1-012, REQ-M1-018, REQ-M1-027, REQ-M1-028, REQ-M1-030, REQ-M1-035, REQ-M1-036, REQ-M1-040, REQ-M1-042
- **M4** (1) : REQ-M4-071
- **M6** (11) : REQ-M6-004, REQ-M6-020, REQ-M6-021, REQ-M6-026, REQ-M6-027, REQ-M6-029, REQ-M6-031, REQ-M6-032, REQ-M6-033, REQ-M6-034, REQ-M6-035

## Matrice

| REQ        | Statut      | Couverture                   | Tests         | Types                 | Spec (blob)                               |
| ---------- | ----------- | ---------------------------- | ------------- | --------------------- | ----------------------------------------- |
| REQ-M0-001 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-002 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-003 | confirmé    | couvert                      | 6 (6 exéc.)   | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-004 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-005 | confirmé    | couvert                      | 5 (5 exéc.)   | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-006 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-007 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-008 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-009 | confirmé    | couvert                      | 8 (8 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-010 | confirmé    | couvert                      | 3 (3 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-011 | confirmé    | couvert                      | 5 (5 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-012 | confirmé    | couvert                      | 3 (3 exéc.)   | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-013 | confirmé    | couvert                      | 5 (5 exéc.)   | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-014 | confirmé    | couvert                      | 4 (4 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-015 | confirmé    | couvert                      | 7 (7 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-016 | confirmé    | couvert                      | 12 (12 exéc.) | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-017 | confirmé    | couvert                      | 5 (4 exéc.)   | acceptance, e2e, unit | `M0_socle.md` (775e3af7)                  |
| REQ-M0-018 | confirmé    | couvert                      | 7 (7 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-019 | confirmé    | couvert                      | 4 (4 exéc.)   | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-020 | confirmé    | couvert                      | 4 (4 exéc.)   | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-021 | confirmé    | couvert                      | 8 (8 exéc.)   | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-022 | confirmé    | couvert                      | 20 (20 exéc.) | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-023 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, e2e, unit | `M0_socle.md` (775e3af7)                  |
| REQ-M0-024 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, e2e       | `M0_socle.md` (775e3af7)                  |
| REQ-M0-025 | confirmé    | couvert                      | 6 (4 exéc.)   | acceptance, e2e, unit | `M0_socle.md` (775e3af7)                  |
| REQ-M0-026 | confirmé    | couvert                      | 5 (5 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-027 | confirmé    | couvert                      | 13 (13 exéc.) | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-028 | confirmé    | couvert                      | 3 (3 exéc.)   | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-029 | confirmé    | couvert                      | 2 (2 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-030 | confirmé    | couvert                      | 8 (8 exéc.)   | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-031 | à confirmer | couvert                      | 10 (10 exéc.) | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-032 | à confirmer | couvert                      | 10 (10 exéc.) | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-033 | confirmé    | couvert                      | 15 (14 exéc.) | acceptance, e2e, unit | `M0_socle.md` (775e3af7)                  |
| REQ-M0-034 | confirmé    | couvert                      | 6 (6 exéc.)   | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-035 | confirmé    | couvert                      | 2 (2 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-036 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M0_socle.md` (775e3af7)                  |
| REQ-M0-037 | confirmé    | couvert                      | 3 (3 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-038 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M0_socle.md` (775e3af7)                  |
| REQ-M0-039 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, e2e       | `M0_socle.md` (775e3af7)                  |
| REQ-M0-040 | confirmé    | couvert                      | 5 (5 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-041 | confirmé    | couvert                      | 4 (4 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-042 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M0_socle.md` (775e3af7)                  |
| REQ-M0-043 | confirmé    | couvert                      | 9 (7 exéc.)   | acceptance, e2e, unit | `M0_socle.md` (775e3af7)                  |
| REQ-M0-044 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-045 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-046 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-047 | confirmé    | couvert                      | 7 (6 exéc.)   | acceptance, e2e, unit | `M0_socle.md` (775e3af7)                  |
| REQ-M0-048 | confirmé    | couvert                      | 8 (5 exéc.)   | acceptance, e2e       | `M0_socle.md` (775e3af7)                  |
| REQ-M0-049 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-050 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, e2e       | `M0_socle.md` (775e3af7)                  |
| REQ-M0-051 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-052 | à confirmer | **non couvert**              | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-053 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-054 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-055 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-056 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-057 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-058 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M0_socle.md` (775e3af7)                  |
| REQ-M0-059 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M0_socle.md` (775e3af7)                  |
| REQ-M0-060 | confirmé    | couvert                      | 22 (21 exéc.) | acceptance, unit      | `M0_socle.md` (775e3af7)                  |
| REQ-M0-061 | confirmé    | couvert                      | 7 (6 exéc.)   | acceptance, unit      | `M0_socle.md` (775e3af7)                  |
| REQ-M0-062 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-063 | à confirmer | couvert                      | 6 (6 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-064 | confirmé    | couvert                      | 7 (7 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M0-065 | confirmé    | couvert                      | 8 (8 exéc.)   | e2e, unit             | `M0_socle.md` (775e3af7)                  |
| REQ-M0-066 | confirmé    | couvert                      | 2 (2 exéc.)   | unit                  | `M0_socle.md` (775e3af7)                  |
| REQ-M1-001 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-002 | confirmé    | couvert                      | 14 (11 exéc.) | acceptance, e2e, unit | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-003 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-004 | confirmé    | couvert                      | 8 (7 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-005 | confirmé    | couvert                      | 13 (10 exéc.) | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-006 | confirmé    | couvert                      | 8 (6 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-007 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-008 | confirmé    | couvert                      | 10 (7 exéc.)  | acceptance, e2e, unit | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-009 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-010 | confirmé    | couvert                      | 6 (4 exéc.)   | acceptance, e2e       | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-011 | confirmé    | couvert                      | 7 (6 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-012 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-013 | à confirmer | **non couvert**              | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-014 | confirmé    | couvert                      | 8 (7 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-015 | confirmé    | couvert                      | 5 (4 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-016 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-017 | confirmé    | couvert                      | 6 (5 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-018 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-019 | à confirmer | couvert                      | 7 (5 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-020 | confirmé    | couvert                      | 10 (7 exéc.)  | acceptance, e2e, unit | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-021 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-022 | confirmé    | couvert                      | 2 (2 exéc.)   | unit                  | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-023 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-024 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-025 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-026 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-027 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-028 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-029 | confirmé    | couvert                      | 2 (2 exéc.)   | acceptance            | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-030 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-031 | confirmé    | couvert                      | 5 (4 exéc.)   | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-032 | confirmé    | couvert                      | 15 (12 exéc.) | acceptance, e2e, unit | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-033 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-034 | confirmé    | couvert                      | 6 (5 exéc.)   | acceptance, e2e, unit | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-035 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-036 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-037 | confirmé    | couvert                      | 22 (18 exéc.) | acceptance, unit      | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-038 | confirmé    | couvert                      | 2 (2 exéc.)   | unit                  | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-039 | confirmé    | couvert                      | 16 (13 exéc.) | acceptance, e2e, unit | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-040 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-041 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-042 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M1-043 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M1_cas_individuels.md` (bbb93a5d)        |
| REQ-M2-001 | confirmé    | couvert                      | 7 (5 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-002 | confirmé    | couvert                      | 9 (6 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-003 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-004 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-005 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-006 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-007 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-008 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-009 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-010 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-011 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-012 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-013 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-014 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-015 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-016 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-017 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-018 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-019 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-020 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-021 | confirmé    | couvert                      | 6 (5 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-022 | confirmé    | couvert                      | 6 (5 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-023 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-024 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-025 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-026 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-027 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-028 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-029 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-030 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-031 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-032 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-033 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-034 | confirmé    | couvert                      | 6 (5 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-035 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M2-036 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M2_rapports_signaux.md` (844de5cf)       |
| REQ-M3-001 | confirmé    | couvert                      | 13 (11 exéc.) | acceptance, e2e, unit | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-002 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-003 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-004 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-005 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-006 | confirmé    | couvert                      | 9 (7 exéc.)   | acceptance, e2e, unit | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-007 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, e2e, unit | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-008 | confirmé    | couvert                      | 18 (14 exéc.) | acceptance, e2e, unit | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-009 | confirmé    | couvert                      | 8 (6 exéc.)   | acceptance, e2e, unit | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-010 | confirmé    | couvert                      | 10 (8 exéc.)  | acceptance, e2e, unit | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-011 | confirmé    | couvert                      | 7 (5 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-012 | confirmé    | couvert                      | 6 (4 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-013 | confirmé    | couvert                      | 5 (4 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-014 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-015 | confirmé    | couvert                      | 8 (5 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-016 | confirmé    | couvert                      | 7 (5 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-017 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-018 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-019 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance            | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-020 | confirmé    | couvert                      | 9 (7 exéc.)   | acceptance, e2e, unit | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-021 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-022 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M3-023 | à confirmer | couvert                      | 5 (4 exéc.)   | acceptance, unit      | `M3_veille_bibliographique.md` (36a5d910) |
| REQ-M4-001 | confirmé    | couvert                      | 13 (7 exéc.)  | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-002 | confirmé    | couvert                      | 9 (6 exéc.)   | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-003 | confirmé    | couvert                      | 7 (4 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-004 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-005 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-006 | confirmé    | couvert                      | 11 (6 exéc.)  | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-007 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-008 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-009 | confirmé    | couvert                      | 9 (7 exéc.)   | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-010 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-011 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-012 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-013 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-014 | confirmé    | couvert                      | 12 (7 exéc.)  | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-015 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-016 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-017 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-018 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-019 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-020 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-021 | confirmé    | couvert                      | 9 (7 exéc.)   | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-022 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-023 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-024 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-025 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-026 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-027 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-028 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-029 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-030 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-031 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-032 | à confirmer | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-033 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-034 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-035 | à confirmer | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-040 | confirmé    | couvert                      | 15 (9 exéc.)  | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-041 | confirmé    | couvert                      | 6 (3 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-042 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-043 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-044 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-045 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-046 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-047 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-048 | confirmé    | couvert                      | 6 (3 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-049 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-050 | confirmé    | couvert                      | 10 (7 exéc.)  | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-051 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-052 | confirmé    | couvert                      | 6 (4 exéc.)   | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-053 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-054 | confirmé    | couvert                      | 7 (4 exéc.)   | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-055 | confirmé    | couvert                      | 7 (4 exéc.)   | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-056 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-057 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-058 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-059 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-060 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-061 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-062 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-063 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-070 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M4-071 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M4_rappels_penuries_rsd.md` (86c52bcb)   |
| REQ-M5-001 | confirmé    | couvert                      | 8 (6 exéc.)   | acceptance, unit      | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-002 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-003 | confirmé    | couvert                      | 4 (4 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-004 | confirmé    | couvert                      | 6 (4 exéc.)   | acceptance, unit      | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-005 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-006 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-007 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-008 | à confirmer | **non couvert**              | 0             | —                     | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-009 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-010 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-011 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-012 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-013 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-014 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-015 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-016 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-017 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-018 | à confirmer | **non couvert**              | 0             | —                     | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-019 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-020 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-021 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-022 | confirmé    | couvert                      | 2 (2 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-023 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-024 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-025 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-026 | confirmé    | couvert                      | 5 (4 exéc.)   | acceptance, unit      | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-027 | confirmé    | couvert                      | 34 (25 exéc.) | acceptance, unit      | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M5-028 | confirmé    | couvert                      | 8 (6 exéc.)   | acceptance, unit      | `M5_veille_homologations.md` (8cf5311e)   |
| REQ-M6-001 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-002 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-003 | à confirmer | couvert                      | 1 (1 exéc.)   | unit                  | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-004 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-005 | confirmé    | couvert                      | 5 (4 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-006 | confirmé    | couvert                      | 2 (2 exéc.)   | unit                  | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-007 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-008 | confirmé    | couvert                      | 11 (8 exéc.)  | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-009 | confirmé    | couvert                      | 5 (4 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-010 | confirmé    | couvert                      | 8 (6 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-011 | confirmé    | couvert                      | 7 (6 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-012 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-013 | confirmé    | couvert                      | 10 (7 exéc.)  | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-014 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-015 | confirmé    | couvert                      | 10 (6 exéc.)  | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-016 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-017 | confirmé    | couvert                      | 30 (24 exéc.) | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-018 | à confirmer | couvert                      | 6 (4 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-019 | à confirmer | **non couvert**              | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-020 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-021 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-022 | confirmé    | couvert                      | 10 (8 exéc.)  | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-023 | à confirmer | **non couvert**              | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-024 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-025 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-026 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-027 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-028 | confirmé    | couvert                      | 8 (6 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-029 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-030 | à confirmer | **non couvert**              | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-031 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-032 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-033 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-034 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-035 | confirmé    | **non couvert** (dérogation) | 0             | —                     | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-036 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M6-037 | confirmé    | couvert                      | 11 (7 exéc.)  | acceptance, unit      | `M6_soumissions.md` (860f7e3a)            |
| REQ-M7-001 | confirmé    | couvert                      | 8 (7 exéc.)   | acceptance, iq, unit  | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-002 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-003 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-004 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-005 | confirmé    | couvert                      | 14 (11 exéc.) | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-006 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-007 | confirmé    | couvert                      | 8 (7 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-008 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-009 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-010 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, iq        | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-011 | confirmé    | couvert                      | 1 (1 exéc.)   | unit                  | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-012 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, iq        | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-013 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-014 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-015 | confirmé    | couvert                      | 10 (6 exéc.)  | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-016 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-017 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-018 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-019 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-020 | confirmé    | couvert                      | 6 (4 exéc.)   | acceptance, e2e, unit | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-021 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, iq        | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-022 | confirmé    | couvert                      | 4 (3 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-023 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-024 | confirmé    | couvert                      | 3 (2 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-025 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-026 | confirmé    | couvert                      | 7 (4 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-027 | confirmé    | couvert                      | 10 (8 exéc.)  | acceptance, e2e, unit | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-028 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-029 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-030 | confirmé    | couvert                      | 4 (2 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-031 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-032 | confirmé    | couvert                      | 8 (4 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-033 | confirmé    | couvert                      | 5 (4 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-034 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-035 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-036 | confirmé    | couvert                      | 9 (6 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-037 | confirmé    | couvert                      | 7 (5 exéc.)   | acceptance, e2e, unit | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-038 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-039 | confirmé    | couvert                      | 5 (3 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-040 | confirmé    | couvert                      | 10 (6 exéc.)  | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-041 | confirmé    | couvert                      | 2 (1 exéc.)   | acceptance            | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M7-042 | confirmé    | couvert                      | 7 (4 exéc.)   | acceptance, unit      | `M7_qualite_validation.md` (7b09d944)     |
| REQ-M8-001 | à confirmer | couvert                      | 1 (1 exéc.)   | unit                  | `M8_statistiques.md` (56c6597c)           |
| REQ-M8-002 | à confirmer | **non couvert**              | 0             | —                     | `M8_statistiques.md` (56c6597c)           |
| REQ-M8-003 | à confirmer | couvert                      | 1 (1 exéc.)   | unit                  | `M8_statistiques.md` (56c6597c)           |
| REQ-M8-004 | à confirmer | couvert                      | 1 (1 exéc.)   | unit                  | `M8_statistiques.md` (56c6597c)           |
| REQ-M8-005 | à confirmer | **non couvert**              | 0             | —                     | `M8_statistiques.md` (56c6597c)           |
| REQ-M8-006 | à confirmer | **non couvert**              | 0             | —                     | `M8_statistiques.md` (56c6597c)           |
| REQ-M8-007 | à confirmer | **non couvert**              | 0             | —                     | `M8_statistiques.md` (56c6597c)           |
| REQ-M8-008 | à confirmer | **non couvert**              | 0             | —                     | `M8_statistiques.md` (56c6597c)           |
| REQ-M8-009 | à confirmer | **non couvert**              | 0             | —                     | `M8_statistiques.md` (56c6597c)           |
| REQ-M8-010 | à confirmer | **non couvert**              | 0             | —                     | `M8_statistiques.md` (56c6597c)           |
| REQ-M8-011 | à confirmer | **non couvert**              | 0             | —                     | `M8_statistiques.md` (56c6597c)           |
| REQ-M8-012 | à confirmer | **non couvert**              | 0             | —                     | `M8_statistiques.md` (56c6597c)           |
