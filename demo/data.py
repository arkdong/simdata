"""Makes the demo's file from a recorded family: which world ran when, its prices, and what the model answered.

    python3 demo/data.py families/large > run.json

All of it is in events.jsonl too, which is twenty times as large. What stands in one history is read from its own files.
"""

import json
import sys
from pathlib import Path


def words(said: list[dict]) -> str | None:
    """An answer in few words: what was decided, and why. Or the code that a trader wrote, after a "»"."""
    cells = [block["input"].get("code", "").strip() for block in said if block["type"] == "tool_use"]
    if cells:
        # A trader that has written its program mostly just calls it.
        return "»" + cells[0][:170] if len(cells[0]) > 40 else None
    text = " ".join(block["text"] for block in said if block["type"] == "text")
    try:
        answer = json.loads(text)
    except ValueError:
        return text
    if "side" in answer:
        order = f'{answer["side"]}s {answer.get("shares")} at {answer.get("price", 0) / 100:.2f}' if answer["side"] in ("buy", "sell") else "sends no order"
        return f'{order}. {answer.get("why", "")}'
    if "divert" in answer:
        return f'{"sends away " + ", ".join(answer["divert"]) if answer["divert"] else "sends nobody away"}. {answer.get("why", "")}'
    return answer.get("headline") or "reports nothing"


def run(family: Path) -> dict:
    worlds: dict[str, dict] = {}
    given, asked, answers, first = [], [], [], {}
    for line in (family / "events.jsonl").open():
        event = json.loads(line)
        kind, at, name = event["kind"], round(event["at"], 1), event.get("branch")
        if kind == "family":
            first = event
        elif kind in ("boots", "copies"):
            worlds[name] = {"name": name, "from": at, "at": {}, "froze": [], "price": {}}
        elif kind == "runs":
            worlds[name]["ready"] = at
        elif kind == "minute":
            worlds[name]["at"][event["step"]] = at
            prices(worlds[name], event["world"].get("since", {}))
        elif kind == "ends":
            worlds[name]["to"] = at
            if not name.startswith("again-"):
                prices(worlds[name], event["since"])
        elif kind == "frozen":
            worlds[name]["froze"].append([event["step"], at])
        elif kind == "told" and event["source"] != "change":
            given.append(at)
            if event["source"] == "model":
                asked.append(at)
                if say := words(event["said"]):
                    answers.append([at, name, event["step"], event["who"], say[:171]])
        elif kind == "report":
            end = {"proofs": event["proofs"], "end": at}
    for world in worlds.values():
        if world["name"].startswith("again-"):
            del world["price"], world["froze"]
    return {"began": first["began"], **end, "given": given, "asked": asked, "answers": answers, "worlds": list(worlds.values())}


def prices(world: dict, since: dict) -> None:
    for line in since.get("feed.jsonl", []):
        if "last" in line:
            hour, minute = line["time"].split(":")
            world["price"][int(hour) * 60 + int(minute) - 570] = line["last"]


if __name__ == "__main__":
    json.dump(run(Path(sys.argv[1])), sys.stdout, separators=(",", ":"))
