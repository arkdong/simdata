# SimData

**SimData freezes a running market in the middle of a thought, forks it, and changes one thing in each fork.** What comes out is a family of market histories that share a past and differ by one known cause. It is built on [Virtax](https://virtax.dev).

https://github.com/user-attachments/assets/cfd314af-46fb-425f-99c5-aad12505fa45

| 192 histories | 370 of 370 identical | 5 min, not 43 | 2,621 of 10,056 |
| :---: | :---: | :---: | :---: |
| from one morning, frozen and forked up to six deep | when each world is run again without a fork, byte for byte | to make them all by forking, on 4 CPUs | answers had to come from the model; forks shared the rest |

**[Try the demo](https://arkdong.github.io/simdata/)** · **[How it works](#how-it-works)** · **[Check it in a second](#check-it-in-a-second)** · **[Run it on Virtax](#run-it-on-virtax)** · **[For AI agents](AGENTS.md)** · **[What the film says](docs/video.md)**

## What it makes

Ten ships are due at a port, and five AI agents trade its share, run the port and report the news. At 09:32 the market is forked three ways.

![Three forks of one morning. Nothing changed: all ten ships dock and the price holds. Seven ships never arrive: the price falls. Seven arrive unseen: the price falls just the same.](docs/three-mornings.png)

The price falls the same way in the last two, because nobody in the open market can tell them apart. The answer key can: every history says what was changed, what was true, and whom it reached when.

With 192 histories such questions can be counted. When the port publishes how many ships it really has, the price rises by more than chance explains in 18 of 144 pairs, and **in all 18 the feed had lost the ships**. [What the families show →](docs/families.md)

## The hard part

Forking a machine is one call in Virtax. Forking one whose programs are all waiting for a model is not:

- **The connection dies.** A machine started from a point has a new address, so the open request never gets its answer.
- **Asking again spoils the comparison.** A model answers differently each time. Was it the change, or chance?
- **The state cannot be saved any other way.** Each trader rewrites its own functions in a live Python notebook. `pickle` fails on every one.

## How it works

![A running world is captured as a point. Three forks start from it, and the guest service in each asks the gateway again. The gateway holds the answers, answers by fork, and shares the rest from one model.](docs/how-it-works.svg)

1. **Hold.** The gateway holds every answer until all agents are waiting and all answers are in. Nothing in the world can move.
2. **Capture.** The controller captures a Virtax point, and lets the original go on.
3. **Fork.** One machine starts from the point for each change, and one with no change as a control.
4. **Ask again.** Virtax calls the guest service's `after-start-from-point` hook, and it sends the waiting questions again. The agents never notice.
5. **Answer by fork.** `WhoIs` and the machine's labels tell the gateway which fork is asking. That fork gets its own change.
6. **Share.** Everything else is answered from the record. The same question at the same place is put to the model once, and all forks get that answer.

The forks are then frozen and forked in turn. [The details, and the reasons →](docs/how-it-works.md)

### What it uses of Virtax

| Virtax | In SimData | Code |
| --- | --- | --- |
| **Points** | Capture a world while it waits, and fork forks after their parent is gone | [`cluster.py`](simdata/cluster.py) [`grow.py`](simdata/grow.py) |
| **Host service** | The gateway: decides who is told what, and shares the model's answers | [`gateway.rs`](services/src/bin/gateway.rs) |
| **Guest service, hook** | Keep the agents' questions, and ask them again in a fork | [`guest.rs`](services/src/bin/guest.rs) |
| **`WhoIs`, labels** | Tell forks apart, without the programs in them knowing | [`gateway.rs`](services/src/bin/gateway.rs) |
| **No egress** | Python that a model wrote runs with no way out to the internet | [`cluster.py`](simdata/cluster.py) |
| **Pools** | The youngest points are used up first, so 178 of about 300 MiB fit in 16 GiB | [`grow.py`](simdata/grow.py) `Room` |

It runs on stock Virtax 0.1.26. The agents are ordinary programs that use the official `anthropic` package.

## How it is checked

Every run checks three things, and fails if one does not hold:

| | In the large family |
| --- | :---: |
| **A fork without a change is identical** to the original: every question, every answer, every byte | 178 of 178 |
| **Forking equals running:** a world run again from its beginning, without a fork, comes out the same | 370 of 370 |
| **No difference without a cause:** before its change, a fork is told nothing that its parent was not | 369 of 369 |

[All figures, and how they were taken →](docs/measurements.md)

## Check it in a second

Both recorded families are in this repository. You need Python 3.11, and no server, key or package:

```sh
git clone https://github.com/arkdong/simdata && cd simdata
python3 families/verify.py                  # checks the families against what is said here
python3 -m simdata.view families            # shows them at http://127.0.0.1:8321
```

![The viewer with all 192 histories. Time runs to the right, and each band splits where the machine is frozen and forked](families/large.png)

## Run it on Virtax

You need an x86-64 Linux server with `/dev/kvm`, kernel 6.17 or later (Ubuntu 26.04 has one), sshd, `sudo` without a password, Rust 1.100 and `musl-tools`.

```sh
python3 -m venv .venv && . .venv/bin/activate && pip install -e .
server/up "$(server/image)"     # builds the two services, and installs stock Virtax with them
. ~/.simdata/env

simdata check                   # freezes a waiting program, forks it, and forks a fork
simdata grow families/small.toml --out runs/small --record families/small
diff families/small/manifest.json runs/small/manifest.json
```

This grows the small family again from its recorded answers, in three minutes and without an API key. The `diff` prints nothing. [GitHub's own runner does it too](https://github.com/arkdong/simdata/actions/runs/52983516510), from an empty machine. To watch it grow, run `simdata view runs` in a second terminal.

<details>
<summary><b>Grow the 192 histories, or a new family</b></summary>

| To do this | Use |
| --- | --- |
| Grow the 192 histories again (10 min) | `simdata grow families/large.toml --out runs/large --record families/large --reruns 32` |
| The same, with all 370 reruns (50 min) | leave out `--reruns 32` |
| Grow a new family without a key | `--stand-in` in the place of `--record …`: simple rules play the agents |
| Grow a new family with a model | neither option, and `ANTHROPIC_API_KEY` set. About 10 cents for the small family, 80 for the large one |

</details>

## What is where

| | |
| --- | --- |
| [`simdata/`](simdata) | The controller, the checks and the viewer (Python, and plain JavaScript) |
| [`services/`](services) | The gateway and the guest service (Rust) |
| [`worlds/`](worlds) | [`morrow/`](worlds/morrow) is the market. [`toy/`](worlds/toy/main.py) is the smallest world, in 36 lines |
| [`families/`](families) | Two recorded families, and the scripts that check, compare and draw them |
| [`server/`](server) | Builds the services, and installs Virtax with them |
| [`demo/`](demo) | The [online demo](https://arkdong.github.io/simdata/): the large family grows again on the page, and its 192 histories can be steered and opened. [Inside a fork](https://arkdong.github.io/simdata/inside.html) plays what happens between the machines, Virtax and the gateway at each of its 178 freezes. `demo/build.sh site` makes the folder that the branch `gh-pages` holds |
| [`docs/`](docs) | [How it works](docs/how-it-works.md), [measurements](docs/measurements.md), [families and file formats](docs/families.md) |

## Limits

- A history is what these programs did, given one change. It is not a forecast, and nothing here shows that real markets would do the same.
- One answer of a model is one draw of many. A single pair of histories says little, which is why the large family exists.
- Running a world again from its beginning works only because these programs are deterministic once the answers are given. Forking does not need that.
- The worlds of a family share one Virtax network, where machines can reach each other. None of a world's programs listens there. A network for each world would be stricter.
- It has been run on one server at a time, on x86-64 only.

## New in this hackathon

All the code in this repository was written during the Virtax holiday hackathon, from 29 December 2026 on. The story of the missing ships is older.

Licensed under [Apache-2.0](LICENSE).
