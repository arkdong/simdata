"""What family.toml says: a world, and at which steps it is frozen to be changed.

    name = "morrow"
    world = "../worlds/morrow"

    [[freeze]]
    step = 2

    [freeze.branches.slow-port]                 # something in the world is otherwise
    world.ships.Dunmore.docks = false

    [freeze.branches.divert]                    # one participant decides otherwise
    answers.dispatcher = { divert = ["Halden"], why = "..." }

    [freeze.branches.another-story]             # one participant's model is asked again
    fresh.wire = 1

Every branch that is alive at a freeze gets every change of the freeze, and goes on unchanged too.
"""

import json
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

from . import messages

ROOT = "as-it-was"


@dataclass(frozen=True)
class Change:
    """What one branch is told otherwise at a step."""

    name: str
    step: int
    world: dict = field(default_factory=dict)
    answers: dict = field(default_factory=dict)
    fresh: dict = field(default_factory=dict)

    @property
    def nothing(self) -> bool:
        """What goes on without a change has to end up exactly like the machine it was copied from."""
        return not (self.world or self.answers or self.fresh)

    def told(self) -> list[dict]:
        """The change as the gateway takes it."""
        world = [("world", {"answer": messages.plain(self.world)})] if self.world else []
        answers = [(who, {"answer": messages.answer(messages.text(json.dumps(said)))}) for who, said in self.answers.items()]
        fresh = [(who, {"draw": draw}) for who, draw in self.fresh.items()]
        return [{"step": self.step, "who": who, **told} for who, told in [*world, *answers, *fresh]]

    def described(self) -> dict:
        said = {"world": self.world, "answers": self.answers, "fresh": self.fresh}
        return {"name": self.name, "step": self.step} | {kind: what for kind, what in said.items() if what}


@dataclass(frozen=True)
class Freeze:
    step: int
    changes: list[Change]


@dataclass(frozen=True)
class Family:
    name: str
    world: Path
    freezes: list[Freeze]

    @classmethod
    def read(cls, path: Path) -> "Family":
        said = tomllib.loads(path.read_text())
        freezes = []
        for freeze in said["freeze"]:
            step = freeze["step"]
            changes = [Change(name, step, **what) for name, what in freeze["branches"].items()]
            freezes.append(Freeze(step, [Change(f"unchanged-at-{step}", step), *changes]))
        return cls(said["name"], path.parent / said["world"], sorted(freezes, key=lambda freeze: freeze.step))
