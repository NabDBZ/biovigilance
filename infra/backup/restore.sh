#!/usr/bin/env bash
# Restauration complète d'une sauvegarde BioVigil dans une base ISOLÉE (M0-52 ; REQ-M0-045).
#
# Usage : restore.sh <archive.dump.enc> <nom_de_base_cible>
# Variables : ADMIN_DATABASE_URL (connexion pouvant créer la base cible), BACKUP_PASSPHRASE_FILE.
# Refuse de restaurer sur une base existante ou sur une base dont le nom ne commence pas par
# « biovigil_restore_ » (jamais sur la production). Sortie : URL de la base restaurée.
set -euo pipefail
# Client PostgreSQL de même version majeure que le serveur (ex. /usr/lib/postgresql/16/bin).
if [ -n "${PG_BIN:-}" ]; then PATH="$PG_BIN:$PATH"; fi

archive="${1:?archive requise}"
target="${2:?nom de base cible requis}"
: "${ADMIN_DATABASE_URL:?ADMIN_DATABASE_URL requis}"
: "${BACKUP_PASSPHRASE_FILE:?BACKUP_PASSPHRASE_FILE requis}"

case "$target" in
  biovigil_restore_[a-z0-9_]*) ;;
  *) echo "nom de base refusé (préfixe biovigil_restore_ exigé)" >&2; exit 2 ;;
esac

# Intégrité de l'archive avant tout.
(cd "$(dirname "$archive")" && sha256sum --check --status "$(basename "$archive").sha256") \
  || { echo "hachage de l'archive invalide" >&2; exit 3; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
umask 077
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$BACKUP_PASSPHRASE_FILE" \
  -in "$archive" -out "$tmp/dump"

psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "CREATE DATABASE \"$target\""
restored="$(node -e 'const u=new URL(process.argv[1]);u.pathname="/"+process.argv[2];process.stdout.write(u.toString())' "$ADMIN_DATABASE_URL" "$target")"
# Restauration via un script SQL : on retire les paramètres de session que le serveur cible ne
# connaît pas (ex. transaction_timeout, émis par des clients pg_dump plus récents que le serveur).
pg_restore --no-owner --no-privileges --file=- "$tmp/dump" \
  | grep -v -E '^SET transaction_timeout' \
  | psql "$restored" -v ON_ERROR_STOP=1 -q --single-transaction >/dev/null
echo "$restored"
