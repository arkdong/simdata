"""A world on disk: programs, and a world.toml that says what kind of machine they run in."""

import hashlib
import io
import json
import subprocess
import sys
import tarfile
import tomllib
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class World:
    directory: Path
    image: str
    cpus: int
    memory: int
    """In bytes."""
    files: bytes
    """All that is put into its machine, as one tar."""
    sha256: str
    """Of what is in the directory. Its world.toml names every package with its version."""

    @classmethod
    def read(cls, directory: Path, image: str | None = None) -> "World":
        said = tomllib.loads((directory / "world.toml").read_text())
        packages = said.get("packages", [])
        files = pack(directory, *([installed(said["python"], packages)] if packages else []))
        own = hashlib.sha256(pack(directory)).hexdigest()
        return cls(directory, image or said["image"], said["cpus"], said["memory_mib"] << 20, files, own)


def installed(python: str, packages: list[str]) -> Path:
    """A directory with the packages in lib, for a world's own Python: its machine cannot fetch any."""
    wanted = hashlib.sha256(json.dumps([python, packages]).encode()).hexdigest()
    cache = Path.home() / ".cache" / "simdata" / wanted[:16]
    if not cache.exists():
        install = [sys.executable, "-m", "pip", "install", "--quiet", "--no-compile", "--only-binary=:all:"]
        target = ["--python-version", python, "--platform", "manylinux2014_x86_64", "--target", f"{cache}/lib"]
        subprocess.run([*install, *target, *packages], check=True)
    return cache


def pack(*directories: Path) -> bytes:
    """The files of all DIRECTORIES as one tar: the same bytes for the same files."""

    def plain(entry: tarfile.TarInfo) -> tarfile.TarInfo | None:
        entry.mtime = entry.uid = entry.gid = 0
        entry.uname = entry.gname = ""
        entry.mode = 0o755 if entry.isdir() or entry.mode & 0o100 else 0o644
        return None if "__pycache__" in entry.name else entry

    packed = io.BytesIO()
    with tarfile.open(fileobj=packed, mode="w") as tar:
        for directory in directories:
            for path in sorted(directory.iterdir()):
                tar.add(path, path.name, filter=plain)
    return packed.getvalue()
