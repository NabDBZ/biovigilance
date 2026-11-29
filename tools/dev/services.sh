#!/usr/bin/env bash
# Démarre PostgreSQL 16 et Redis locaux s'ils sont arrêtés (conteneur de développement sans Docker).
# Idempotent. Usage : bash tools/dev/services.sh
set -euo pipefail
if command -v pg_lsclusters >/dev/null && pg_lsclusters | awk 'NR>1 && $1=="16" && $4!="online"{exit 1}'; then
  :
else
  pg_ctlcluster 16 main start || true
fi
redis-cli ping >/dev/null 2>&1 || redis-server --daemonize yes >/dev/null
pg_lsclusters | tail -n +2
redis-cli ping
