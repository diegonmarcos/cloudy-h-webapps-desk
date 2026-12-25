#!/usr/bin/env python3
"""webapp-manifest.py (#2359): the published manifest and offline worker of one web app, written into its unzipped dist.

  webapp-manifest.py <app-dir> <app-id> <version> <commit> <published-at>

<app-dir>/webapp-manifest.json: {id, version, commit, published_at, files: [{path, size}]} (every file of the build). <app-dir>/c3-sw.js:
scripts/c3-sw.js for this app and commit; index.html registers it, unless the build already registers a worker of its own (then only
the manifest is written, and the app is fetched into its cache by the SuperApp).
"""
import json
import os
import sys

OWN = ("webapp-manifest.json", "c3-sw.js")
REGISTER = ("<script>if('serviceWorker' in navigator)navigator.serviceWorker.register('c3-sw.js',{updateViaCache:'none'})"
            ".catch(function(){})</script>")


def write(app_dir, app, version, commit, published_at):
    index = os.path.join(app_dir, "index.html")
    with open(index, encoding="utf-8") as f:
        html = f.read()
    if "serviceWorker" not in html:
        at = html.lower().find("</head>")
        html = html[:at] + REGISTER + html[at:] if at >= 0 else REGISTER + html
        with open(index, "w", encoding="utf-8") as f:
            f.write(html)
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "c3-sw.js"), encoding="utf-8") as f:
            sw = f.read().replace("__APP__", app).replace("__COMMIT__", commit)
        with open(os.path.join(app_dir, "c3-sw.js"), "w", encoding="utf-8") as f:
            f.write(sw)
    files = []
    for d, _, names in os.walk(app_dir):
        for n in names:
            path = os.path.relpath(os.path.join(d, n), app_dir).replace(os.sep, "/")
            if path not in OWN:
                files.append({"path": path, "size": os.path.getsize(os.path.join(d, n))})
    manifest = {"id": app, "version": version or commit[:8], "commit": commit, "published_at": published_at,
                "files": sorted(files, key=lambda x: x["path"])}
    with open(os.path.join(app_dir, "webapp-manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, separators=(",", ":"))
    return manifest


if __name__ == "__main__":
    if len(sys.argv) != 6:
        print(__doc__)
        sys.exit(2)
    m = write(*sys.argv[1:])
    print("webapp-manifest: %s@%s, %d file(s)" % (m["id"], m["commit"][:8], len(m["files"])))
