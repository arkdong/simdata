"""Says what the changes in a grown family did to the last price, from pairs of histories that differ in one change only.

    python families/compare.py families/large                  # every change
    python families/compare.py families/large register-0940    # one of them, by what had been changed before it

The changes that only ask a model once more show how far chance alone moves the price.
"""

import json
import sys
from pathlib import Path
from statistics import mean

family, *wanted = sys.argv[1:]
last: dict[tuple[str, ...], int] = {}  # the last price of every history, by the changes that made it
steps: dict[str, int] = {}  # when each change is made
for history in json.loads(Path(family, "manifest.json").read_text())["histories"]:
    changes = tuple(history["name"].split(".")) if "parent" in history else ()
    last[changes] = json.loads(Path(family, history["name"], "feed.jsonl").read_text().splitlines()[-1])["last"]
    if changes:
        steps[changes[-1]] = history["change"]["step"]


def apart(change: str) -> dict[tuple[str, ...], list[int]]:
    """How much higher each history with the change closes than its twin without it, by the changes before it."""
    found: dict[tuple[str, ...], list[int]] = {}
    for changes, price in sorted(last.items(), key=lambda one: (len(one[0]), one[0])):
        if change in changes:
            at = changes.index(change)
            before, after = changes[:at], changes[at + 1 :]
            found.setdefault(before, []).append(price - last[before + after])
    return found


if wanted:
    rows = {" and ".join(before) or "nothing": pairs for before, pairs in apart(wanted[0]).items()}
    print(f"How much higher a history closes with {wanted[0]} than without, in cents, by what had been changed before")
else:
    rows = {change: sum(apart(change).values(), []) for change in sorted(steps, key=lambda change: steps[change])}
    print("How much higher a history closes with a change than without, in cents")
print("pairs  average  lowest  highest")
for name, pairs in rows.items():
    print(f"{len(pairs):5}  {mean(pairs):+7.1f}  {min(pairs):+6}  {max(pairs):+7}  {name}")
