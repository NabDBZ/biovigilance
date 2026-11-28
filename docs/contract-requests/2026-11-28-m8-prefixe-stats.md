# Demande de contrat — M8 — Préfixe `stats`, règle et événements

- **Demandeur** : M8 (orchestrateur), 2026-11-28 — **en attente de l'approbation de la spec M8 par Biomed**.
- **Besoin** : publier les événements de traçabilité de M8 et planifier le rapport mensuel consolidé.
- **Proposé** : préfixe `stats` → M8 (04 §3.1) ; `M8_EXEC_MONTHLY_REPORT` (04 §2) ; 7 événements `stats.*` (04 §7.3) ; permissions `stats.read`, `stats.export`, `stats.snapshot.sign`, `stats.aggregate.read` (compte de service) ; navigation et widgets M8 dans la coquille.
- **Modules impactés** : M0 (registres, lint, permissions), M7 (abonnement de traçabilité).
- **Décision M0** : _à trancher après approbation._
