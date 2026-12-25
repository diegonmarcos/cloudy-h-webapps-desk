#!/usr/bin/env bash
# #2359 webapp-manifest.py on a fixture dist: sizes, the registered worker, and a build with its own worker left alone.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/a/x" "$tmp/b"
printf '<html><head></head><body></body></html>' > "$tmp/a/index.html"
printf '12345' > "$tmp/a/x/app.wasm"
printf '<script>navigator.serviceWorker.register("own.js")</script>' > "$tmp/b/index.html"
python3 -I "$here/webapp-manifest.py" "$tmp/a" cloud-x "" abcdef0123456789 2026-12-25T00:00:00Z
python3 -I "$here/webapp-manifest.py" "$tmp/b" cloud-y 1.0 fedcba9876543210 2026-12-25T00:00:00Z
jq -e '.id == "cloud-x" and .version == "abcdef01" and ([.files[].path] == ["index.html","x/app.wasm"]) and (.files[1].size == 5)' "$tmp/a/webapp-manifest.json" >/dev/null
jq -e --argjson n "$(wc -c < "$tmp/a/index.html")" '.files[0].size == $n' "$tmp/a/webapp-manifest.json" >/dev/null
grep -qF "register('c3-sw.js'" "$tmp/a/index.html"
grep -qF "const COMMIT = 'abcdef0123456789';" "$tmp/a/c3-sw.js"
[ ! -e "$tmp/b/c3-sw.js" ] && [ -f "$tmp/b/webapp-manifest.json" ]
echo "test-webapp-manifest: PASS"
