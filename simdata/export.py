"""Writes a grown family down: a directory for every history, and a manifest that says how they are related."""

import hashlib
import json
from pathlib import Path

from .family import CHECK
from .grow import Grower, History
from .proofs import reached


def lines(rows: list[dict]) -> bytes:
    return "".join(json.dumps(row) + "\n" for row in rows).encode()


def files(history: History) -> dict[str, bytes]:
    return history.files | {"calls.jsonl": lines(history.asked)}


def described(history: History, histories: dict[str, History]) -> dict:
    sums = {name: hashlib.sha256(content).hexdigest() for name, content in files(history).items()}
    if history.parent is None:
        return {"name": history.name, "sha256": sums}
    change = history.changes[-1].described()
    seen = reached(history, histories[history.parent])
    return {"name": history.name, "parent": history.parent, "change": change, "reached": seen, "sha256": sums}


def manifest(grower: Grower, made_of: dict) -> dict:
    """What the family is, the same for the same answers. Unchanged copies are proofs and not histories."""
    kept = [history for _, history in sorted(grower.histories.items()) if not history.changes or history.changes[-1].name != CHECK]
    return {
        "family": grower.family.name,
        "made of": made_of,
        "histories": [described(history, grower.histories) for history in kept],
    }


def write(out: Path, grower: Grower, said: dict, report: dict) -> None:
    for entry in said["histories"]:
        history = grower.histories[entry["name"]]
        directory = out / history.name
        directory.mkdir(parents=True)
        for name, content in files(history).items():
            (directory / name).write_bytes(content)
    (out / "manifest.json").write_text(json.dumps(said, indent=2) + "\n")
    (out / "report.json").write_text(json.dumps(report, indent=2) + "\n")
