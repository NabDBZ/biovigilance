#!/usr/bin/env bash
# Rejoue les démonstrations D2 à D8 (suites exécutables) ; D1 se rejoue par `pnpm dev:all` puis
# `node tools/dev/demo/d1-walkthrough.cjs` (voir docs/demos/D1/README.md).
# Prérequis : `bash tools/dev/services.sh`, `pnpm install`, `pnpm build`. Données 100 % synthétiques.
set -u
export REDIS_URL="${REDIS_URL:-redis://localhost:6379}"
export TEST_DATABASE_URL="${TEST_DATABASE_URL:-postgresql://biovigil:biovigil@localhost:5432/biovigil}"
export DATABASE_URL="${DATABASE_URL:-$TEST_DATABASE_URL}"
cd "$(dirname "$0")/../../.." || exit 2
rc=0
run() { echo "== $1"; shift; "$@" 2>&1 | grep -E "Test Files|Tests |FAIL|Barrière|matrice" ; [ "${PIPESTATUS[0]}" -eq 0 ] || rc=1; }
api() { (cd apps/api && npx vitest run "$@"); }
run "D2 cas grave E2B de bout en bout" api tests/acceptance/m1/d2-bout-en-bout.acceptance.test.ts tests/acceptance/m1/d2-pile-reelle.acceptance.test.ts
run "D3-D5 rappel, vol de stupéfiant, RSA (pile réelle)" api tests/acceptance/m4/d3-d5-pile-reelle.acceptance.test.ts tests/acceptance/m4/d3-m6.acceptance.test.ts
run "D6 homologations, glissement de jalon, VAN, rapport mensuel" api tests/acceptance/m5/homologations.acceptance.test.ts
run "D7 matrice de traçabilité et barrière" pnpm --filter @biovigil/tools-traceability gate
run "D7 validation (barrière de déploiement M7)" api tests/acceptance/m7/validation.acceptance.test.ts tests/acceptance/m0/tracabilite.acceptance.test.ts
run "D8 tableau de bord M8" api tests/acceptance/m8
exit $rc
