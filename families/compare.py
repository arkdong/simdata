"""Says what the changes in a grown family did to the last price, from pairs of histories that differ in one change only.

    python families/compare.py families/large                  # every change
    python families/compare.py families/large register-0940    # one of them, by what had been changed before it

pairs.py draws the same pairs. The changes that only ask a model once more show how far chance alone moves the price.
"""

import json
import sys
from pathlib import Path
from statistics import mean


def pairs(family: Path) -> dict[str, list[tuple[int, tuple[str, ...]]]]:
    """For every change, how much higher each history with it closes than its twin without it, and what had been changed before."""
    last = {}  # the last price of every history, by the changes that made it
    steps = {}  # when each change is made
    for history in json.loads((family / "manifest.json").read_text())["histories"]:
        changes = tuple(history["name"].split(".")) if "parent" in history else ()
        last[changes] = json.loads((family / history["name"] / "feed.jsonl").read_text().splitlines()[-1])["last"]
        if changes:
            steps[changes[-1]] = history["change"]["step"]
    found: dict[str, list[tuple[int, tuple[str, ...]]]] = {change: [] for change in sorted(steps, key=lambda change: steps[change])}
    for changes, price in last.items():
        for at, change in enumerate(changes):
            before, after = changes[:at], changes[at + 1 :]
            found[change].append((price - last[before + after], before))
    return found


if __name__ == "__main__":
    family, *wanted = sys.argv[1:]
    rows: dict[str, list[int]] = {}
    if wanted:
        print(f"How much higher a history closes with {wanted[0]} than without, in cents, by what had been changed before")
        for cents, before in sorted(pairs(Path(family))[wanted[0]], key=lambda pair: len(pair[1])):
            rows.setdefault(" and ".join(before) or "nothing", []).append(cents)
    else:
        print("How much higher a history closes with a change than without, in cents")
        rows = {change: [cents for cents, _ in found] for change, found in pairs(Path(family)).items()}
    print("pairs  average  lowest  highest")
    for name, cents in rows.items():
        print(f"{len(cents):5}  {mean(cents):+7.1f}  {min(cents):+6}  {max(cents):+7}  {name}")
