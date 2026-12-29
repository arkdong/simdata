"""Draws what the changes in the large family did to the last price: one dot for every pair of histories that differ in one change only.

    python families/pairs.py families/large > families/large.svg

compare.py says the same pairs in figures.
"""

import json
import sys
from pathlib import Path
from statistics import mean, quantiles

CHANGES = {
    "lost-records": "the feed loses seven ships",
    "slow-port": "seven ships never come",
    "divert": "five ships are sent away",
    "register-0940": "the port says at 09:40 how many are in",
    "register-0942": "the same at 09:42",
    "register-0944": "the same at 09:44",
    "no-maker": "the market maker stops quoting",
}
CHANCE = {
    "another-story": "the reporter is asked once more",
    "other-replies": "the traders are asked once more",
}
INK, SOFT, HELD, HAIR, PLANE = "#15181e", "#5c6370", "#8f96a3", "#e7e9ed", "#f1f2f5"
ABOVE, BELOW = "#2a78d6", "#e0661a"
WIDTH, LEFT, RIGHT, END = 960, 290, 876, 936  # the picture, the plot, and where the averages end
TOP, HIGH, APART = 84, 60, 24
LEAST, MOST = -125, 100  # cents
DOT = 2.2
# Where a dot may stand: at its place, or a little beside it if others are there already.
FREE = sorted(((x / 2, y / 2) for x in range(-6, 7) for y in range(-60, 61)), key=lambda free: 2 * abs(free[0]) + abs(free[1]))


def pairs(family: Path) -> dict[str, list[tuple[int, tuple[str, ...]]]]:
    """For every change, how much higher each history with it closes than its twin without it, and what had been changed before."""
    last = {}
    for history in json.loads((family / "manifest.json").read_text())["histories"]:
        changes = tuple(history["name"].split(".")) if "parent" in history else ()
        last[changes] = json.loads((family / history["name"] / "feed.jsonl").read_text().splitlines()[-1])["last"]
    found: dict[str, list[tuple[int, tuple[str, ...]]]] = {}
    for changes, price in last.items():
        for at, change in enumerate(changes):
            before, after = changes[:at], changes[at + 1 :]
            found.setdefault(change, []).append((price - last[before + after], before))
    return found


def across(cents: float) -> float:
    return LEFT + (RIGHT - LEFT) * (cents - LEAST) / (MOST - LEAST)


def signed(cents: float) -> str:
    return f"{round(cents):+d}".replace("-", "−") if round(cents) else "0"


def text(x: float, y: float, words: str, more: str = "") -> str:
    return f'<text x="{x:.1f}" y="{y:.1f}"{more}>{words}</text>'


def row(change: str, words: str, found: list[tuple[int, tuple[str, ...]]], y: float) -> list[str]:
    drawn = [text(24, y - 3, change, ' class="name"'), text(24, y + 14, words)]
    # The pairs that closed at the same price are one disc, as large as they are many.
    same = sum(cents == 0 for cents, _ in found)
    drawn.append(f'<circle cx="{across(0):.1f}" cy="{y}" r="{DOT * same**0.5:.1f}" fill="{HELD}"/>')
    placed: list[tuple[float, float]] = []
    for cents, before in sorted(found, key=lambda pair: abs(pair[0])):
        if cents:
            spots = ((across(cents) + beside, y + up) for beside, up in FREE)
            x, up = next(s for s in spots if all((s[0] - a) ** 2 + (s[1] - b) ** 2 >= (2 * DOT + 0.3) ** 2 for a, b in placed))
            placed.append((x, up))
            corrects = change.startswith("register") and before == ("lost-records",)
            drawn.append(f'<circle cx="{x:.1f}" cy="{up:.1f}" r="{DOT}" fill="{INK if corrects else ABOVE if cents > 0 else BELOW}"/>')
    average = mean(cents for cents, _ in found)
    drawn.append(f'<path d="M{across(average):.1f} {y - 20}v40" stroke="{INK}" stroke-width="2"/>')
    return [*drawn, text(END, y + 5, signed(average), ' class="name" text-anchor="end"')]


def draw(family: Path) -> str:
    found = pairs(family)
    rows = CHANGES | CHANCE
    middle = {change: TOP + HIGH * (at + 0.5) + (APART if change in CHANCE else 0) for at, change in enumerate(rows)}
    low = TOP + HIGH * len(rows) + APART
    # Nine in ten of the pairs in which a model was only asked once more lie between these two.
    least, *_, most = quantiles([cents for change in CHANCE for cents, _ in found[change]], n=20)
    title = "What each change did to the last price, in cents"
    drawn = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {WIDTH} {low + 34}" width="{WIDTH}" height="{low + 34}" role="img">',
        f"<title>{title}</title>",
        f"<style>text {{ font: 13px Geist, 'Segoe UI', system-ui, sans-serif; fill: {SOFT} }} .name {{ font-weight: 600; fill: {INK} }} .title {{ font-weight: 600; font-size: 20px; fill: {INK} }}</style>",
        f'<rect width="{WIDTH}" height="{low + 34}" fill="#ffffff"/>',
        text(24, 40, title, ' class="title"'),
        f'<rect x="{across(least):.1f}" y="{TOP}" width="{across(most) - across(least):.1f}" height="{low - TOP}" fill="{PLANE}"/>',
        text(across((least + most) / 2), TOP - 8, "chance, 9 of 10 pairs", ' text-anchor="middle"'),
        text(END, TOP - 8, "average", ' text-anchor="end"'),
    ]
    for cents in (-100, -50, 0, 50, 100):
        drawn.append(f'<path d="M{across(cents):.1f} {TOP}V{low}" stroke="{HAIR if cents else HELD}"/>')
        drawn.append(text(across(cents), low + 20, signed(cents) if cents else "same price", ' text-anchor="middle"'))
    drawn.append(f'<path d="M24 {TOP + HIGH * len(CHANGES) + APART // 2}H{END}" stroke="{HAIR}"/>')
    for change, words in rows.items():
        drawn += row(change, words, found[change], middle[change])
    drawn.append(text(across(38), middle["register-0940"] - 13, "only the records were lost", ' class="name"'))
    return "\n".join([*drawn, "</svg>\n"])


if __name__ == "__main__":
    print(draw(Path(sys.argv[1])), end="")
