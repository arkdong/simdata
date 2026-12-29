"""Answers in the form of the Messages API, for what a branch is told instead of the model's answer."""

import json


def answer(text: str) -> dict:
    """An answer of a model that says TEXT."""
    message = {
        "id": "msg_simdata",
        "type": "message",
        "role": "assistant",
        "model": "simdata",
        "content": [{"type": "text", "text": text}],
        "stop_reason": "end_turn",
        "stop_sequence": None,
        "usage": {"input_tokens": 0, "output_tokens": 0},
    }
    return {"status": 200, "content_type": "application/json", "body": json.dumps(message)}
