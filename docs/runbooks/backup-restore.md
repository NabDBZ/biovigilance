# Manuel d'exploitation — sauvegarde et restauration (M0-52)

REQ-M0-044, REQ-M0-045, REQ-M0-046, REQ-M0-049. Règle d'échéance : `M7_RESTORE_TEST` (90 jours ;
propriété de M7). Rapport : `TPL-CORE-RESTORE-TEST`.

## Stratégie

| Élément                     | Mécanisme                                                                                           | Fréquence                                     | Lieu                                                                             |
| --------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------- |
| Base PostgreSQL             | Archivage WAL continu (PITR) géré par l'hébergeur                                                   | Continu                                       | Azure Canada Est ; réplique dans une région canadienne distincte (Canada Centre) |
| Sauvegarde logique chiffrée | `infra/backup/backup.sh` : `pg_dump` (format custom), AES-256 (PBKDF2, 600 000 itérations), SHA-256 | Quotidienne (03:00 HE)                        | Site principal + second site (dossiers distincts, vérifiés par hachage)          |
| Objets (WORM, documents)    | Réplication géo-redondante du stockage objet                                                        | Continue                                      | Canada, deux régions                                                             |
| Test de restauration        | `runRestoreTest` (travailleur)                                                                      | Trimestriel (90 j) et après changement majeur | Base isolée `biovigil_restore_<suffixe>`                                         |
| Lisibilité des archives     | `runArchiveReadabilityCheck` (`CORE_ARCHIVE_READABILITY_CHECK`)                                     | Annuelle + 30 j après changement majeur       | Échantillon de PDF/A signés depuis plus de 12 mois                               |

Toute copie, sauvegarde ou réplique reste au Canada (Loi 25 ; hors Québec : EFVP et entente écrite préalables, `01_architecture.md` §8). La phrase secrète vit dans le coffre de clés (jamais dans le dépôt) et est lue par `BACKUP_PASSPHRASE_FILE` (droits 0600). Rotation annuelle ; l'ancienne phrase est conservée tant qu'une archive qu'elle protège est dans sa période de conservation.

## Sauvegarde

```
DATABASE_URL=… BACKUP_DIR_PRIMARY=/mnt/site-a BACKUP_DIR_SECONDARY=/mnt/site-b \
BACKUP_PASSPHRASE_FILE=/run/secrets/backup_pass bash infra/backup/backup.sh
```

Le script refuse deux sites identiques, produit `biovigil-<horodatage>.dump.enc`, `.sha256` et `.manifest.json`, copie sur le second site et y vérifie le hachage (code 3 en cas d'écart).

## Restauration (toujours dans une base isolée)

```
ADMIN_DATABASE_URL=… BACKUP_PASSPHRASE_FILE=… \
bash infra/backup/restore.sh /mnt/site-a/biovigil-<horodatage>.dump.enc biovigil_restore_<suffixe>
```

Garde-fous : le nom de la base cible doit commencer par `biovigil_restore_` (code 2), le hachage de l'archive est vérifié avant déchiffrement (code 3), la base cible ne doit pas exister. Une restauration de production suit la procédure d'incident (M7) et exige l'approbation de l'AQ ; elle n'utilise pas ce script tel quel.

## Test de restauration automatisé

`runRestoreTest` : sauvegarde, restaure en base isolée, compare le nombre de lignes de chaque table, vérifie la chaîne d'audit de la base restaurée, mesure le RPO (écart du dernier événement d'audit) et le RTO (durée de restauration), puis produit le rapport `TPL-CORE-RESTORE-TEST` (`authored`, `reviewed` par l'AQ). Seul un résultat `passed` satisfait `M7_RESTORE_TEST`. Supprimer la base isolée après revue (`dropRestoredDatabase`).

## Objectifs proposés (à confirmer par M7)

RPO ≤ 15 minutes (PITR) ; RTO ≤ 4 heures. Valeurs mesurées consignées dans chaque rapport.

## Continuité (REQ-M0-049)

Si l'IdP ou BioVigil est indisponible : travail sur formulaires papier numérotés, saisie rétroactive par M7 (`M7_CONTINUITY_TEST`, annuel), délais réglementaires calculés depuis la date de connaissance réelle. La page de connexion affiche cette procédure.
