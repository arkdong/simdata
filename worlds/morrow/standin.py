"""Stands in for Claude in Morrow Ports, so that a family can be grown without an API key.

It plays each participant by a few rules, and like a model it does not say the same thing twice:
its chance is real and is not the world's. It runs on the server, never in a world, but for what
its first trader has in its notebook.
"""

import json
import random

chance = random.SystemRandom()

ALARM = ("no word", "silent", "unaccounted")

# A program that is always halfway through its loop, where it waits for the next minute. Not even
# Python can write that to a file: "cannot pickle 'generator' object".
WATCH = """
def watch():
    due, seen, port, late = [], 0, 0, None
    while True:
        minute = yield late
        for line in minute["since"]:
            if line["kind"] == "schedule":
                due = [ship["due"] for ship in line["ships"]]
            elif line["kind"] == "tracking":
                seen += 1
            elif line["kind"] == "register":
                port = line["at_berth"]
        late = max(0, sum(time < minute["time"] for time in due) - max(seen, port))

watching = watch()
next(watching)
"""
LOOK = "watching.send(minutes[-1])"


def minutes(time: str) -> int:
    return int(time[:2]) * 60 + int(time[3:])


def answer(request: dict) -> dict:
    """What the participant that sent the request answers, as a block of the Messages API."""
    if "follows the cargo" in request["system"] and isinstance(request["messages"][-1]["content"], str):
        code = WATCH + LOOK if len(request["messages"]) == 1 else LOOK
        return {"type": "tool_use", "id": "toolu_standin", "name": "notebook", "input": {"code": code}}
    return {"type": "text", "text": json.dumps(act(request))}


def act(request: dict) -> dict:
    """What the participant does, given everything it has been shown."""
    turns = {role: [turn["content"] for turn in request["messages"] if turn["role"] == role] for role in ("user", "assistant")}
    seen = [json.loads(content) for content in turns["user"] if isinstance(content, str)]
    did = [json.loads(block["text"]) for content in turns["assistant"] for block in content if block["type"] == "text"]
    lines = [line for minute in seen for line in minute["since"]]
    now = minutes(seen[-1]["time"])
    schedule = next(line["ships"] for line in lines if line["kind"] == "schedule")
    arrived = [line["ship"] for line in lines if line["kind"] == "tracking"]
    overdue = [ship["ship"] for ship in schedule if minutes(ship["due"]) < now and ship["ship"] not in arrived]
    register = next((line["at_berth"] for line in lines if line["kind"] == "register"), None)
    if register is not None and register >= len(arrived) + len(overdue):
        overdue = []
    last = [line["last"] for line in lines if line["kind"] == "book"][-1]
    story = next((line["headline"] for line in seen[-1]["since"] if line["kind"] == "story"), "")

    role = request["system"]
    if "port reporter" in role:
        return report(len(arrived), overdue, register, [one.get("headline") for one in did])
    if "dispatcher" in role:
        waiting = [ship["ship"] for ship in schedule if minutes(ship["due"]) >= now]
        if len(overdue) >= 3 and waiting and chance.random() < 0.5:
            return {"divert": waiting, "why": f"{len(overdue)} ships are overdue"}
        return {"divert": [], "why": "the berths can take them"}
    if "follows the cargo" in role:
        if late := int(turns["user"][-1][0]["content"]):
            return order("sell", 50 * late, last - 15, f"{late} ships are late")
        return order("buy", 40, last + 5, "the ships arrive on time") if arrived else order("none")
    if "wire's stories" in role:
        if any(word in story.lower() for word in ALARM):
            return order("sell", chance.choice([100, 150, 200]), last - 20, story)
        return order("buy", chance.choice([50, 100]), last + 10, story) if story else order("none")
    if abs(last - 5000) > 40:
        return order("buy" if last < 5000 else "sell", 100, last, "one source is not enough")
    return order("none")


def order(side: str, shares: int = 0, price: int = 0, why: str = "") -> dict:
    return {"side": side, "shares": min(shares, 200), "price": price, "why": why}


def report(arrived: int, overdue: list[str], register: int | None, told: list[str]) -> dict:
    if len(overdue) >= 2:
        first = chance.choice(["No word from", "Tracking silent on", "Unaccounted for at Morrow:"])
        headline = f"{first} {len(overdue)} ships"
        text = f"{', '.join(overdue)} were due at Morrow and have no tracking record. It is not known where they are."
    elif arrived and not overdue:
        headline = chance.choice([f"All {arrived} ships due so far are at berth in Morrow", f"Morrow on time: {arrived} ships in"])
        text = ""
    else:
        headline = text = ""
    if register is not None:
        headline, text = f"Port register shows {register} ships at berth", f"The tracking feed shows {arrived}."
    return {"headline": "", "text": ""} if headline in told else {"headline": headline, "text": text}
