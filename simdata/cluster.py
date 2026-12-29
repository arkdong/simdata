"""The worlds of one family on Virtax: the first is booted, and every other is a copy of a frozen one."""

import asyncio
import io
import tarfile
from pathlib import Path

import virtax

FAMILY = "simdata/family"
BRANCH = "simdata/branch"

# The world's files arrive as one file, written all at once, so that it is whole once it is there.
RUN = """
until [ -e /world.tar ]; do sleep 0.05; done
mkdir /world && tar -xf /world.tar -C /world && cd /world && exec python3 main.py
"""


def pack(*directories: Path) -> bytes:
    """A world's files as a tar, the same bytes for the same files."""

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

    async def gateway(self) -> str:
        return f"http://{(await self.client.host_service.get('gateway')).at}"

    def _described(self, branch: str) -> dict:
        # The gateway knows a machine's branch from its labels. No world can reach anything else.
        net = virtax.NetDevice(network=self.network.id, name="net", egress=False)
        return {"name": f"{self.family}-{branch}", "labels": self.labels | {BRANCH: branch}, "devices": [net]}

    async def boot(self, branch: str, image: str, files: bytes, *, cpus: int = 1, memory: int = 512 << 20) -> virtax.Placed:
        """The family's first world."""
        self.network = await self.client.network.create(name=self.family, labels=self.labels)
        door = virtax.UsesService(service="simdata", config={"gateway": await self.gateway()})
        arrival = await self.client.machine.create(
            await self.client.image.oci(image, labels=self.labels),
            cpus=cpus,
            memory=memory,
            command=["sh", "-c", RUN],
            services=[door],
            wait=True,
            **self._described(branch),
        )
        await self.client.fs.write(arrival.machine.id, "/world.tar", files)
        return arrival.machine

    async def freeze(self, machine: virtax.Placed, name: str) -> virtax.Point:
        """A point of the machine, which runs on."""
        return await self.client.machine.capture(machine.id, name=f"{self.family}-{name}", labels=self.labels, wait=True)

    async def copy(self, point: virtax.Point, branch: str) -> virtax.Placed:
        """A new world that carries on from the point, under the branch's name."""
        boot = next(disk.disk for disk in point.disks if disk.name == "boot")
        disk = await self.client.disk.copy(boot, labels=self.labels, wait=True)
        start = virtax.FromPoint(point=point.id, disk=disk.id)
        return (await self.client.machine.create(start, wait=True, **self._described(branch))).machine

    async def remove(self, machine: virtax.Placed) -> None:
        await self.client.machine.stop(machine.id, force=True, wait=True)
        await self.client.machine.remove(machine.id)

    async def clear(self) -> None:
        """Removes everything of the family from the cluster, whoever made it."""
        ours = {"labels": self.labels}
        await asyncio.gather(*[self.remove(machine) for machine in await self.client.machine.list(**ours)])
        for kind in (self.client.point, self.client.disk, self.client.network):
            await asyncio.gather(*[kind.remove(one.id) for one in await kind.list(**ours)])
