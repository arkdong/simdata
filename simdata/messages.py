"""Answers as the gateway gives them to a world, for what a branch is told instead."""

import json


def plain(body: object) -> dict:
    return {"status": 200, "content_type": "application/json", "body": json.dumps(body)}


def answer(text: str, model: str = "simdata") -> dict:
    """What a model that says TEXT answers, in the form of the Messages API."""
    message = {
        "id": "msg_simdata",
        "type": "message",
        "role": "assistant",
        "model": model,
        "content": [{"type": "text", "text": text}],
        "stop_reason": "end_turn",
        "stop_sequence": None,
        "usage": {"input_tokens": 0, "output_tokens": 0},
    }
    return plain(message)
