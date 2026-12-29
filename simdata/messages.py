"""Answers as the gateway gives them to a world, for what a branch is told instead."""

import json


def plain(body: object) -> dict:
    return {"status": 200, "content_type": "application/json", "body": json.dumps(body)}


def text(said: str) -> dict:
    return {"type": "text", "text": said}


def answer(block: dict, model: str = "simdata") -> dict:
    """What a model answers that says one thing or uses one tool, in the form of the Messages API."""
    message = {
        "id": "msg_simdata",
        "type": "message",
        "role": "assistant",
        "model": model,
        "content": [block],
        "stop_reason": "tool_use" if block["type"] == "tool_use" else "end_turn",
        "stop_sequence": None,
        "usage": {"input_tokens": 0, "output_tokens": 0},
    }
    return plain(message)
