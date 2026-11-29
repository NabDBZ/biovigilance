# Changelog — @biovigil/tools-iq

## Non publié — [M7-11] IQ automatisée

- `runIq(attendu, faits)` : contrôles post-déploiement IQ-01 à IQ-10 (version, commit, empreintes
  des images, migrations sans manque ni ajout, empreinte de configuration, région canadienne de
  tous les services et de la région jumelée des sauvegardes, chiffrement au repos et TLS ≥ 1.2,
  sauvegarde de moins de 24 h, test de restauration de moins de 90 j, écart NTP) ; rapport haché
  (SHA-256) et `toMarkdown` (source du PDF/A rendu par M0).
- CLI `pnpm --filter @biovigil/tools-iq iq --expected … --facts … --out …` (code 1 si non conforme).
- Écart : le PDF/A du rapport est rendu par M0 à partir du Markdown ; `infra/validation/**`
  (collecte des faits depuis Terraform ou Bicep) n'existe pas encore dans le dépôt.
