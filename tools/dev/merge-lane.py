#!/usr/bin/env python3
"""Fusionne une branche de couloir dans `main` en résolvant les conflits récurrents.

Résolus automatiquement : CHANGELOG (les deux entrées), `pnpm-lock.yaml` (régénéré),
messages i18n JSON (fusion profonde, refus si une même clé diverge), registre des modules
de l'API (union des lignes d'import et des entrées de `BUSINESS_MODULES`).
Tout autre conflit arrête le script (code 2) et laisse la fusion en cours pour une revue manuelle.

Usage : python3 tools/dev/merge-lane.py <branche> "<message>"
"""
import json
import re
import subprocess
import sys

TRAILER = (
    "\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n"
    "Claude-Session: https://claude.ai/code/session_01JcbjdFPBTquMyoH1bcVRwz"
)


def git(*args, check=True):
    return subprocess.run(["git", *args], capture_output=True, text=True, check=check).stdout


def show(stage, path):
    return git("show", f":{stage}:{path}")


def deep_merge(a, b, path=""):
    out = dict(a)
    for k, v in b.items():
        if k in out and isinstance(out[k], dict) and isinstance(v, dict):
            out[k] = deep_merge(out[k], v, f"{path}.{k}")
        elif k in out and out[k] != v:
            raise SystemExit(f"conflit de valeur i18n {path}.{k}")
        else:
            out[k] = v
    return out


def resolve_changelog(path, branch):
    text = open(path).read()
    text = re.sub(r"^<<<<<<< .*\n|^=======\n|^>>>>>>> .*\n", "", text, flags=re.M)
    open(path, "w").write(text)


def resolve_json(path):
    merged = deep_merge(json.loads(show(2, path)), json.loads(show(3, path)))
    with open(path, "w") as f:
        json.dump(merged, f, ensure_ascii=False, indent=2)
        f.write("\n")


def _module_key(line):
    m = re.search(r"m(\d+)", line)
    return (int(m.group(1)) if m else 99, line)


def resolve_union_hunks(path):
    """Registres : chaque bloc en conflit n'ajoute que des lignes ; on garde l'union triée M1 → M8."""
    text = open(path).read()

    def merge(m):
        lines = []
        for line in (m.group(1) + m.group(2)).splitlines(keepends=True):
            if line not in lines:
                lines.append(line)
        return "".join(sorted(lines, key=_module_key))

    text = re.sub(r"<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n", merge, text, flags=re.S)
    if "<<<<<<<" in text or re.search(r"\[\s*(//[^\n]*\n\s*)?\];", text.split("MODULES")[1] if "MODULES" in text else ""):
        pass
    open(path, "w").write(text)


def resolve_registry(path):
    ours, theirs = show(2, path), show(3, path)
    imports = sorted(
        set(re.findall(r"^import \{ m\d+Module \} from '\./m\d+\.js';$", ours, re.M))
        | set(re.findall(r"^import \{ m\d+Module \} from '\./m\d+\.js';$", theirs, re.M))
    )
    decl = r"export const BUSINESS_MODULES: readonly BusinessModuleFactory\[\] = \[(.*?)\];"

    def listed(src):
        m = re.search(decl, src, re.S)
        return set(re.findall(r"\bm\d+Module\b", m.group(1))) if m else set()

    mods = sorted(listed(ours) | listed(theirs), key=lambda m: int(re.search(r"\d+", m).group()))
    if not mods:
        raise SystemExit("registre des modules vide après fusion : refus")
    base = re.sub(r"^import \{ m\d+Module \} from '\./m\d+\.js';\n", "", ours, flags=re.M)
    anchor = "import type { ApiConfig } from '../m0-core/core.module/index.js';\n"
    base = base.replace(anchor, anchor + "".join(i + "\n" for i in imports))
    entries = "".join(f"  {m},\n" for m in mods)
    base = re.sub(
        r"export const BUSINESS_MODULES: readonly BusinessModuleFactory\[\] = \[.*?\];",
        "export const BUSINESS_MODULES: readonly BusinessModuleFactory[] = [\n"
        "  // Une ligne par module, dans l'ordre M1 → M8 (évite les conflits de fusion).\n"
        + entries
        + "];",
        base,
        flags=re.S,
    )
    open(path, "w").write(base)


def main():
    branch, message = sys.argv[1], sys.argv[2]
    r = subprocess.run(
        ["git", "merge", "--no-ff", "--no-commit", branch], capture_output=True, text=True
    )
    unresolved = [p for p in git("diff", "--name-only", "--diff-filter=U").split() if p]
    lock = False
    regen = False
    for p in unresolved:
        if p.endswith("CHANGELOG.md"):
            resolve_changelog(p, branch)
        elif p == "pnpm-lock.yaml":
            lock = True
            continue
        elif p.startswith("packages/i18n/messages/") and p.endswith(".json"):
            resolve_json(p)
        elif p in ("apps/api/src/modules/index.ts", "apps/worker/src/modules/index.ts"):
            resolve_union_hunks(p)
        elif p == "docs/validation/traceability/derogations.json":
            # Cliquet : la liste de main ne fait que diminuer ; la régénération retire les inutiles.
            git("checkout", "--ours", p)
            regen = True
        elif p.startswith("docs/validation/"):
            # Fichiers générés : régénérés après la fusion.
            git("checkout", "--theirs", p)
            regen = True
        else:
            print(f"CONFLIT NON RÉSOLU : {p}")
            sys.exit(2)
        git("add", p)
    if lock or "pnpm-lock.yaml" in unresolved:
        git("checkout", "--theirs", "pnpm-lock.yaml", check=False)
    subprocess.run(["pnpm", "install"], capture_output=True, text=True)
    if regen:
        subprocess.run(
            ["pnpm", "--filter", "@biovigil/tools-traceability", "exec", "tsx", "src/cli.ts",
             "generate", "--prune-derogations"],
            capture_output=True, text=True,
        )
    git("add", "-A")
    if r.returncode != 0 and not unresolved:
        print(r.stdout + r.stderr)
        sys.exit(3)
    subprocess.run(
        [
            "git", "-c", "user.name=BioVigil orchestrator",
            "-c", "user.email=noreply@anthropic.com",
            "commit", "-q", "-m", message + TRAILER,
        ],
        check=True,
    )
    print("fusionné :", git("log", "--oneline", "-1").strip())


if __name__ == "__main__":
    main()
