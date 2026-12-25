#!/bin/sh
# test-bump-pin.sh (#2439) — against a throwaway mob repo. Mutant: a packages/cloudy-ui change with no bump must turn
# check-pin.sh red; bump-pin.sh must turn it green again.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
mob=$t/mob desk=$t/desk src=$t/desk/.vendor/cloudy-h-webapps-mob
change() { echo "$1" > "$mob/packages/cloudy-ui/x"; git -C "$mob" add packages/cloudy-ui/x; git -C "$mob" -c user.name=t -c user.email=t@t commit -q -m "$1"; }
git init -q -b main "$mob"; mkdir -p "$mob/packages/cloudy-ui"; change one
mkdir -p "$desk/scripts" "$desk/.vendor"; cp "$here/check-pin.sh" "$here/bump-pin.sh" "$desk/scripts/"
git -C "$mob" rev-parse HEAD > "$desk/cloudy-ui.pin"
git clone -q "$mob" "$src"
sh "$desk/scripts/check-pin.sh" >/dev/null
change two
if sh "$desk/scripts/check-pin.sh" >/dev/null 2>&1; then echo "FAIL mutant: mob change without a bump stayed green" >&2; exit 1; fi
MOB_URL=$mob sh "$desk/scripts/bump-pin.sh" >/dev/null
sh "$desk/scripts/check-pin.sh" >/dev/null
echo "ok: a mob packages/cloudy-ui change is red without a bump and green after it"
