"""The smallest world. It draws a number, keeps it in memory only, and asks a model something.

Whoever reads the second question knows whether the program that asks it still holds the number,
and what it was told.
"""

import json
import os
import urllib.request

DOOR = "http://127.0.0.1:4141"


def post(path: str, body: object) -> object:
    request = urllib.request.Request(DOOR + path, json.dumps(body).encode(), {"content-type": "application/json", "x-api-key": "toy"})
    with urllib.request.urlopen(request) as answer:
        said = answer.read()
    return json.loads(said) if said else None


def ask(text: str) -> str:
    question = {"model": "claude-opus-5-6", "max_tokens": 1000, "messages": [{"role": "user", "content": text}]}
    return post("/v1/messages", question)["content"][-1]["text"]


number = os.urandom(8).hex()
told = []
for step in range(1, 5):
    post("/step", {"step": step, "asks": ["toy"]})
    post("/world", {"told": len(told)})
    told.append(ask(json.dumps({"number": number, "told": told})))
post("/end", None)
