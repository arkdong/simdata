"""Makes the file of the page that looks inside a fork: every freeze of a recorded family, with what was asked and answered around it.

    python3 demo/inside.py families/large > inside.json

An answer is written as [who, when, from where]. The exchange, which asks once a step what changes in the world, is "world".
"""

import json
import sys
from pathlib import Path


def freezes(family: Path) -> list[dict]:
    told: dict[tuple[str, int], list] = {}  # the first answer that everyone was given in a step
    all_told: dict[tuple[str, int], list[str]] = {}  # where each answer of a step came from
    copies: dict[str, dict] = {}
    found: dict[tuple[str, int], dict] = {}
    asked = 0  # what the model had been asked, and is on record
    for line in (family / "events.jsonl").open():
        event = json.loads(line)
        kind, name = event["kind"], event.get("branch", "")
        if name.startswith("again-"):
            continue
        at = event["at"]
        if kind == "told":
            asked += event["source"] == "model"
            all_told.setdefault((name, event["step"]), []).append(event["source"])
            if event["n"] == 0:
                told.setdefault((name, event["step"]), []).append([event["who"], at, event["source"]])
        elif kind == "minute":
            told.setdefault((name, event["step"]), []).append(["world", at, "change" if event["change"] else "nothing"])
        elif kind == "frozen":
            found[name, event["step"]] = {"world": name, "step": event["step"], "at": at, "took": event["seconds"], "record": asked}
        elif kind == "copies":
            copies[name] = {"name": name, "from": at}
        elif kind == "runs":
            copies[name]["runs"] = at
        elif kind == "forgotten":
            found[name, event["step"]]["gone"] = at
    for (name, step), freeze in found.items():
        prefix = "" if name == "as-it-was" else f"{name}."
        made = [copy for copy in copies.values() if copy["name"].startswith(prefix) and "." not in copy["name"][len(prefix) :]]
        # A world's forks at this freeze are those whose first answers belong to its step.
        freeze["forks"] = [
            copy | {"told": told[copy["name"], step]} for copy in made if min(at for who, at in told if who == copy["name"]) == step
        ]
        freeze["told"] = told[name, step]
        after = [source for one in [name, *[fork["name"] for fork in freeze["forks"]]] for source in all_told.get((one, step + 1), [])]
        freeze["next"] = [sum(source != "change" for source in after), after.count("model")]
    return list(found.values())


if __name__ == "__main__":
    json.dump(freezes(Path(sys.argv[1])), sys.stdout, separators=(",", ":"))
