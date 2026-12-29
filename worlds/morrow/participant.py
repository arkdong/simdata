"""One participant of Morrow Ports: an ordinary program that asks Claude what to do.

It reads what it sees, one line a minute, and writes what it does, one line a minute. What it
remembers is its conversation and, if it trades, what is in its notebook. Both are nowhere but in
this process.
"""

import json
import random
import sys
from collections.abc import Callable, Iterator
from functools import partial

import anthropic

from notebook import Notebook

MODEL = "claude-haiku-5-5"
EFFORT = "medium"
MOST_CELLS = 5

ACTIONS = {
    "wire": {
        "headline": {"type": "string", "description": "empty when there is nothing to report"},
        "text": {"type": "string"},
    },
    "dispatcher": {
        "divert": {"type": "array", "items": {"type": "string"}, "description": "names of ships"},
        "why": {"type": "string"},
    },
}

NOTEBOOK = {
    "name": "notebook",
    "description": f"""Runs a cell of Python in your notebook, and shows what it prints and what its lines come to. \
The notebook stays open all morning, and what you define in it stays there. It already has order(side, shares, \
price, why), which sends your order and ends the minute for you: side is "buy", "sell" or "none", shares are at \
most 200, price is your limit in cents. And it has `minutes`, the list of all that you were sent, minutes[-1] being \
the newest. What is new is in its "since", each line with its time and its kind: schedule (ships, each with ship \
and due), tracking (ship, status), story (headline, text), trade (price, shares), book (buy and sell, lists of \
[price, shares], and last), and for you alone fill (side, shares, price). Other kinds can come. You can run \
{MOST_CELLS} cells a minute. There is no network and no clock.""",
    "strict": True,
    "input_schema": {
        "type": "object",
        "properties": {"code": {"type": "string"}},
        "required": ["code"],
        "additionalProperties": False,
    },
}

PLACE = """You take part in a simulated market. Morrow Ports runs one container terminal and its share \
trades from 09:30. Ten ships are due this morning; each is worth about 1% of the share's price in cargo, and \
the first price counts on all ten to come. Once a minute you see what became public or was sent to you since the \
last minute, as JSON lines. Prices are in cents. The tracking feed says "at berth" when a ship has docked. It is \
run by another company and is usually right."""

ROLES = {
    "dispatcher": """You are the terminal's dispatcher. A ship that waits outside costs a day, and nobody will \
tell you why one is late. You may divert ships to another port, which cannot be undone, and only while they are \
not at berth.""",
    "wire": """You are the port reporter of a news wire. Report what is new and matters to the share in one \
headline of at most 12 words and at most two sentences of text. A ship that should be in and is not is news too. \
Report only what you can see, and say what is not known. Leave both empty when nothing is new.""",
    "trader-1": """You trade the share for a fund that follows the cargo: buy when more ships dock than the price \
says, sell when fewer do. Hold between -600 and 600 shares.""",
    "trader-2": """You trade the share on the news: you act on the wire's stories before others do. Hold between \
-600 and 600 shares.""",
    "trader-3": """You trade the share against moves that go too far, and doubt every single source. Hold between \
-600 and 600 shares.""",
}

DESK = """You trade through a Python notebook. In the first minute, write your model of the share into it: a \
function act(minute) that takes in what the minute brought, works out which ships are late, what the share should \
be worth, how sure that is and how many shares to hold, and ends with order(...). From then on a minute takes one \
line, act(minutes[-1]). It cannot read the news, and you can: when you know something that it does not, tell it \
first, or change it.

An order takes a minute to reach the exchange, and the quotes move meanwhile: leave its limit some room when you \
want it to trade. Until then it stands in "sent", and not yet in your account. What is left of it at the exchange is \
withdrawn when your next one comes. Every minute has to end with an order(...), if only with the side "none"."""


def asker(who: str, **how: object) -> Callable[..., anthropic.types.Message]:
    # The guest service asks until there is an answer, however long the model is busy.
    client = anthropic.Anthropic(timeout=None, max_retries=0)
    system = "\n\n".join([PLACE, ROLES[who], *([DESK] if "tools" in how else [])])
    return partial(client.messages.create, model=MODEL, max_tokens=16000, cache_control={"type": "ephemeral"}, system=system, **how)


def answers(who: str) -> Iterator[dict]:
    """What the wire's reporter or the dispatcher does, minute by minute: it fills in a form."""
    schema = {"type": "object", "properties": ACTIONS[who], "required": list(ACTIONS[who]), "additionalProperties": False}
    ask = asker(who, output_config={"effort": EFFORT, "format": {"type": "json_schema", "schema": schema}})
    messages: list[dict] = []
    for line in sys.stdin:
        messages.append({"role": "user", "content": line.strip()})
        said = [block.text for block in ask(messages=messages).content if block.type == "text"]
        try:
            action = json.loads(said[-1])
        except (IndexError, ValueError):
            action = {}  # Refused or cut off: this minute it does nothing.
        messages.append({"role": "assistant", "content": json.dumps(action)})
        yield action


def trades(who: str) -> Iterator[dict]:
    """What a trader does, minute by minute: it runs cells in its notebook, until one of them sends its order."""
    ask = asker(who, tools=[NOTEBOOK], output_config={"effort": EFFORT})
    random.seed(who)
    minutes: list[dict] = []
    order: dict = {}

    def send(side: str, shares: float = 0, price: float = 0, why: str = "") -> None:
        order.update(side=side, shares=int(shares), price=int(price), why=why)

    notebook = Notebook(minutes=minutes, order=send)
    messages: list[dict] = []
    shown: list[dict] = []
    for line in sys.stdin:
        minutes.append(json.loads(line))
        shown.append({"type": "text", "text": line.strip()})
        order.clear()
        cells = []
        while shown and not order and len(cells) < MOST_CELLS:
            messages.append({"role": "user", "content": shown})
            answer = ask(messages=messages)
            messages.append({"role": "assistant", "content": answer.content or "-"})
            shown = []
            for block in answer.content:
                if block.type == "tool_use":
                    cells.append({"code": block.input["code"], "shown": notebook.run(block.input["code"])})
                    shown.append({"type": "tool_result", "tool_use_id": block.id, "content": cells[-1]["shown"]})
        yield order | {"notebook": cells}


who = sys.argv[1]
for action in (trades if who.startswith("trader") else answers)(who):
    print(json.dumps(action), flush=True)
