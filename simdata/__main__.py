"""The simdata command."""

import argparse
import asyncio
import secrets

import virtax

from .check import check
from .cluster import Cluster
from .gateway import Gateway

PYTHON = "docker.io/library/python:3.13-slim"


async def run(args: argparse.Namespace) -> None:
    family = f"simdata-check-{secrets.token_hex(3)}"
    async with virtax.AsyncClient() as client:
        cluster = Cluster(client, family)
        gateway = Gateway(await cluster.gateway(), family)
        await gateway.open(None)
        try:
            await check(cluster, gateway, args.image)
        finally:
            await cluster.clear()
            await gateway.close()


def main() -> None:
    parser = argparse.ArgumentParser(prog="simdata", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    checking = commands.add_parser("check", help="see that this server can freeze and copy a waiting program")
    checking.add_argument("--image", default=PYTHON, help="the image the machines boot from, with Python in it")
    asyncio.run(run(parser.parse_args()))


if __name__ == "__main__":
    main()
