"""Morrow Ports: ten ships are due, and a market trades on what can be seen of them.

One step is one minute. In each, every participant sees what became public since the last one
and asks its model what to do, all at the same time. Then the minute happens: ships berth, or do
not; the wire's story comes out; orders sent a minute ago reach the exchange.

Everything here runs from the world's own clock and its own dice, so that the same answers give
the same history, byte for byte. Each participant is a program of its own with its own memory.
"""

import hashlib
import json
import os
import random
import subprocess
import sys
import urllib.request
from pathlib import Path

from exchange import Book

DOOR = "http://127.0.0.1:4141"
OUT = Path("out")
STEPS = 16
OPEN = 9 * 60 + 30
FIRST_PRICE = 5000
MOST_SENT = 200
MOST_HELD = 600

TRADERS = ["trader-1", "trader-2", "trader-3"]
PARTICIPANTS = ["dispatcher", "wire", *TRADERS]
NO_ORDER = {"side": "none", "shares": 0, "price": 0}

# What is true, whether anyone knows it or not. A family's changes are made here.
FACTS = {
    "ships": {
        name: {"due": due, "docks": True, "recorded": True}
        for name, due in [
            ("Aldine", 3), ("Brisa", 3), ("Corvo", 4), ("Dunmore", 5), ("Eider", 5),
            ("Fennel", 6), ("Garnet", 7), ("Halden", 7), ("Isolde", 8), ("Juniper", 9),
        ]
    },
    # The step at which the port publishes how many ships are at berth, if it does.
    "register": None,
    # Whether the market maker quotes.
    "maker": True,
}


def clock(step: int) -> str:
    return f"{(OPEN + step) // 60:02}:{(OPEN + step) % 60:02}"


def door(path: str, body: object) -> object:
    request = urllib.request.Request(DOOR + path, json.dumps(body).encode(), {"content-type": "application/json"})
    with urllib.request.urlopen(request) as answer:
        said = answer.read()
    return json.loads(said) if said else None


def merge(facts: dict, change: dict) -> None:
    for name, value in change.items():
        if isinstance(value, dict) and isinstance(facts.get(name), dict):
            merge(facts[name], value)
        else:
            facts[name] = value


class World:
    def __init__(self) -> None:
        self.dice = random.Random(20261229)
        self.facts = FACTS
        self.book = Book()
        self.mid = FIRST_PRICE
        self.last = FIRST_PRICE
        self.berthed: list[str] = []
        self.diverted: list[str] = []
        # What every trader has sent, and the exchange has not got yet.
        self.sent = dict.fromkeys(TRADERS, NO_ORDER)
        self.accounts = {who: {"cash": 0, "shares": 0} for who in [*TRADERS, "maker", "public"]}
        self.told: dict[str, list[dict]] = {who: [] for who in PARTICIPANTS}
        self.past = hashlib.sha256()
        # A notebook runs any Python, and what is true is not for a trader's eyes.
        OUT.mkdir(mode=0o700)
        self.files = {name: (OUT / name).open("w", buffering=1) for name in ("feed.jsonl", "truth.jsonl")}
        self.since: dict[str, list[dict]] = {name: [] for name in self.files}

    def write(self, name: str, kind: str, **what: object) -> dict:
        line = {"time": self.time, "kind": kind, **what}
        text = json.dumps(line) + "\n"
        self.files[name].write(text)
        self.since[name].append(line)
        self.past.update(text.encode())
        return line

    def public(self, kind: str, **what: object) -> None:
        line = self.write("feed.jsonl", kind, **what)
        for heard in self.told.values():
            heard.append(line)

    def private(self, who: str, kind: str, **what: object) -> None:
        self.told[who].append(self.write("truth.jsonl", kind, who=who, **what))

    @property
    def time(self) -> str:
        return clock(self.step)

    def trade(self, who: str, side: str, shares: int, price: int) -> None:
        for trade in self.book.place(who, side, shares, price):
            self.last = trade.price
            self.public("trade", price=trade.price, shares=trade.shares)
            for name, sign in ((trade.buyer, 1), (trade.seller, -1)):
                account = self.accounts[name]
                account["shares"] += sign * trade.shares
                account["cash"] -= sign * trade.shares * trade.price
                if name in TRADERS:
                    self.private(name, "fill", side="buy" if sign > 0 else "sell", shares=trade.shares, price=trade.price)

    def quote(self) -> None:
        """The market maker, a program without a model, quotes around what it was last paid."""
        self.book.cancel("maker")
        if not self.facts["maker"]:
            return
        self.mid += round((self.last - self.mid) * 0.6)
        lean = round(self.accounts["maker"]["shares"] / 40)
        for level in range(3):
            away = 4 + 5 * level
            self.trade("maker", "buy", 200 + 100 * level, self.mid - lean - away)
            self.trade("maker", "sell", 200 + 100 * level, self.mid - lean + away)

    def minute(self, step: int, actions: dict[str, dict]) -> None:
        """What happens in one minute, always in the same order."""
        orders = self.sent
        self.sent = {who: {what: actions[who].get(what, none) for what, none in NO_ORDER.items()} for who in TRADERS}
        for name in actions["dispatcher"].get("divert", []):
            ship = self.facts["ships"].get(name)
            if ship and name not in self.diverted:
                if name in self.berthed:
                    self.private("dispatcher", "refused", ship=name, why="she is at berth")
                else:
                    self.diverted.append(name)
                    self.private("dispatcher", "diverted", ship=name)
        for name, ship in self.facts["ships"].items():
            if ship["due"] == step and name not in self.diverted:
                self.write("truth.jsonl", "due", ship=name, docks=ship["docks"], recorded=ship["recorded"])
                if ship["docks"]:
                    self.berthed.append(name)
                    if ship["recorded"]:
                        self.public("tracking", ship=name, status="at berth")
        if self.facts["register"] == step:
            self.public("register", at_berth=len(self.berthed))
        if actions["wire"].get("headline"):
            self.public("story", headline=actions["wire"]["headline"], text=actions["wire"].get("text", ""))

        self.quote()
        for _ in range(self.dice.randint(0, 2)):
            side = self.dice.choice(["buy", "sell"])
            self.trade("public", side, self.dice.randint(1, 5) * 10, self.last + (200 if side == "buy" else -200))
            self.book.cancel("public")
        for who, order in orders.items():
            self.book.cancel(who)
            holds = self.accounts[who]["shares"]
            room = {"buy": MOST_HELD - holds, "sell": MOST_HELD + holds}.get(order["side"], 0)
            if (shares := min(order["shares"], MOST_SENT, room)) > 0:
                self.trade(who, order["side"], shares, order["price"])
        self.public("book", buy=self.book.depth("buy"), sell=self.book.depth("sell"), last=self.last)

    def run(self) -> None:
        programs = {
            who: subprocess.Popen(
                [sys.executable, "participant.py", who],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                text=True,
                bufsize=1,
                user="nobody",
                env=os.environ | {"ANTHROPIC_BASE_URL": DOOR, "ANTHROPIC_API_KEY": who},
            )
            for who in PARTICIPANTS
        }
        self.step = 0
        schedule = [{"ship": name, "due": clock(ship["due"])} for name, ship in self.facts["ships"].items()]
        self.public("schedule", ships=schedule)
        self.public("book", buy=[], sell=[], last=self.last)
        for self.step in range(1, STEPS + 1):
            door("/step", {"step": self.step, "asks": PARTICIPANTS})
            for who, program in programs.items():
                seen, self.told[who] = self.told[who], []
                seat = {"account": self.accounts[who], "sent": self.sent[who]} if who in TRADERS else {}
                program.stdin.write(json.dumps({"time": self.time, **seat, "since": seen}) + "\n")
            # What was written since the last minute goes to the gateway only, for whoever watches.
            since, self.since = self.since, {name: [] for name in self.files}
            stands = {"time": self.time, "until": clock(STEPS), "past": self.past.hexdigest(), "since": since}
            merge(self.facts, door("/world", stands))
            actions = {who: json.loads(program.stdout.readline()) for who, program in programs.items()}
            for who, action in actions.items():
                self.write("truth.jsonl", "action", who=who, **action)
            self.minute(self.step, actions)
        self.public("close", last=self.last, at_berth=len(self.berthed))
        door("/end", None)


World().run()
