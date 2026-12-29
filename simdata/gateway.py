"""The gateway as the controller sees it. Only this server may ask it; a machine may not."""

import json
from collections.abc import AsyncIterator

import httpx2


def question(asked: dict) -> tuple:
    """What a model is asked only once. After that, the same question at the same place has its answer on record."""
    return tuple(asked[part] for part in ("step", "who", "n", "draw", "question"))


class Gateway:
    """One family at the gateway."""

    def __init__(self, url: str, family: str):
        # A wait has no time limit: it ends when the world gets there.
        limits = httpx2.Limits(max_connections=None)
        self._http = httpx2.AsyncClient(timeout=None, limits=limits, trust_env=False)
        self._family = f"{url}/families/{family}"

    async def _call(self, method: str, path: str, body: object = None) -> httpx2.Response:
        answer = await self._http.request(method, self._family + path, json=body)
        if answer.is_error:
            raise RuntimeError(f"{method} {answer.url}: {answer.text}")
        return answer

    async def open(self, upstream: dict | None, record: list[dict] = ()) -> None:
        """Begins the family. Without an upstream, only what is on record is answered."""
        await self._call("PUT", "", {"upstream": upstream, "record": list(record)})

    async def close(self) -> None:
        await self._call("DELETE", "")
        await self._http.aclose()

    async def branch(self, name: str, changes: list[dict] = (), hold: list[int] = (), replay: bool = False) -> None:
        """Says what a branch is told instead of what its parent was told, and the steps it is held at.

        A replay is told only what is on record. It fails when it asks anything else.
        """
        await self._call("PUT", f"/branches/{name}", {"changes": list(changes), "hold": list(hold), "replay": replay})

    async def waits_at(self, branch: str, step: int) -> list[dict]:
        """Returns once everyone in the branch waits at the step, with all that the branch has asked."""
        return await self._log(branch, f"/waits/{step}")

    async def ends(self, branch: str) -> list[dict]:
        """Returns once the branch's world is over, with all that the branch has asked."""
        return await self._log(branch, "/ends")

    async def _log(self, branch: str, until: str) -> list[dict]:
        progress = (await self._call("GET", f"/branches/{branch}{until}")).json()
        if progress["failed"]:
            raise RuntimeError(f"{branch}: {progress['failed']}")
        return progress["asked"]

    async def watch(self) -> AsyncIterator[dict]:
        """Every question in the family from now on, once it has its answer."""
        async with self._http.stream("GET", self._family + "/watch") as told:
            async for line in told.aiter_lines():
                yield json.loads(line)

    async def forget(self, branch: str) -> None:
        """Lets go of all that was asked in the branch. Its machine must be gone."""
        await self._call("DELETE", f"/branches/{branch}")

    async def release(self, branch: str, step: int) -> None:
        await self._call("DELETE", f"/branches/{branch}/hold/{step}")
