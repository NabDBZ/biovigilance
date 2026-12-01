# IQ exécutable (`tools/iq`) — version candidate 1.0.0-rc.1

`tools/iq` (M7-11) exécute les contrôles IQ-01 à IQ-10 sur des **faits collectés** dans l'environnement
(`faits.json`) comparés à l'**attendu** de la version (`attendu.json`) ; le rapport est haché (SHA-256) et
sert de source au PDF/A `TPL-M7-IQ`.

## Exécution locale (cette version candidate)

```bash
bash tools/dev/services.sh && pnpm --filter @biovigil/tools-iq build
# base jetable migrée (supprimée ensuite), puis :
DATABASE_URL=postgresql://…/biovigil_int04_iq node docs/validation/integration/iq/collecter-faits-locaux.mjs docs/validation/integration/iq/resultats-local
```

Résultats : `resultats-local/` (`attendu.json`, `faits.json`, `iq-report.json`, `iq-report.md`).

| Contrôle | Résultat local | Commentaire |
|---|---|---|
| IQ-01 version | OK | `1.0.0-rc.1` |
| IQ-02 commit | OK | commit du dépôt au moment de la collecte |
| IQ-03 images | sans objet | pas de conteneur construit (pas de Docker) |
| IQ-04 migrations | OK | toutes les migrations du dépôt appliquées, aucune inattendue |
| IQ-05 configuration | OK | empreinte de `packages/config/src/index.ts` |
| IQ-06 région | **écart** | `canada-east-dev` n'est pas une région Azure (attendu : `canadaeast`) |
| IQ-07 chiffrement au repos, TLS | **écart** | non mesurable en local, déclaré absent |
| IQ-08 sauvegardes | **écart** | non mesurable en local |
| IQ-09 restauration < 90 j | **écart** | aucun test de restauration en environnement de validation |
| IQ-10 NTP | **écart** | non mesuré |

**Conclusion : IQ locale NON CONFORME, ce qui est attendu.** Elle ne tient pas lieu d'IQ de l'environnement
de validation : les faits d'infrastructure (`infra/validation/**`, collecte depuis Terraform ou Bicep) n'existent
pas encore dans le dépôt (écart déjà noté au CHANGELOG de `tools/iq`). L'IQ réelle exige l'environnement Azure
Canada Est (P-10) et doit être revue par l'AQ.
