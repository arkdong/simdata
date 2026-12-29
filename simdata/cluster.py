"""The worlds of one family on Virtax: some are booted, and the others are copies of frozen ones."""

import asyncio

import virtax

from .world import World

FAMILY = "simdata/family"
BRANCH = "simdata/branch"

# The world's files arrive as one file, written all at once, so that it is whole once it is there.
# Its packages are compiled here once, and not again by every program that loads them.
# A world that breaks down says why. One that is over stays up until its history has been read.
RUN = """
until [ -e /world.tar ]; do sleep 0.05; done
mkdir /world && tar -xf /world.tar -C /world && cd /world
[ ! -e lib ] || python3 -m compileall -q lib
PYTHONHASHSEED=0 PYTHONPATH=/world/lib python3 main.py 2>/said || python3 -c '
import json, urllib.request
why = json.dumps("it broke down: " + open("/said").read()[-2000:]).encode()
urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:4141/end", why, {"content-type": "application/json"}))
'
exec sleep infinity
"""


class Cluster:
    def __init__(self, client: virtax.AsyncClient, family: str):
        self.client = client
        self.family = family
        self.labels = {FAMILY: family}

    async def gateway(self) -> str:
        return f"http://{(await self.client.host_service.get('gateway')).at}"

    async def open(self, world: World) -> None:
        """Makes what the machines of the family share: a network, and a boot disk that each has a copy of."""
        self.world = world
        self.network = await self.client.network.create(name=self.family, labels=self.labels)
        self.start = await self.client.image.oci(world.image, labels=self.labels)

    def _described(self, branch: str) -> dict:
        # The labels tell the gateway which branch a machine is. No world can reach anything but the gateway.
        net = virtax.NetDevice(network=self.network.id, name="net", egress=False)
        return {"name": f"{self.family}-{branch}", "labels": self.labels | {BRANCH: branch}, "devices": [net]}

    async def _disk(self, disk: virtax.DiskId) -> virtax.DiskId:
        return (await self.client.disk.copy(disk, labels=self.labels, wait=True)).id

    async def boot(self, branch: str) -> virtax.Placed:
        """The world in a new machine, from its beginning."""
        arrival = await self.client.machine.create(
            virtax.FromOci(disk=await self._disk(self.start.disk), says=self.start.says),
            cpus=self.world.cpus,
            memory=self.world.memory,
            command=["sh", "-c", RUN],
            services=[virtax.UsesService(service="simdata", config={"gateway": await self.gateway()})],
            wait=True,
            **self._described(branch),
        )
        await self.client.fs.write(arrival.machine.id, "/world.tar", self.world.files)
        return arrival.machine

    async def freeze(self, machine: virtax.Placed, name: str) -> virtax.Point:
        """A point of the machine, which runs on."""
        return await self.client.machine.capture(machine.id, name=f"{self.family}-{name}", labels=self.labels, wait=True)

    async def copy(self, point: virtax.Point, branch: str) -> virtax.Placed:
        """A new machine that carries on from the point as another branch."""
        boot = next(disk.disk for disk in point.disks if disk.name == "boot")
        start = virtax.FromPoint(point=point.id, disk=await self._disk(boot))
        return (await self.client.machine.create(start, wait=True, **self._described(branch))).machine

    async def forget(self, point: virtax.Point) -> None:
        """Removes the point. Copies of it that run keep what they share with it."""
        await self.client.point.remove(point.id)

    async def read(self, machine: virtax.Placed, path: str) -> bytes:
        """A file that the world has written."""
        async with await self.client.fs.read(machine.id, path) as pieces:
            return b"".join([piece.bytes async for piece in pieces if isinstance(piece, virtax.Chunk)])

    async def remove(self, machine: virtax.Placed) -> None:
        await self.client.machine.stop(machine.id, force=True, wait=True)
        await self.client.machine.remove(machine.id, disks="all")

    async def clear(self) -> None:
        """Removes everything of the family from the cluster, whoever made it."""
        ours = {"labels": self.labels}
        await asyncio.gather(*[self.remove(machine) for machine in await self.client.machine.list(**ours)])
        for kind in (self.client.point, self.client.disk, self.client.network):
            await asyncio.gather(*[kind.remove(one.id) for one in await kind.list(**ours)])
