"""simdata check: can this server do what a family is grown with?

A toy program draws a number that is nowhere but in its memory, and asks a model something. While
it waits its machine is frozen, and two copies are made that are told different things. One of
the copies is frozen and copied in turn, after the machine that it came from is gone. Every copy
must still know the number, and must have been told what its own branch says.
"""

import json
import time
from pathlib import Path

from . import messages
from .cluster import Cluster, pack
from .gateway import Gateway

TOY = Path(__file__).parent.parent / "worlds" / "toy"


async def check(cluster: Cluster, gateway: Gateway, image: str) -> None:
    started = last = time.monotonic()

    def done(what: str) -> None:
        nonlocal last
        now = time.monotonic()
        print(f"{now - last:7.2f} s  {what}", flush=True)
        last = now

    def told(step: int, text: str) -> dict:
        return {"step": step, "who": "toy", "answer": messages.answer(text)}

    async def knows(branch: str, step: int) -> dict:
        """What the program in the branch holds in its memory when it asks at the step."""
        asked = await gateway.waits_at(branch, step)
        question = next(one["question"] for one in asked if one["who"] == "toy" and one["step"] == step)
        return json.loads(json.loads(question)["messages"][0]["content"])

    first = [told(step, "first") for step in range(1, 5)]
    await gateway.branch("first", first, hold=[1, 4])
    machine = await cluster.boot("first", image, pack(TOY))
    done("a toy program runs in a machine")
    number = (await knows("first", 1))["number"]
    done("it asks a model something, and waits")

    point = await cluster.freeze(machine, "1")
    done("its machine is frozen")
    await gateway.branch("left", [told(1, "left"), *first[1:]], hold=[3])
    await gateway.branch("right", [told(1, "right"), *first[1:]], hold=[4])
    left = await cluster.copy(point, "left")
    done("a copy is made")
    await cluster.copy(point, "right")
    done("another copy is made")
    await gateway.release("first", 1)

    expected = {"left": (3, ["left", "first"]), "right": (4, ["right", "first", "first"]), "first": (4, ["first"] * 3)}
    for branch, (step, answers) in expected.items():
        assert await knows(branch, step) == {"number": number, "told": answers}, branch
        done(f"{branch}: knows the number, and was told {', '.join(answers)}")

    point = await cluster.freeze(left, "3")
    await cluster.remove(left)
    done("the first copy is frozen in turn, and removed")
    await gateway.branch("again", [told(3, "again"), *first[3:]], hold=[4])
    await cluster.copy(point, "again")
    done("a copy of the copy is made from the point that is left")
    assert await knows("again", 4) == {"number": number, "told": ["left", "first", "again"]}
    done("again: knows the number, and was told left, first, again")
    print(f"{last - started:7.2f} s  in all")
