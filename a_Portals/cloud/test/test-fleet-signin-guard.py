#!/usr/bin/env python3
"""#2373: one GitHub OAuth app for the fleet, reached only through the auth broker.

Fails when a tracked file holds a GitHub OAuth client id other than fleet-signin (or the gh CLI's public
client), or when a web page writes a GitHub token to localStorage or runs GitHub's authorize redirect itself.

  test-fleet-signin-guard.py [web:<repo>]... [<repo>]...   web: roots also get the page rules
Without arguments: this repo, as a web root. Mutants run first: a guard that cannot go red is a failure.
"""
import pathlib, re, subprocess, sys, tempfile

FLEET_SIGNIN = "Ov23li1WLY8SoctMF2hp"
GH_CLI = "178c6fc778ccc68e1d6a"
APP_ID = re.compile(r"Ov23[A-Za-z0-9]{16}(?![A-Za-z0-9])")
HEX_ID = re.compile(r"""GITHUB_CLIENT_ID['"]?\s*[:=]\s*['"`]?([0-9a-f]{20})(?![0-9a-f])""")
FAKE = ("FAKE", "PLANTED")          # a fixture id that says it is not real
PAGE_EXT = {".html", ".js", ".mjs", ".ts", ".svelte", ".vue", ".jsx", ".tsx"}
PAGE_RULES = [
    ("writes a GitHub token to localStorage",
     re.compile(r"""localStorage\s*(?:\.\s*setItem\s*\(\s*['"`]github_(?:access_)?token|\.\s*github_(?:access_)?token\s*=[^=]|\[\s*['"`]github_(?:access_)?token['"`]\s*\]\s*=[^=])""")),
    ("runs its own GitHub OAuth redirect", re.compile(r"github\.com/login/oauth/authorize")),
]


def findings(rel, text, web):
    out = []
    for n, line in enumerate(text.split("\n"), 1):
        for i in APP_ID.findall(line) + HEX_ID.findall(line):
            if i not in (FLEET_SIGNIN, GH_CLI) and not any(f in i for f in FAKE):
                out.append("%s:%d GitHub OAuth client id %s..." % (rel, n, i[:10]))
        # a browser test may seed the old keys to prove they get cleared: in a test/ folder and marked fake
        seeded = "/test/" in "/" + rel and any(f in line for f in FAKE)
        if web and not seeded and pathlib.PurePath(rel).suffix in PAGE_EXT:
            out += ["%s:%d %s" % (rel, n, why) for why, rx in PAGE_RULES if rx.search(line)]
    return out


def scan(root, web):
    root = pathlib.Path(root)
    files = subprocess.run(["git", "-C", str(root), "ls-files", "-z"], check=True, capture_output=True).stdout.decode().split("\0")
    out, seen = [], 0
    for rel in filter(None, files):
        p = root / rel
        if "z_archive" in rel.lower() or p.is_symlink() or not p.is_file():
            continue
        data = p.read_bytes()
        if b"\0" in data[:8000]:
            continue
        seen += 1
        out += findings("%s/%s" % (root.resolve().name, rel), data.decode("utf-8", "replace"), web)
    if not seen:
        raise SystemExit("FAIL: nothing scanned in %s" % root)
    return out


def mutants():
    old = "Ov23li" + "Og9JhezyYUCHmS"[:14]
    cases = [
        ("the deleted app's id comes back", "a.html", "const GITHUB_CLIENT_ID = '%s';" % old, True),
        ("another app id in a test fixture", "t.sh", "'client_id':'Ov23li%s'" % ("x" * 14), True),
        ("a classic 20-hex client id", "a.env", "GITHUB_CLIENT_ID=%s" % ("ab" * 10), True),
        ("a localStorage token write", "a.js", "localStorage.setItem('github_" + "token', t);", True),
        ("a property token write", "a.ts", "localStorage.github_" + "access_token = t;", True),
        ("a direct authorize redirect", "a.svelte", "location = 'https://github.com/login/" + "oauth/authorize?x'", True),
        ("fleet-signin", "a.json", '"client_id": "%s"' % FLEET_SIGNIN, False),
        ("the gh CLI client", "a.env", "GITHUB_CLIENT_ID=%s" % GH_CLI, False),
        ("a fixture marked fake", "t.sh", "Ov23liPLANTEDCLIENT0", False),
        ("a fake seed outside a test folder", "a.js", "localStorage.setItem('github_" + "token', 'FAKE');", True),
        ("the migration removing the old keys", "a.js", "localStorage.removeItem('github_token');", False),
    ]
    for why, name, line, red in cases:
        with tempfile.TemporaryDirectory() as d:
            (pathlib.Path(d) / name).write_text(line + "\n")
            subprocess.run(["git", "-C", d, "init", "-q"], check=True)
            subprocess.run(["git", "-C", d, "add", name], check=True)
            if bool(scan(d, True)) != red:
                raise SystemExit("FAIL mutant: %s should be %s" % (why, "red" if red else "green"))
            print("ok: mutant %s goes %s" % (why, "RED" if red else "green"))


def main(args):
    mutants()
    args = args or ["web:" + str(pathlib.Path(__file__).resolve().parents[3])]
    bad = []
    for a in args:
        web = a.startswith("web:")
        bad += scan(a[4:] if web else a, web)
        print("scanned %s%s" % (a, " (page rules)" if web else ""))
    for b in bad:
        print("FAIL: " + b)
    print("%s: %d finding(s)" % ("FAIL" if bad else "PASS", len(bad)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
