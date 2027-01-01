"""Fails when this fork changes an upstream file that loom/PATCHES.md does not list.

python loom/scripts/check_upstream.py <upstream ref>     for example v1.116.0 or upstream/main
"""

import re
import subprocess
import sys
from pathlib import Path
from typing import Final

ROOT: Final = Path(__file__).resolve().parents[2]


def git(*args: str) -> str:
    return subprocess.run(("git", *args), cwd=ROOT, check=True, capture_output=True, text=True).stdout


def listed_patches(text: str) -> frozenset[str]:
    return frozenset(re.findall(r"^\| `([^`]+)` \|", text, flags=re.MULTILINE))


def main(upstream: str) -> int:
    base: Final = git("merge-base", upstream, "HEAD").strip()
    changed: Final = frozenset(path for path in git("diff", "--name-only", base, "HEAD").splitlines() if path)
    outside: Final = frozenset(path for path in changed if not path.startswith("loom/"))
    listed: Final = listed_patches((ROOT / "loom/PATCHES.md").read_text(encoding="utf-8"))
    for path in sorted(outside - listed):
        print(f"{path} differs from upstream but is not listed in loom/PATCHES.md")
    for path in sorted(listed - outside):
        print(f"{path} is listed in loom/PATCHES.md but does not differ from upstream")
    return 1 if outside != listed else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
