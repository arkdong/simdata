"""Grows families of market histories from one running world, on Virtax."""

import argparse
import asyncio
import json
import os
import secrets
import signal
import statistics
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from importlib.metadata import version
from pathlib import Path

import virtax

from . import export, standin, view
from .check import check
from .cluster import Cluster
from .family import Family
from .gateway import Gateway
from .grow import Grower
from .journal import Journal
from .proofs import prove
from .world import World

CLAUDE = "https://api.anthropic.com"
WORLDS = Path(__file__).parent.parent / "worlds"


@asynccontextmanager
async def opened(name: str, world: World, upstream: dict | None, record: list[dict] = ()) -> AsyncIterator[tuple[Cluster, Gateway]]:
    """A family's place on the cluster and at the gateway. Nothing of it stays, whatever happens inside."""
    asyncio.get_running_loop().add_signal_handler(signal.SIGTERM, asyncio.current_task().cancel)
    async with virtax.AsyncClient() as client:
        cluster = Cluster(client, f"{name}-{secrets.token_hex(3)}")
        gateway = Gateway(await cluster.gateway(), cluster.family)
        try:
            await gateway.open(upstream, record)
            await cluster.open(world)
            yield cluster, gateway
        finally:
            await cluster.clear()
            await gateway.close()


async def run_check(args: argparse.Namespace) -> None:
    async with opened("simdata-check", World.read(WORLDS / "toy", args.image), None) as (cluster, gateway):
        await check(cluster, gateway)


async def grow(args: argparse.Namespace) -> None:
    family = Family.read(args.family)
    world = World.read(family.world, args.image)
    upstream, record = None, []
    if args.record:
        record = export.record(args.record)
    elif args.stand_in:
        upstream = {"url": standin.serve(family.world), "key": ""}
    else:
        upstream = {"url": CLAUDE, "key": os.environ["ANTHROPIC_API_KEY"]}

    with Journal(args.out) as journal:
        freezes = [{"step": freeze.step, "changes": [change.described() for change in freeze.changes]} for freeze in family.freezes]
        began = datetime.now(UTC).isoformat(timespec="seconds")
        journal.write("family", name=family.name, began=began, freezes=freezes, machines=args.at_once, reruns=args.reruns)
        async with opened(family.name, world, upstream, record) as (cluster, gateway), journal.following(gateway):
            grower = Grower(cluster, gateway, family, args.at_once, journal)
            await grower.grow()
            made_of = {"world": world.sha256, "image": world.image, "virtax": version("virtax")}
            for history in export.write(args.out, grower, made_of)["histories"]:
                print(f"{history['sha256']['feed.jsonl'][:12]}  {history['name']}")
            print(f"{len(grower.histories)} worlds have run to their end. Now they are run from their beginning.", flush=True)
            again = await grower.replay(args.reruns)

        proofs = prove(grower.histories, again)
        report = {
            "proofs": {what: f"{sum(held)} of {len(held)}" for what, held in proofs.items()},
            "answers": grower.answers(),
            "seconds": {what: {"median": statistics.median(taken), "all": taken} for what, taken in grower.times.taken.items()},
            "at once": args.at_once,
        }
        (args.out / "report.json").write_text(json.dumps(report, indent=2) + "\n")
        journal.write("report", **report)
    for what, held in report["proofs"].items():
        print(f"{held:>8}  {what}")
    print("{given:>8}  answers were given to participants, and a model was asked for {asked for}".format(**report["answers"]))
    for what, taken in report["seconds"].items():
        print(f"{taken['median']:8.3f} s  {what}" + (f", median of {len(taken['all'])}" if len(taken["all"]) > 1 else ""))
    if not all(all(held) for held in proofs.values()):
        sys.exit("This is not a family: what has to hold does not.")


def main() -> None:
    parser = argparse.ArgumentParser(prog="simdata", description=__doc__)
    commands = parser.add_subparsers(required=True)

    checking = commands.add_parser("check", help="see that this server can freeze a waiting program and copy it")
    checking.set_defaults(run=run_check)

    growing = commands.add_parser("grow", help="grow a family of histories")
    growing.set_defaults(run=grow)
    growing.add_argument("family", type=Path, help="the family's TOML file")
    growing.add_argument("--out", type=Path, required=True, help="a new directory for the histories")
    growing.add_argument("--at-once", type=int, default=os.cpu_count(), help="how many machines run at the same time")
    growing.add_argument("--reruns", type=int, help="run only so many of the worlds again from their beginning, drawn by chance")
    answers = growing.add_mutually_exclusive_group()
    answers.add_argument("--stand-in", action="store_true", help="ask the world's stand-in instead of Claude")
    answers.add_argument("--record", type=Path, help="ask no model: answer from the family in this directory")

    for command in (checking, growing):
        command.add_argument("--image", help="boot from another image than the world names")

    viewing = commands.add_parser("view", help="watch a family grow in a browser, or look at one that is done")
    viewing.set_defaults(run=None)
    viewing.add_argument("directory", type=Path, nargs="?", default=Path("runs"), help="where the families are")
    viewing.add_argument("--host", default="127.0.0.1", help="from where the pages can be opened")
    viewing.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    if not args.run:
        return view.serve(args.directory, args.host, args.port)
    try:
        asyncio.run(args.run(args))
    except (asyncio.CancelledError, KeyboardInterrupt):
        sys.exit("Stopped. Nothing of it is left on the cluster.")


if __name__ == "__main__":
    main()
