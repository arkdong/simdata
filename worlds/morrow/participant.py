"""One participant of Morrow Ports: an ordinary program that asks Claude what to do.

It reads what it sees, one line a minute, and writes what it does, one line a minute. What it
remembers is its conversation and, if it trades, its notebook. Both are nowhere but in this
process.
"""

import json
import random
import sys

import anthropic

from notebook import Notebook

MODEL = "claude-haiku-5-5"

ACTIONS = {
    "trader": {
        "side": {"type": "string", "enum": ["buy", "sell", "none"]},
        "shares": {"type": "integer", "description": "0 to 200"},
        "price": {"type": "integer", "description": "the limit, in cents"},
        "why": {"type": "string"},
    },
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
    "description": "Runs a cell of Python in your notebook, and shows what it prints and what its lines come to. "
    "The notebook stays open all morning: what you define in it is still there in the next minutes. In it, "
    "`minutes` is the list of all that you were sent, minutes[-1] being the newest. It has no network and no clock.",
    "strict": True,
    "input_schema": {
        "type": "object",
        "properties": {"code": {"type": "string"}},
        "required": ["code"],
        "additionalProperties": False,
    },
}

PLACE = """You take part in a simulated market. Morrow Ports runs one container terminal and its share \
trades from 09:30. Ten ships are due this morning; each is worth about 1% of the share's price in cargo. \
Once a minute you see what became public or was sent to you since the last minute, as JSON lines. Prices are \
in cents. The tracking feed says "at berth" when a ship has docked. It is run by another company and is \
usually right."""

ROLES = {
    "dispatcher": """You are the terminal's dispatcher. A ship that waits outside costs a day. You may divert \
ships to another port, which cannot be undone, and only while they are not at berth.""",
    "wire": """You are the port reporter of a news wire. Report what is new and matters to the share in one \
headline of at most 12 words and at most two sentences of text. Report only what you can see, and say what is \
not known. Leave both empty when nothing is new.""",
    "trader-1": """You trade the share for a fund that follows the cargo: buy when more ships dock than the price \
says, sell when fewer do. Hold between -600 and 600 shares.""",
    "trader-2": """You trade the share on the news: you act on the wire's stories before others do. Hold between \
-600 and 600 shares.""",
    "trader-3": """You trade the share against moves that go too far, and doubt every single source. Hold between \
-600 and 600 shares.""",
}

DESK = """You have a Python notebook. Keep your own model of the share in it: which ships are late, what the share \
should be worth, how sure you are, and what you would pay. Look at it before you decide."""


def main(who: str) -> None:
    # The guest service asks until there is an answer, however long the model is busy.
    client = anthropic.Anthropic(timeout=None, max_retries=0)
    trades = who.startswith("trader")
    fields = ACTIONS[who.split("-")[0]]
    schema = {"type": "object", "properties": fields, "required": list(fields), "additionalProperties": False}
    asks = {
        "model": MODEL,
        "max_tokens": 16000,
        "cache_control": {"type": "ephemeral"},
        "system": "\n\n".join([PLACE, ROLES[who], *([DESK] if trades else [])]),
        "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": schema}},
    } | ({"tools": [NOTEBOOK]} if trades else {})
    random.seed(who)
    minutes: list[dict] = []
    notebook = Notebook(minutes=minutes)
    messages: list[dict] = []
    for line in sys.stdin:
        minutes.append(json.loads(line))
        messages.append({"role": "user", "content": line.strip()})
        cells = []
        while (answer := client.messages.create(**asks, messages=messages)).stop_reason == "tool_use":
            results = []
            for block in answer.content:
                if block.type == "tool_use":
                    code = block.input["code"]
                    cells.append({"code": code, "shown": notebook.run(code)})
                    results.append({"type": "tool_result", "tool_use_id": block.id, "content": cells[-1]["shown"]})
            messages += [{"role": "assistant", "content": answer.content}, {"role": "user", "content": results}]
        said = [block.text for block in answer.content if block.type == "text"]
        try:
            action = json.loads(said[-1])
            messages.append({"role": "assistant", "content": answer.content})
        except (IndexError, ValueError):
            action = {}  # Refused or cut off: this minute it does nothing.
            messages.append({"role": "assistant", "content": "{}"})
        print(json.dumps(action | ({"notebook": cells} if cells else {})), flush=True)


main(sys.argv[1])
