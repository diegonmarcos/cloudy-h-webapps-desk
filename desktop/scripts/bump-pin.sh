#!/bin/sh
# bump-pin.sh (#2439) — write cloudy-h-webapps-mob main's commit into cloudy-ui.pin. test.yml runs it on a dispatched bump and
# commits the pin only after every test passed. MOB_URL is overridden by test-bump-pin.sh.
set -eu
cd "$(dirname "$0")/.."
sha=$(git ls-remote "${MOB_URL:-https://github.com/diegonmarcos/cloudy-h-webapps-mob.git}" refs/heads/main | cut -f1)
[ "${#sha}" = 40 ] || { echo "FAIL could not resolve cloudy-h-webapps-mob main" >&2; exit 1; }
echo "$sha" > cloudy-ui.pin
echo "cloudy-ui.pin -> $sha"
