"""Puts the runs back as they were on the server, and checks every file.

    python3 restore.py DIRECTORY
"""

import hashlib
import json
import shutil
import sys
import tarfile
from pathlib import Path

here = Path(__file__).parent
to = Path(sys.argv[1])

shutil.copytree(here / "runs", to)
for packed in to.glob("*/calls.tar.xz"):
    with tarfile.open(packed) as calls:
        calls.extractall(packed.parent, filter="data")
    packed.unlink()
for repeat, first in json.loads((here / "repeats.json").read_text()).items():
    for file in list((to / first).rglob("*")):
        there = to / repeat / file.relative_to(to / first)
        if file.is_file() and not there.exists():
            there.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(file, there)

expected = dict(reversed(line.split("  ", 1)) for line in (here / "SHA256SUMS").read_text().splitlines())
found = {file.relative_to(to).as_posix(): hashlib.sha256(file.read_bytes()).hexdigest() for file in to.rglob("*") if file.is_file()}
wrong = sorted(name for name in expected | found if expected.get(name) != found.get(name))
print(f"{len(expected)} files expected, {len(found)} found, {len(wrong)} not as they were")
if wrong:
    sys.exit("\n".join(wrong))
