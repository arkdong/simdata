"""What has to hold before the histories of a family can be compared with each other."""

from .grow import History


def place(asked: dict) -> tuple:
    return asked["step"], asked["who"], asked["n"]


def same(one: History, other: History) -> bool:
    """Every question, every answer and every byte that the two worlds wrote are the same."""
    return one.asked == other.asked and one.files == other.files


def reached(history: History, parent: History) -> dict[str, int]:
    """The step from which each participant is shown something else than it was in the parent."""
    questions = {place(asked): asked["question"] for asked in parent.asked}
    steps: dict[str, int] = {}
    for asked in history.asked:
        if asked["question"] != questions.get(place(asked)):
            steps.setdefault(asked["who"], asked["step"])
    return steps


def caused(history: History, parent: History) -> bool:
    """The history differs from its parent only where its change was made or can have reached."""
    change = history.changes[-1]
    told = {(told["step"], told["who"], 0) for told in change.told()}
    before = {place(asked): asked for asked in parent.asked}

    def fine(asked: dict) -> bool:
        step, who, n = place(asked)
        was = before.get((step, who, n))
        if was and was["question"] == asked["question"]:
            return was["answer"] == asked["answer"] or (step, who, n) in told
        # Who is told something else may ask something else next, within the same step.
        return step > change.step or (n > 0 and (step, who, 0) in told)

    return all(fine(asked) for asked in history.asked)


def prove(histories: dict[str, History], again: list[History]) -> dict[str, list[bool]]:
    copies = [history for history in histories.values() if history.parent]
    return {
        "an unchanged copy goes on exactly like the machine it was copied from": [
            same(copy, histories[copy.parent]) for copy in copies if copy.changes[-1].nothing
        ],
        "a history made by copying equals the same history run from its beginning": [
            same(one, histories[one.name.removeprefix("again-")]) for one in again
        ],
        "nothing differs before a change, or without one": [caused(copy, histories[copy.parent]) for copy in copies],
    }
