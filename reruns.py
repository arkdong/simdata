"""Compares the checksum of every world that was run again with the one from its first run.

    python3 reruns.py runs/let-go-large/events.jsonl
"""

import json
import sys

sums = {event["branch"]: event["sum"] for event in map(json.loads, open(sys.argv[1])) if event["kind"] == "ends"}
again = [name for name in sums if name.startswith("again-")]
same = sum(sums[name] == sums[name.removeprefix("again-")] for name in again)
print(f"{same} of {len(again)} reruns have the checksum of their world, of {len(sums) - len(again)} worlds")
