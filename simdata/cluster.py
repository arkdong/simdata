"""The worlds of one family on Virtax: some are booted, and the others are copies of frozen ones."""

import asyncio
import io
import tarfile
from pathlib import Path

import virtax

FAMILY = "simdata/family"
BRANCH = "simdata/branch"

# The world's files arrive as one file, written all at once, so that it is whole once it is there.
# A world that is over stays up until its history has been read.
RUN = """
until [ -e /world.tar ]; do sleep 0.05; done
mkdir /world && tar -xf /world.tar -C /world && cd /world
PYTHONHASHSEED=0 PYTHONPATH=/world/lib python3 main.py
exec sleep infinity
"""


def pack(*directories: Path) -> bytes:
    """The files of all DIRECTORIES as one tar: the same bytes for the same files."""

    def plain(entry: tarfile.TarInfo) -> tarfile.TarInfo | None:
        entry.mtime = entry.uid = entry.gid = 0
        entry.uname = entry.gname = ""
        return None if "__pycache__" in entry.name else entry

    packed = io.BytesIO()
    with tarfile.open(fileobj=packed, mode="w") as tar:
        for directory in directories:
            for path in sorted(directory.iterdir()):
                tar.add(path, path.name, filter=plain)
    return packed.getvalue()


class Cluster:
    def __init__(self, client: virtax.AsyncClient, family: str):
        self.client = client
        self.family = family
        self.labels = {FAMILY: family}
        self.network: virtax.Network | None = None
        self.start: virtax.FromOci | None = None

    async def gateway(self) -> str:
        return f"http://{(await self.client.host_service.get('gateway')).at}"

    async def open(self, image: str) -> None:
        """Makes what the family's worlds share: a network, and a boot disk that each has a copy of."""
        self.network = await self.client.network.create(name=self.family, labels=self.labels)
        self.start = await self.client.image.oci(image, labels=self.labels)

    def _described(self, branch: str) -> dict:
        # The labels tell the gateway which branch a machine is. No world can reach anything but the gateway.
        net = virtax.NetDevice(network=self.network.id, name="net", egress=False)
        return {"name": f"{self.family}-{branch}", "labels": self.labels | {BRANCH: branch}, "devices": [net]}

    async def _disk(self, disk: virtax.DiskId) -> virtax.DiskId:
        return (await self.client.disk.copy(disk, labels=self.labels, wait=True)).id

    async def boot(self, branch: str, files: bytes, *, cpus: int = 1, memory: int = 1 << 30) -> virtax.Placed:
        """A new world, from its beginning."""
        arrival = await self.client.machine.create(
            virtax.FromOci(disk=await self._disk(self.start.disk), says=self.start.says),
            cpus=cpus,
            memory=memory,
            command=["sh", "-c", RUN],
            services=[virtax.UsesService(service="simdata", config={"gateway": await self.gateway()})],
            wait=True,
            **self._described(branch),
        )
        await self.client.fs.write(arrival.machine.id, "/world.tar", files)
        return arrival.machine

    async def freeze(self, machine: virtax.Placed, name: str) -> virtax.Point:
        """A point of the machine, which runs on."""
        return await self.client.machine.capture(machine.id, name=f"{self.family}-{name}", labels=self.labels, wait=True)

    async def copy(self, point: virtax.Point, branch: str) -> virtax.Placed:
        """A new world that carries on from the point as another branch."""
        boot = next(disk.disk for disk in point.disks if disk.name == "boot")
        start = virtax.FromPoint(point=point.id, disk=await self._disk(boot))
        return (await self.client.machine.create(start, wait=True, **self._described(branch))).machine

    async def read(self, machine: virtax.Placed, path: str) -> bytes:
        """A file of the world's."""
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
