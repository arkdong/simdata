"""Grows a family: one world runs, and at every freeze it goes on once more for each change."""

import asyncio
import hashlib
import json
import random
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field

import virtax

from .cluster import Cluster
from .family import ROOT, Change, Family, Freeze
from .gateway import Gateway, question
from .journal import Journal

FILES = ["feed.jsonl", "truth.jsonl"]


@dataclass
class History:
    """One world, from the beginning that it shares with the others to its own end."""

    name: str
    parent: str | None = None
    point: str | None = None
    """The point at which it was copied from its parent."""
    changes: list[Change] = field(default_factory=list)
    """All that made it, its parent's changes first."""
    asked: list[dict] = field(default_factory=list)
    """Everything that was asked in it, with what was answered."""
    past: int = 0
    """How much of that was asked before it was copied."""
    files: dict[str, bytes] = field(default_factory=dict)

    @property
    def told(self) -> list[dict]:
        return [told for change in self.changes for told in change.told()]

    def same(self, other: "History") -> bool:
        """Every question, every answer and every byte that the two worlds wrote are the same."""
        return self.asked == other.asked and self.files == other.files

    @property
    def sum(self) -> str:
        """The same for two worlds with the same questions, the same answers and the same files."""
        files = [hashlib.sha256(content).hexdigest() for content in self.files.values()]
        return hashlib.sha256(json.dumps([self.asked, files]).encode()).hexdigest()


@dataclass
class Frozen:
    """A point, and how many copies of it are still to be started."""

    point: virtax.Point
    copies: int


class Room:
    """Room for so many machines at a time. Who came last goes in first.

    So the youngest points are used up first, and no more of them are ever there than each machine
    can have made: a point fills some of the server's storage until its last copy has started.
    """

    def __init__(self, machines: int):
        self.free = machines
        self.waiting: list[asyncio.Future] = []

    async def __aenter__(self) -> None:
        if self.free:
            self.free -= 1
        else:
            self.waiting.append(turn := asyncio.get_running_loop().create_future())
            await turn

    async def __aexit__(self, *_: object) -> None:
        while self.waiting:
            if not (turn := self.waiting.pop()).done():
                return turn.set_result(None)
        self.free += 1


class Times:
    """How long things took, in seconds."""

    def __init__(self) -> None:
        self.taken: dict[str, list[float]] = {}

    @contextmanager
    def of(self, what: str) -> Iterator[None]:
        began = time.monotonic()
        yield
        self.taken.setdefault(what, []).append(round(time.monotonic() - began, 3))


class Grower:
    def __init__(self, cluster: Cluster, gateway: Gateway, family: Family, at_once: int, journal: Journal):
        self.cluster = cluster
        self.gateway = gateway
        self.family = family
        self.room = Room(at_once)
        self.journal = journal
        self.histories: dict[str, History] = {}
        self.times = Times()

    async def grow(self) -> None:
        """Runs the world as it was, and all that come of it."""
        with self.times.of("the family by copying"):
            await self._live(History(ROOT), self.family.freezes)

    async def replay(self, some: int | None = None) -> list[bool]:
        """Makes every history, or SOME by chance, again the other way: from the world's beginning, and told the same.

        Whether it comes out the same is found out at once, so that no more is kept of a family's reruns.
        """
        histories = list(self.histories.values())
        chosen = histories if some is None else random.sample(histories, some)
        with self.times.of(f"{len(chosen)} worlds from the beginning"):
            return await asyncio.gather(*[self._again(history) for history in chosen])

    def answers(self, record: list[dict]) -> dict[str, int]:
        """How many answers the participants were given while the family grew, and for how many a model was asked."""
        given = [asked for one in self.histories.values() for asked in one.asked[one.past :] if asked["from"] == "model"]
        asked_for = {question(asked) for asked in given} - {question(asked) for asked in record}
        return {"given": len(given), "asked for": len(asked_for)}

    async def _live(self, history: History, freezes: list[Freeze], frozen: Frozen | None = None) -> None:
        """One world in a machine of its own until it is over, and all that come of it."""
        await self.gateway.branch(history.name, history.told, hold=[freeze.step for freeze in freezes])
        async with asyncio.TaskGroup() as copies:
            # The copies need no room of this machine's: the point stays when the machine is gone.
            async with self.room:
                self.journal.write("copies" if frozen else "boots", branch=history.name)
                if frozen:
                    with self.times.of("a copy, until everyone in it waits again"):
                        machine = await self.cluster.copy(frozen.point, history.name)
                        await self.gateway.waits_at(history.name, history.changes[-1].step)
                    self.journal.write("runs", branch=history.name)
                    frozen.copies -= 1
                    if not frozen.copies:
                        await self.cluster.forget(frozen.point)
                        self.journal.write("forgotten", branch=history.parent, step=history.changes[-1].step)
                else:
                    machine = await self.cluster.boot(history.name)
                for number, freeze in enumerate(freezes, 1):
                    asked = await self.gateway.waits_at(history.name, freeze.step)
                    with self.times.of("a freeze"):
                        point = await self.cluster.freeze(machine, f"{history.name}-{freeze.step}")
                    self.journal.write("frozen", branch=history.name, step=freeze.step, seconds=self.times.taken["a freeze"][-1])
                    await self.gateway.release(history.name, freeze.step)
                    now = Frozen(point, len(freeze.changes))
                    past = history.asked + [one for one in asked if one["step"] < freeze.step]
                    for change in freeze.changes:
                        name = change.name if history.name == ROOT else f"{history.name}.{change.name}"
                        copy = History(name, history.name, point.id, [*history.changes, change], past, len(past))
                        # An unchanged copy is there to be compared, and is not frozen again.
                        copies.create_task(self._live(copy, [] if change.nothing else freezes[number:], now))
                await self._end(machine, history)
        self.histories[history.name] = history

    async def _again(self, history: History) -> bool:
        again = History(f"again-{history.name}", changes=history.changes)
        async with self.room:
            await self.gateway.branch(again.name, again.told, replay=True)
            self.journal.write("boots", branch=again.name)
            with self.times.of("a history from the beginning"):
                await self._end(await self.cluster.boot(again.name), again)
        return again.same(history)

    async def _end(self, machine: virtax.Placed, history: History) -> None:
        history.asked = history.asked + await self.gateway.ends(history.name)
        history.files = {name: await self.cluster.read(machine, f"/world/out/{name}") for name in FILES}
        await self.cluster.remove(machine)
        await self.gateway.forget(history.name)
        self.journal.ends(history.name, history.sum, history.files)
