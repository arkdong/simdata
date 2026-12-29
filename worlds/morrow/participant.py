"""One participant of Morrow Ports: an ordinary program that asks Claude what to do.

It reads what it sees, one line a minute, and writes what it does, one line a minute. What it
remembers is its conversation, which is nowhere but in this process.
"""

import json
import sys

import anthropic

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


def main(who: str) -> None:
    # The guest service asks until there is an answer, however long the model is busy.
    client = anthropic.Anthropic(timeout=None, max_retries=0)
    fields = ACTIONS[who.split("-")[0]]
    schema = {"type": "object", "properties": fields, "required": list(fields), "additionalProperties": False}
    messages: list[dict] = []
    for line in sys.stdin:
        messages.append({"role": "user", "content": line.strip()})
        answer = client.messages.create(
            model="claude-opus-5-6",
            max_tokens=16000,
            cache_control={"type": "ephemeral"},
            system=f"{PLACE}\n\n{ROLES[who]}",
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": schema}},
            messages=messages,
        )
        said = "".join(block.text for block in answer.content if block.type == "text")
        messages.append({"role": "assistant", "content": said or "{}"})
        try:
            action = json.loads(said)
        except ValueError:
            action = {}  # Refused or cut off: this minute it does nothing.
        print(json.dumps(action), flush=True)


main(sys.argv[1])
