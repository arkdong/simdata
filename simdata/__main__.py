"""Grows families of market histories from one running world, on Virtax."""

import argparse
import asyncio
import hashlib
import json
import os
import secrets
import statistics
import subprocess
import sys
import tomllib
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from importlib.metadata import version
from pathlib import Path

import virtax

from . import standin
from .check import check
from .cluster import Cluster, pack
from .export import manifest, write
from .family import Family
from .gateway import Gateway
from .grow import Grower
from .proofs import prove

CLAUDE = "https://api.anthropic.com"
PYTHON = "docker.io/library/python:3.13-slim"


def packages(world: Path, made_of: dict) -> Path:
    """The Python packages of a world, for the Python in its image: a world's machine cannot fetch any."""
    wanted = json.dumps([made_of["python"], made_of["packages"]])
    cache = Path.home() / ".cache" / "simdata" / hashlib.sha256(wanted.encode()).hexdigest()[:16]
    if not cache.exists():
        install = [sys.executable, "-m", "pip", "install", "--quiet", "--no-compile", "--only-binary=:all:"]
        target = ["--python-version", made_of["python"], "--platform", "manylinux2014_x86_64", "--target", f"{cache}/lib"]
        subprocess.run([*install, *target, *made_of["packages"]], check=True)
    return cache


@asynccontextmanager
async def cluster_for(name: str) -> AsyncIterator[tuple[Cluster, Gateway]]:
    """A family's place on the cluster and at the gateway. Whatever happens, nothing of it stays."""
    async with virtax.AsyncClient() as client:
        cluster = Cluster(client, f"{name}-{secrets.token_hex(3)}")
        gateway = Gateway(await cluster.gateway(), cluster.family)
        try:
            yield cluster, gateway
        finally:
            await cluster.clear()
            await gateway.close()


async def run_check(args: argparse.Namespace) -> None:
    async with cluster_for("simdata-check") as (cluster, gateway):
        await gateway.open(None)
        await cluster.open(args.image)
        await check(cluster, gateway)


async def grow(args: argparse.Namespace) -> None:
    family = Family.read(args.family)
    made_of = tomllib.loads((family.world / "world.toml").read_text())
    if args.stand_in:
        model, upstream = "stand-in", {"url": standin.serve(family.world), "key": ""}
    else:
        model, upstream = CLAUDE, {"url": CLAUDE, "key": os.environ["ANTHROPIC_API_KEY"]}

    world = pack(family.world, packages(family.world, made_of))
    async with cluster_for(family.name) as (cluster, gateway):
        await gateway.open(upstream)
        await cluster.open(args.image or made_of["image"])
        grower = Grower(cluster, gateway, family, world)
        await grower.grow()
        print(f"{len(grower.histories)} worlds have run to their end; now each is run again from its beginning", flush=True)
        replays = [await grower.replay(history) for _, history in sorted(grower.histories.items())]

    said = manifest(
        grower,
        {"world": hashlib.sha256(world).hexdigest(), "image": made_of["image"], "model": model, "virtax": version("virtax")},
    )
    proofs = prove(grower.histories, replays)
    report = {
        "proofs": {what: f"{sum(held)} of {len(held)}" for what, held in proofs.items()},
        "seconds": {what: {"median": statistics.median(taken), "all": taken} for what, taken in grower.times.taken.items()},
    }
    write(args.out, grower, said, report)
    for history in said["histories"]:
        print(f"{history['sha256']['feed.jsonl'][:12]}  {history['name']}")
    for what, held in report["proofs"].items():
        print(f"{held:>8}  {what}")
    for what, taken in report["seconds"].items():
        print(f"{taken['median']:8.3f} s  {what}, median of {len(taken['all'])}")
    if not all(all(held) for held in proofs.values()):
        sys.exit("The family does not hold.")


def main() -> None:
    parser = argparse.ArgumentParser(prog="simdata", description=__doc__)
    commands = parser.add_subparsers(required=True)

    checking = commands.add_parser("check", help="see that this server can freeze and copy a waiting program")
    checking.add_argument("--image", default=PYTHON, help="what the machine boots from; it needs Python")
    checking.set_defaults(run=run_check)

    growing = commands.add_parser("grow", help="grow a family of histories")
    growing.add_argument("family", type=Path, help="the family's TOML file")
    growing.add_argument("--out", type=Path, required=True, help="the new directory for the histories")
    growing.add_argument("--stand-in", action="store_true", help="ask the world's stand-in instead of Claude")
    growing.add_argument("--image", help="boot from another image than the world names")
    growing.set_defaults(run=grow)

    args = parser.parse_args()
    asyncio.run(args.run(args))


if __name__ == "__main__":
    main()
