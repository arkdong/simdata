"""Checks what the README says about the two recorded families, from the files in this repository alone.

    python3 families/verify.py

Needs no server, no key and no package. It ends with an error if anything does not hold.

"files" is worked out here, from the histories themselves. "run" is what a run on Virtax wrote down: the sum of
every world's questions, answers and files is in events.jsonl, and is compared here. The questions of
every single world are not in the repository, so only a new run can make those sums again.
"""

import hashlib
import json
import lzma
import sys
from pathlib import Path
from statistics import quantiles

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from compare import pairs  # noqa: E402

from simdata.world import pack  # noqa: E402

FILES = ["feed.jsonl", "truth.jsonl"]
OPEN = 9 * 60 + 30  # step 0, in minutes of the day
ROOT = "as-it-was"
FAILED = []


def says(basis: str, what: str, held: int, of: int) -> None:
    if held != of or not of:
        FAILED.append(what)
    print(f"  {'ok  ' if held == of and of else 'FAIL'} {held:>6,} of {of:<6,} {basis:5}  {what}")


def lines(file: Path, before: str) -> list[str]:
    return [line for line in file.read_text().splitlines() if json.loads(line)["time"] < before]


def verify(family: Path, expected: dict) -> None:
    manifest = json.loads((family / "manifest.json").read_text())
    histories = {history["name"]: history for history in manifest["histories"]}
    print(f"\n{family.name}: {len(histories)} histories, answered by {', '.join(manifest['made of']['answered by'])}")
    says("files", "histories are here", len(histories), expected["histories"])

    sums = [
        hashlib.sha256((family / name / file).read_bytes()).hexdigest() == history["sha256"][file]
        for name, history in histories.items()
        for file in FILES
    ]
    says("files", "feeds and answer keys have the checksum in the manifest", sum(sums), len(sums))

    world = hashlib.sha256(pack(HERE.parent / "worlds" / "morrow")).hexdigest()
    says("files", "worlds/morrow is the world that the family was grown from", world == manifest["made of"]["world"], 1)

    shared = []
    for name, history in histories.items():
        if "parent" in history:
            minute = OPEN + history["change"]["step"]
            frozen = f"{minute // 60:02}:{minute % 60:02}"
            shared.append(all(lines(family / name / file, frozen) == lines(family / history["parent"] / file, frozen) for file in FILES))
    says("files", "histories equal their parent in every line before the freeze", sum(shared), len(shared))

    feeds = {history["sha256"]["feed.jsonl"] for history in histories.values()}
    says("files", "different public feeds; only the answer keys tell the other histories apart", len(feeds), expected["feeds"])

    answers = lzma.decompress((family / "answers.jsonl.xz").read_bytes()).splitlines()
    says("files", "model answers are on record", len(answers), expected["answers"])

    events = map(json.loads, (family / "events.jsonl").read_text().splitlines())
    ends = {event["branch"]: event["sum"] for event in events if event["kind"] == "ends"}
    worlds = {name: sum for name, sum in ends.items() if not name.startswith("again-")}
    copies = [name for name in worlds if name.split(".")[-1].startswith("unchanged-at-")]
    same = [worlds[name] == worlds[name.rpartition(".")[0] or ROOT] for name in copies]
    says("run", "unchanged copies ended exactly like the machine they were copied from", sum(same), expected["freezes"])
    again = [sum == worlds[name.removeprefix("again-")] for name, sum in ends.items() if name.startswith("again-")]
    says("run", "worlds run again from the beginning, without a copy, came out the same", sum(again), len(again))

    rerun = family / "rerun.json"
    if rerun.exists():
        for what, held in json.loads(rerun.read_text())["proofs"].items():
            says("run", f"in the later run from the record: {what}", *map(int, held.split(" of ")))


def finding(family: Path) -> None:
    """The port's own count moves the price by more than chance only where the feed had lost ships."""
    found = pairs(family)
    chance = [cents for change in ("another-story", "other-replies") for cents, _ in found[change]]
    most = quantiles(chance, n=20)[-1]
    counted = [(cents, before) for change in found if change.startswith("register") for cents, before in found[change]]
    above = [before for cents, before in counted if cents > most]
    says("files", f"times the port's count lifts the price by more than chance does ({most:.0f} cents)", len(above), 18)
    says("files", "of those had a feed that had lost ships", sum("lost-records" in before for before in above), len(above))


if __name__ == "__main__":
    verify(HERE / "small", {"histories": 12, "feeds": 10, "answers": 336, "freezes": 4})
    verify(HERE / "large", {"histories": 192, "feeds": 154, "answers": 2621, "freezes": 178})
    finding(HERE / "large")
    print()
    if FAILED:
        sys.exit(f"{len(FAILED)} of these do not hold.")
    print("All of it holds.")
