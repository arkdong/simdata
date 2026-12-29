"""Grows a family: one world runs, and at every freeze it goes on once more for each change."""

import asyncio
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field

import virtax

from .cluster import Cluster
from .family import CHECK, ROOT, Change, Family, Freeze
from .gateway import Gateway

FILES = ["feed.jsonl", "truth.jsonl"]


@dataclass
class History:
    """One world, from the beginning that it shares with the others to its own end."""

    name: str
    parent: str | None = None
    point: str | None = None
    """The point that it was copied from its parent at."""
    changes: list[Change] = field(default_factory=list)
    """All that made it, its parent's changes first."""
    asked: list[dict] = field(default_factory=list)
    """Everything that was asked in it, with what was answered."""
    files: dict[str, bytes] = field(default_factory=dict)

    @property
    def told(self) -> list[dict]:
        return [told for change in self.changes for told in change.told()]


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
    def __init__(self, cluster: Cluster, gateway: Gateway, family: Family, files: bytes):
        self.cluster = cluster
        self.gateway = gateway
        self.family = family
        self.files = files
        self.histories: dict[str, History] = {}
        self.times = Times()

    async def grow(self) -> None:
        """Runs the first world, and all that come of it."""
        root = History(ROOT)
        await self.gateway.branch(root.name, hold=[freeze.step for freeze in self.family.freezes])
        machine = await self.cluster.boot(root.name, self.files)
        await self._follow(machine, root, self.family.freezes)

    async def replay(self, history: History) -> History:
        """The same history made the other way: a new world that runs from its beginning, and is told the same."""
        again = History(f"replay-{history.name}", changes=history.changes)
        with self.times.of("replay"):
            await self.gateway.branch(again.name, again.told, replay=True)
            machine = await self.cluster.boot(again.name, self.files)
            await self._end(machine, again)
        return again

    async def _follow(self, machine: virtax.Placed, history: History, freezes: list[Freeze]) -> None:
        async with asyncio.TaskGroup() as copies:
            for number, freeze in enumerate(freezes, 1):
                asked = await self.gateway.waits_at(history.name, freeze.step)
                with self.times.of("freeze"):
                    point = await self.cluster.freeze(machine, f"{history.name}-{freeze.step}")
                await self.gateway.release(history.name, freeze.step)
                past = history.asked + [one for one in asked if one["step"] < freeze.step]
                for change in freeze.changes:
                    name = change.name if history.name == ROOT else f"{history.name}.{change.name}"
                    copy = History(name, history.name, point.id, [*history.changes, change], past)
                    # The unchanged copy is there to be compared, and is not frozen again.
                    copies.create_task(self._copy(point, copy, freeze.step, [] if change.name == CHECK else freezes[number:]))
            await self._end(machine, history)

    async def _copy(self, point: virtax.Point, history: History, step: int, freezes: list[Freeze]) -> None:
        await self.gateway.branch(history.name, history.changes[-1].told(), hold=[freeze.step for freeze in freezes])
        with self.times.of("copy"):
            machine = await self.cluster.copy(point, history.name)
            await self.gateway.waits_at(history.name, step)
        await self._follow(machine, history, freezes)

    async def _end(self, machine: virtax.Placed, history: History) -> None:
        history.asked = history.asked + await self.gateway.ends(history.name)
        history.files = {name: await self.cluster.read(machine, f"/world/out/{name}") for name in FILES}
        await self.cluster.remove(machine)
        self.histories[history.name] = history
