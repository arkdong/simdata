# Guide for AI agents

SimData freezes a Virtax machine in which several AI agents wait for a model's answer, forks it, and changes one thing in each fork. It makes families of market histories that differ by one known cause. It is an entry to the Virtax holiday hackathon.

Read [README.md](README.md) first. This file adds what helps to review the code, check the claims, or change something.

## Words

| Word | Meaning |
| --- | --- |
| world | One simulated market in one Virtax machine: an exchange and five agents |
| step | One minute of the market. Step 0 is 09:30, a world has 16 |
| freeze | A step at which a world is captured as a Virtax point while every agent waits |
| copy, fork | A machine started from a point. The code says copy, the documents say fork |
| branch | A world's name at the gateway and in its machine's labels |
| change | What one branch is told differently: `world`, `answers` or `fresh` |
| history | What a world wrote: `feed.jsonl` (public) and `truth.jsonl` (the answer key) |
| family | All histories that come from one world, and the TOML file that describes them |
| record | The model's answers of a family, from which it can be grown again without a model |
| stand-in | Simple rules that play the agents instead of a model |

## Read the code in this order

About 2,000 lines matter. The rest is the viewer.

1. [`services/src/bin/gateway.rs`](services/src/bin/gateway.rs): the host service. `ask` is the heart of it: who is calling, what this branch is told, when it is let go. `Progress::waits_at` defines the moment of a freeze.
2. [`services/src/bin/guest.rs`](services/src/bin/guest.rs): the guest service. `Door::send` asks until there is an answer, and starts again when `hook` says that the machine was started from a point.
3. [`simdata/grow.py`](simdata/grow.py): the controller. `Grower._live` runs one world and starts its forks. `Room` bounds the machines and the points. `Grower._again` is the rerun without a fork.
4. [`simdata/cluster.py`](simdata/cluster.py): every call to Virtax.
5. [`simdata/proofs.py`](simdata/proofs.py): what is checked after each run.
6. [`worlds/morrow/main.py`](worlds/morrow/main.py), [`participant.py`](worlds/morrow/participant.py), [`notebook.py`](worlds/morrow/notebook.py): the market.
7. [`server/up`](server/up): the cluster's configuration, with both services.

## Check the claims

Without a server, a key or a package (Python 3.11 or later):

```sh
python3 families/verify.py                                  # about a second. Exits with 1 if anything does not hold
python3 families/compare.py families/large                  # what each change did to the last price
python3 families/compare.py families/large register-0940    # one change, by what had been changed before it
```

`verify.py` marks each line `files` when it is worked out from the histories themselves, and `run` when it rests on what a run on Virtax wrote down.

| Claim | Code | Evidence in this repository | How far it can be checked here |
| --- | --- | --- | --- |
| Histories share their past up to the freeze | `Grower._live` | `feed.jsonl`, `truth.jsonl` | Fully: `verify.py` compares every line |
| 178 of 178 forks without a change are identical | `History.same`, `prove` | `events.jsonl`: `ends` lines with a checksum for each world | The checksums are compared. Making them needs a run |
| 370 of 370 worlds are the same without a fork | `Grower._again` | `families/large/rerun.json` | A report only. `events.jsonl` has the checksums of 32 of them |
| No difference without a cause | `proofs.caused` | `proofs` in `report.json` and `rerun.json` | A report only |
| 10,056 answers were given, and the model was asked for 2,621 | `Family::answer` in `gateway.rs`, `Grower.answers` | `answers` in `families/large/report.json`, `answers.jsonl.xz` | `verify.py` counts the 2,621 on record. The 10,056 is a report only |
| 5 minutes by forking, 43 from the beginning | `Times` | `seconds` in `families/large/rerun.json`, every single value | A report only |
| The port's count lifts the price in 18 of 144 pairs, all where the feed had lost ships | `families/compare.py` | `feed.jsonl` | Fully: `verify.py` counts them |
| A family grows again byte for byte, without a key | `--record` | `manifest.json`, and [a run on GitHub](https://github.com/arkdong/simdata/actions/runs/52983516510) | Needs a server: see below |
| Memory and storage figures | | [docs/measurements.md](docs/measurements.md) | Read on the server, no log is kept |

On a Linux server with KVM and kernel 6.17 or later, after the setup in the README:

```sh
simdata check
simdata grow families/small.toml --out runs/small --record families/small    # 3 minutes, no key
diff families/small/manifest.json runs/small/manifest.json                   # prints nothing
```

[`.github/workflows/family.yml`](.github/workflows/family.yml) does the same on one of GitHub's own runners, started by hand, also in a fork of this repository. It installs Virtax, grows the small family with the stand-in and from the record, and compares the manifests. [This run](https://github.com/arkdong/simdata/actions/runs/52983516510) of 31 December 2026 passed. The figures in the documents come from the machine described in the measurements.

There are no unit tests. The checks that every run makes on its own result take their place.

## When you change something

- **`worlds/morrow/` is part of the record.** Its checksum is in both manifests. Any change to a file there makes `verify.py` and the `diff` above fail until both families are grown again and replaced.
- **Changing what an agent is asked** (the prompts in `participant.py`, or the lines that `main.py` writes) makes the recorded answers useless. New ones need a model, and cost about a dollar.
- **Do not edit `families/small/` or `families/large/` by hand.** `simdata grow` writes them, except `rerun.json`, which is the `report.json` of a later run.
- **A world must be deterministic once its answers are given:** no clock, no unseeded randomness, no order that depends on threads.
- **`simdata.view` and the scripts in `families/` use the standard library only,** so that they run right after `git clone`.
- **Every agent asks in each step without waiting for another's answer.** Otherwise the world never comes to rest, and the freeze waits for ever.
- `ANTHROPIC_API_KEY` is read only when a family is grown with neither `--record` nor `--stand-in`. That costs money.
- Pinned versions: Virtax 0.1.26, and the packages in `worlds/morrow/world.toml`.

Check a change with `python3 families/verify.py`, `cargo check --manifest-path services/Cargo.toml` and, on a server, `simdata check` and the small family.
