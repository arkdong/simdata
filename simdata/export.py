"""Writes a grown family down: a directory for every history, and a manifest that says how they are related."""

import hashlib
import json
import lzma
from pathlib import Path

from .grow import Grower, History
from .proofs import reached

ANSWERS = "answers.jsonl.xz"


def files(history: History) -> dict[str, bytes]:
    calls = "".join(json.dumps(asked) + "\n" for asked in history.asked)
    return history.files | {"calls.jsonl": calls.encode()}


def answered_by(histories: list[History]) -> list[str]:
    """The models that played the participants, as their own answers say."""
    answers = [asked["answer"]["body"] for one in histories for asked in one.asked if asked["from"] == "model"]
    return sorted({json.loads(answer)["model"] for answer in answers})


def described(history: History, histories: dict[str, History]) -> dict:
    sums = {name: hashlib.sha256(content).hexdigest() for name, content in files(history).items()}
    if history.parent is None:
        return {"name": history.name, "sha256": sums}
    return {
        "name": history.name,
        "parent": history.parent,
        "change": history.changes[-1].described(),
        "reached": reached(history, histories[history.parent]),
        "sha256": sums,
    }


def write(out: Path, grower: Grower, made_of: dict) -> dict:
    """The manifest is the same whenever the answers are. An unchanged copy is a proof and not a history."""
    kept = [one for _, one in sorted(grower.histories.items()) if not one.changes or not one.changes[-1].nothing]
    manifest = {
        "family": grower.family.name,
        "made of": made_of | {"answered by": answered_by(kept)},
        "histories": [described(history, grower.histories) for history in kept],
    }
    for history in kept:
        (out / history.name).mkdir(parents=True)
        for name, content in files(history).items():
            (out / history.name / name).write_bytes(content)
    answers = {json.dumps(asked) for history in kept for asked in history.asked if asked["from"] == "model"}
    (out / ANSWERS).write_bytes(lzma.compress("\n".join(sorted(answers)).encode()))
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    return manifest


def record(family: Path) -> list[dict]:
    """Everything that a model was asked in an exported family, with its answers."""
    return [json.loads(line) for line in lzma.decompress((family / ANSWERS).read_bytes()).splitlines()]
