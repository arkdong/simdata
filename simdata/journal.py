"""Writes down what happens while a family grows, for whoever watches it or looks at it later.

Every line of events.jsonl says when something happened, in seconds, and what:

    family              what is about to grow: its freezes, and the changes that are made at each
    boots, copies       a branch gets a machine of its own, from the beginning or from a point
    runs                everyone in the copy waits for an answer again
    minute              a step begins, and the world says what it has written since the last one
    told                a participant has its answer
    frozen, forgotten   a point is there, and is gone once its last copy runs
    ends                a branch's world is over. Two worlds with the same sum were the same
    report, stopped     how the family came out, or why there is none
"""

import asyncio
import json
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from .gateway import Gateway


class Journal:
    def __init__(self, out: Path):
        out.mkdir(parents=True)
        self.lines = (out / "events.jsonl").open("w", buffering=1)
        self.began = time.monotonic()

    def __enter__(self) -> "Journal":
        return self

    def __exit__(self, _: object, why: BaseException | None, *__: object) -> None:
        while isinstance(why, BaseExceptionGroup):
            why = why.exceptions[0]
        if why:
            self.write("stopped", why=str(why) or "it was told to stop")
        self.lines.close()

    def write(self, kind: str, **what: object) -> None:
        line = {"at": round(time.monotonic() - self.began, 3), "kind": kind, **what}
        self.lines.write(json.dumps(line) + "\n")

    def ends(self, branch: str, sum: str, files: dict[str, bytes]) -> None:
        """A world is over. Its last minute has not been told yet: nobody asked anything after it."""
        since = {}
        for name, content in files.items():
            lines = [json.loads(line) for line in content.splitlines()]
            since[name] = [line for line in lines if line["time"] == lines[-1]["time"]]
        self.write("ends", branch=branch, sum=sum, since=since)

    @asynccontextmanager
    async def following(self, gateway: Gateway) -> AsyncIterator[None]:
        """Writes down meanwhile what everyone in the family is told."""
        task = asyncio.create_task(self._follow(gateway))
        try:
            yield
        finally:
            task.cancel()

    async def _follow(self, gateway: Gateway) -> None:
        known = set()
        async for asked in gateway.watch():
            place = {part: asked[part] for part in ("branch", "step")}
            answer = json.loads(asked["answer"]["body"])
            # What is said in a rerun was said before.
            again = asked["branch"].startswith("again-")
            if asked["who"] == "world":
                self.write("minute", **place, change=answer, world={} if again else json.loads(asked["question"]))
            elif not again:
                question = (asked["step"], asked["who"], asked["n"], asked["draw"], hash(asked["question"]))
                # The first branch that asks something has the model asked, and the others are told the same.
                source = "record" if asked["from"] == "model" and question in known else asked["from"]
                known.add(question)
                said = [block for block in answer["content"] if block["type"] in ("text", "tool_use")]
                self.write("told", **place, who=asked["who"], n=asked["n"], source=source, model=answer["model"], said=said)
