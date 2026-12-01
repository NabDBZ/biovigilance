#!/usr/bin/env bash
# Sauvegarde quotidienne chiffrée de la base BioVigil (M0-52 ; REQ-M0-044, REQ-M0-045).
#
# Variables :
#   DATABASE_URL            base source (obligatoire)
#   BACKUP_DIR_PRIMARY      dossier du site principal (obligatoire)
#   BACKUP_DIR_SECONDARY    dossier du site distinct, ex. Canada Centre (obligatoire : REQ-M0-045 « lieu distinct »)
#   BACKUP_PASSPHRASE_FILE  fichier contenant la phrase secrète (jamais dans le dépôt ; 0600)
# Sortie (stdout) : chemin de l'archive du site principal.
# La PITR (archivage WAL continu) est configurée par l'hébergeur ; ce script couvre la sauvegarde
# logique chiffrée, copiée sur le second site et vérifiée par hachage SHA-256.
set -euo pipefail
# Client PostgreSQL de même version majeure que le serveur (ex. /usr/lib/postgresql/16/bin).
if [ -n "${PG_BIN:-}" ]; then PATH="$PG_BIN:$PATH"; fi

: "${DATABASE_URL:?DATABASE_URL requis}"
: "${BACKUP_DIR_PRIMARY:?BACKUP_DIR_PRIMARY requis}"
: "${BACKUP_DIR_SECONDARY:?BACKUP_DIR_SECONDARY requis (second site obligatoire)}"
: "${BACKUP_PASSPHRASE_FILE:?BACKUP_PASSPHRASE_FILE requis}"

[ -r "$BACKUP_PASSPHRASE_FILE" ] || { echo "phrase secrète illisible" >&2; exit 2; }
[ "$BACKUP_DIR_PRIMARY" != "$BACKUP_DIR_SECONDARY" ] || { echo "les deux sites doivent différer" >&2; exit 2; }

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
name="biovigil-${stamp}.dump.enc"
mkdir -p "$BACKUP_DIR_PRIMARY" "$BACKUP_DIR_SECONDARY"
umask 077
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
# Format « custom » (restauration sélective, compression) ; aucun propriétaire ni privilège.
pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$tmp/dump"
openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$BACKUP_PASSPHRASE_FILE" \
  -in "$tmp/dump" -out "$BACKUP_DIR_PRIMARY/$name"
sha="$(sha256sum "$BACKUP_DIR_PRIMARY/$name" | cut -d' ' -f1)"
finished="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
printf '%s  %s\n' "$sha" "$name" > "$BACKUP_DIR_PRIMARY/$name.sha256"
printf '{"file":"%s","sha256":"%s","startedAt":"%s","finishedAt":"%s","format":"pg_dump-custom","cipher":"aes-256-cbc-pbkdf2"}\n' \
  "$name" "$sha" "$started" "$finished" > "$BACKUP_DIR_PRIMARY/$name.manifest.json"

# Second site : copie puis vérification d'intégrité (contrôles équivalents, REQ-M0-045).
cp "$BACKUP_DIR_PRIMARY/$name" "$BACKUP_DIR_PRIMARY/$name.sha256" "$BACKUP_DIR_PRIMARY/$name.manifest.json" "$BACKUP_DIR_SECONDARY/"
(cd "$BACKUP_DIR_SECONDARY" && sha256sum --check --status "$name.sha256") || { echo "copie du second site corrompue" >&2; exit 3; }

echo "$BACKUP_DIR_PRIMARY/$name"
