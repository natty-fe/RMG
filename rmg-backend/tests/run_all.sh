#!/usr/bin/env bash
# Builds a throwaway Odoo, installs Gebeta with the demo branch and runs every end-to-end check.
#   bash rmg-backend/tests/run_all.sh          fresh database, all checks, then removes it
#   KEEP=1 bash rmg-backend/tests/run_all.sh   leaves it running on http://127.0.0.1:8169
set -u
cd "$(dirname "$0")/.."
stack="docker compose -f tests/stack/docker-compose.yml"
shell="odoo shell -d gebeta --no-http"
export MSYS_NO_PATHCONV=1
url=http://127.0.0.1:8169

ready() {
  for _ in $(seq 1 60); do
    curl -sf -o /dev/null "$url/gebeta/health" && return 0
    sleep 2
  done
  return 1
}

$stack down -v --remove-orphans >/dev/null 2>&1
$stack up -d db
for _ in $(seq 1 60); do
  $stack exec -T db pg_isready -h 127.0.0.1 -U odoo -q && break
  sleep 1
done
$stack run --rm odoo -- -d gebeta -i base --without-demo=all --stop-after-init --no-http || exit 1
$stack run --rm -T -e ODOO_ADMIN_PASSWORD=test-only -e GEBETA_DEMO=1 odoo $shell < setup.py || exit 1
$stack run --rm -T odoo $shell < tests/stack/second_branch.py || exit 1
$stack run --rm -T -e THROTTLE_OFF=1 odoo $shell < tests/stack/throttle.py || exit 1
$stack up -d odoo
ready || { echo "Odoo did not start"; $stack logs --tail 40 odoo; exit 1; }

failed=0
for check in api service fiscal shift mistake stock extras purchase report guest branch platform people barista; do
  echo "=== ${check}"
  python "tests/${check}_check.py" "$url" || failed=1
done

$stack run --rm -T odoo $shell < tests/stack/throttle.py >/dev/null 2>&1
$stack restart odoo >/dev/null 2>&1
ready
echo "=== throttle"
python tests/throttle_check.py "$url" || failed=1

[ -n "${KEEP:-}" ] || $stack down -v >/dev/null 2>&1
[ "$failed" = 0 ] && echo "ALL BACKEND CHECKS PASSED" || echo "SOME BACKEND CHECKS FAILED"
exit $failed
