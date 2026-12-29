"""Draws a grown family of Morrow Ports: for every freeze, how the price went on there and in each changed copy.

    python families/draw.py runs/small > small.svg
"""

import json
import sys
from html import escape
from pathlib import Path

HUES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
INK, QUIET, AXIS, GRID = "#191919", "#666666", "#c2c2c2", "#e7e7e7"
WIDE, HIGH = 400, 190  # one plot
LEFT, TOP, GAP = 64, 96, 72


def draw(family: Path) -> str:
    """The picture of an exported family, as SVG."""
    histories = json.loads((family / "manifest.json").read_text())["histories"]
    books = {}
    for history in histories:
        feed = map(json.loads, (family / history["name"] / "feed.jsonl").read_text().splitlines())
        books[history["name"]] = [(line["time"], line["last"]) for line in feed if line["kind"] == "book"]
    freezes: dict[tuple[int, str], list[dict]] = {}
    for history in histories:
        if "parent" in history:
            freezes.setdefault((history["change"]["step"], history["parent"]), []).append(history)
    # The changes that are made most often come first, and keep their colour in every plot.
    changes = [one["change"]["name"] for _, copies in sorted(freezes.items(), reverse=True) for one in copies]
    hues = dict(zip(dict.fromkeys(changes), HUES))

    prices = [price for book in books.values() for _, price in book]
    low, high = min(prices) // 50 * 50, -(-max(prices) // 50) * 50
    times = [time for time, _ in next(iter(books.values()))]

    def across(step: int) -> float:
        return WIDE * step / (len(times) - 1)

    def up(price: int) -> float:
        return HIGH * (high - price) / (high - low)

    def line(book: tuple[tuple[str, int], ...], since: int, hue: str) -> str:
        points = " ".join(f"{across(step):.1f},{up(price):.1f}" for step, (_, price) in enumerate(book) if step >= since)
        return f'<polyline points="{points}" fill="none" stroke="{hue}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'

    def text(x: float, y: float, said: str, more: str = "") -> str:
        return f'<text x="{x:.1f}" y="{y:.1f}" {more}>{escape(said)}</text>'

    plots = []
    for number, ((step, parent), copies) in enumerate(sorted(freezes.items(), key=lambda freeze: (freeze[0][0], freeze[0][1]))):
        plot = [text(0, -36, f"{parent}, frozen at {times[step]}", 'class="name"')]
        # Copies whose price went the same way share a line.
        ways = {tuple(books[parent]): ["went on"]}
        for one in copies:
            ways.setdefault(tuple(books[one["name"]]), []).append(one["change"]["name"])
        x = 0.0
        for names in ways.values():
            hue, name = hues.get(names[0], QUIET), " = ".join(names)
            plot.append(f'<line x1="{x:.1f}" x2="{x + 14:.1f}" y1="-18" y2="-18" stroke="{hue}" stroke-width="3"/>')
            plot.append(text(x + 19, -14, name))
            x += 34 + 6.3 * len(name)
        for price in range(low, high + 1, 50):
            plot.append(f'<line x2="{WIDE}" y1="{up(price):.1f}" y2="{up(price):.1f}" stroke="{AXIS if price == low else GRID}"/>')
            plot.append(text(-8, up(price) + 4, f"{price / 100:.2f}", 'text-anchor="end"'))
        for tick in range(0, len(times), 5):
            plot.append(text(across(tick), HIGH + 18, times[tick], 'text-anchor="middle"'))
        # What was already decided when the machine was frozen is the same in all of them.
        fork = step - 1
        plot += [line(book, 0 if names[0] == "went on" else fork, hues.get(names[0], QUIET)) for book, names in ways.items()]
        there = f'cx="{across(fork):.1f}" cy="{up(books[parent][fork][1]):.1f}"'
        plot.append(f'<circle {there} r="4.5" fill="{INK}" stroke="#ffffff" stroke-width="2"/>')
        column, row = number % 2, number // 2
        at = f"{LEFT + column * (WIDE + GAP)} {TOP + 40 + row * (HIGH + 112)}"
        plots.append(f'<g transform="translate({at})">{"".join(plot)}</g>')

    rows = (len(freezes) + 1) // 2
    width, height = LEFT + 2 * WIDE + GAP + 24, TOP + rows * (HIGH + 112) - 20
    title = f"One past, {len(histories)} histories"
    under = "The share's price in dollars. Each plot is one frozen machine (the dot) and what became of it and its copies."
    return "\n".join(
        [
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img">',
            f"<title>{escape(title)}</title>",
            f"<style>text {{ font: 12px system-ui, sans-serif; fill: {QUIET} }} .name {{ font-weight: 600; font-size: 13px; fill: {INK} }} .title {{ font-weight: 600; font-size: 20px; fill: {INK} }}</style>",
            f'<rect width="{width}" height="{height}" fill="#ffffff"/>',
            text(24, 36, title, 'class="title"'),
            text(24, 58, under),
            *plots,
            "</svg>\n",
        ]
    )


if __name__ == "__main__":
    print(draw(Path(sys.argv[1])), end="")
