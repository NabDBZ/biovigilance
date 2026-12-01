# Rapport IQ automatisé — BioVigil 1.0.0-rc.1

- Commit : `f3d69d49dbbaf358c0032b83e24a69c3c1c290db`
- Faits collectés le : 2026-12-01T04:23:15.387Z
- Résultat : **non conforme**
- Empreinte du rapport (SHA-256) : `e5bb0ae7d77e0fa2bee6dd0f823323974947f8aa160d7cb8e45ec41558d44b62`

| Contrôle | Titre | Résultat | Attendu | Constaté |
|---|---|---|---|---|
| IQ-01 | Version de l’application | conforme | 1.0.0-rc.1 | 1.0.0-rc.1 |
| IQ-02 | Commit déployé | conforme | f3d69d49dbbaf358c0032b83e24a69c3c1c290db | f3d69d49dbbaf358c0032b83e24a69c3c1c290db |
| IQ-04 | Migrations appliquées (aucune manquante, aucune inattendue) | conforme | 37 migration(s) | 37 migration(s) |
| IQ-05 | Empreinte de configuration | conforme | 158ea33c1a8a984c16339ec5859e6f6f53069bd846e785e631f058fa7fd75507 | 158ea33c1a8a984c16339ec5859e6f6f53069bd846e785e631f058fa7fd75507 |
| IQ-06 | Région canadienne (Québec) de tous les services | **écart** | canadaeast \| canadacentral | api=canada-east-dev, database=canada-east-dev |
| IQ-07 | Chiffrement au repos (base, objets) et TLS ≥ 1.2 | **écart** | base=oui ; objets=oui ; TLS ≥ 1.2 | base=non ; objets=non ; TLS none |
| IQ-08 | Sauvegardes actives (dernière sauvegarde < 24 h) | **écart** | actives ; < 24 h | inactives ; aucune |
| IQ-09 | Test de restauration de moins de 90 jours | **écart** | ≤ 90 j | aucun |
| IQ-10 | Horloge synchronisée (NTP) | **écart** | \|écart\| ≤ 1000 ms | 2147483647 ms |
