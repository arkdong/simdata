# SimData

**SimData freezes a running market in the middle of a thought, forks it, and changes one thing in each fork.** The result is a family of market histories that share a past and differ by one known cause, each with an answer key.

It is built on [Virtax](https://virtax.dev). The market is six live programs in one machine: an exchange and five AI agents, each waiting for a model to answer. SimData captures that machine and starts it again as many machines, which all carry on from the same instant.


https://github.com/user-attachments/assets/cfd314af-46fb-425f-99c5-aad12505fa45


[![The film: one morning forked three ways](docs/video.png)](docs/video.mp4)

[Watch the film](docs/video.mp4) (2:11), or read [what it says](docs/video.md).

| Largest family in this repository | |
| --- | --- |
| Histories | **192**, from one morning frozen at 6 moments |
| Points captured, and machines started from them | 178 and 369, up to six forks deep |
| Forks that were changed in nothing and went on identically | **178 of 178** |
| Worlds run again from the beginning, without a fork, that came out the same byte for byte | **370 of 370** |
| Answers that the agents were given, and answers that the model was asked for | 10,056 and **2,621**: forks share the rest through the gateway |
| Time to make them all | **5 min** by forking, 43 min from the beginning, on 4 CPUs |

**Check it now.** This needs only Python 3.11, and takes a second:

```sh
git clone https://github.com/arkdong/simdata && cd simdata
python3 families/verify.py                  # checks the recorded families against these claims
python3 -m simdata.view families            # shows them: open http://127.0.0.1:8321
```

Reading this with an AI agent? Start it at [AGENTS.md](AGENTS.md), which maps every claim to its code and its evidence.

## The problem

Forking a machine is one call in Virtax. Forking one whose programs are all waiting for a model is hard, for three reasons:

1. **The connection dies.** A machine started from a point has a new address. The agent's open request to the model never gets its answer.
2. **Asking again spoils the comparison.** A model gives a different answer each time, so nobody could tell what the change did from what chance did.
3. **The state cannot be saved any other way.** Each trader keeps a live Python notebook in memory, and rewrites its own trading functions there as the morning goes on. Python's `pickle` fails on every one of them.

## How it works

```
 one world, one machine                                the server
┌─────────────────────────────────────┐              ┌───────────────────────────────┐
│ dispatcher ─┐                       │              │ gateway (host service)        │
│ reporter ───┤                       │              │  · WhoIs: which machine asks? │
│ trader-1 ───┼──► guest service ─────┼── question ─►│  · labels: which fork is it?  │──► model
│ trader-2 ───┤    127.0.0.1:4141     │◄── answer ───┤  · this fork's own answer,    │
│ trader-3 ───┘         ▲             │              │    or the one on record       │
│ exchange ─────────────┘             │              │  · holds answers for a freeze │
└─────────────────────────────────────┘              └───────────────▲───────────────┘
        ▲ capture, copy disks, start from point                      │ hold, release
        └────────────────────── simdata grow (controller) ───────────┘
```

1. **Hold.** The gateway holds back every answer of one minute until all the agents are waiting and all the answers are in. Nothing in the world can move, so the moment is exact.
2. **Capture.** The controller captures a Virtax point, then lets the original go on.
3. **Fork.** It starts one machine from the point for each change, and one with no change as a control.
4. **Ask again.** Virtax calls the guest service's `after-start-from-point` hook. The service sends the waiting questions again over a new connection. The agents never notice.
5. **Answer by fork.** The gateway learns from `WhoIs` and the machine's labels which fork is asking. That fork gets its own change. Everything else is answered from the record, so the same question at the same place always gets the same answer.
6. **Share.** A fork that asks what another fork has asked at the same place gets the answer on record, and the model is not asked again. If two forks ask at the same moment, the model is asked once. It is why a fork does not pay again for the minutes it has in common with the others.

The forks are then frozen and forked in turn.

### What it uses of Virtax

| Virtax | What SimData does with it | Where |
| --- | --- | --- |
| Points | Captures a world while it waits, and forks forks after their parent machine is gone | [`cluster.py`](simdata/cluster.py), [`grow.py`](simdata/grow.py) |
| Host service | The gateway: where every question of a world goes, what decides who is told what, and where forks share the model's answers | [`gateway.rs`](services/src/bin/gateway.rs) |
| Guest service and hook | Keeps the agents' questions, and asks them again in a fork | [`guest.rs`](services/src/bin/guest.rs) |
| `WhoIs` and labels | Tells one fork from another, without the programs in it knowing | [`gateway.rs`](services/src/bin/gateway.rs) |
| Networks without egress | Runs Python that a model wrote, with no way out to the internet | [`cluster.py`](simdata/cluster.py) |
| Pools | Uses up the youngest points first, so 178 points of about 300 MiB fit in a 16 GiB pool | `Room` in [`grow.py`](simdata/grow.py) |

It runs on stock Virtax 0.1.26. The agents are ordinary programs that use the official `anthropic` package. [How it works](docs/how-it-works.md) has the details and the reasons.

## What it makes

Ten ships are due at a port, and three traders trade its share. At 09:32 the world is forked: in one fork seven ships never arrive, in another they arrive and the tracking feed loses them.

![The share's price in the twelve histories of the small family](families/small.svg)

The price falls the same way in both, because while the market is open nobody in it can tell which it is. The answer key can. With 192 histories this can be counted: when the port publishes how many ships it really has, the price rises by more than chance explains in 18 of 144 pairs, and **in all 18 the feed had lost the ships**. [What the families show](docs/families.md) has more, and the file formats.

![The live page with all 192 histories. Time runs to the right, and each band splits where the machine is frozen and forked](families/large.png)

## How it is checked

Every run of `simdata grow` checks three things, and fails if one does not hold:

| | |
| --- | --- |
| **A fork without a change is identical** | At every freeze, one fork is told nothing new. It must match the original in every question, every answer and every byte it writes. |
| **Forking equals running** | Worlds are run again from their beginning, without a fork. They must come out the same, byte for byte. |
| **No difference without a cause** | Before its change, nobody in a fork is shown or told anything that its parent was not. |

[Measurements](docs/measurements.md) has the figures, how they were taken, and the reports they come from.

## Run it

You need an x86-64 Linux server with `/dev/kvm`, kernel 6.17 or later (Ubuntu 26.04 has one), sshd, `sudo` without a password, Rust 1.100 and `musl-tools`.

```sh
python3 -m venv .venv && . .venv/bin/activate && pip install -e .
server/up "$(server/image)"     # builds the two services, and installs stock Virtax with them
. ~/.simdata/env

simdata check                   # freezes a waiting program, forks it, and forks a fork
simdata grow families/small.toml --out runs/small --record families/small
diff families/small/manifest.json runs/small/manifest.json
```

This grows the small family again from its recorded answers. It takes three minutes, needs no API key, and the `diff` prints nothing. [GitHub's own runner does it too](https://github.com/arkdong/simdata/actions/runs/52983516510), from an empty machine, in five minutes. To watch it, run `simdata view runs` in a second terminal.

| To do this | Use |
| --- | --- |
| Grow the 192 histories again (10 min) | `simdata grow families/large.toml --out runs/large --record families/large --reruns 32` |
| The same, with all 370 reruns (50 min) | leave out `--reruns 32` |
| Grow a new family without a key | `--stand-in` in the place of `--record …`: simple rules play the agents |
| Grow a new family with a model | neither option, and `ANTHROPIC_API_KEY` set. About 10 cents for the small family, 80 for the large one |

## What is where

| | |
| --- | --- |
| [`simdata/`](simdata) | The controller, the checks and the viewer (Python, and plain JavaScript) |
| [`services/`](services) | The gateway and the guest service (Rust) |
| [`worlds/morrow/`](worlds/morrow) | The market: exchange, agents, notebooks. [`worlds/toy/`](worlds/toy/main.py) is the smallest world, in 36 lines |
| [`families/`](families) | Two recorded families, and the scripts that check, compare and draw them |
| [`server/`](server) | Builds the services, and installs Virtax with them |
| [`docs/`](docs) | [How it works](docs/how-it-works.md), [measurements](docs/measurements.md), [families and formats](docs/families.md) |

## Limits

- A history is what these programs did, given one change. It is not a forecast, and nothing here shows that real markets would do the same.
- One answer of a model is one draw of many. A single pair of histories says little, which is why the large family exists.
- Running a world again from its beginning works only because these programs are deterministic once the answers are given. Forking does not need that.
- The worlds of a family are on one Virtax network, where machines can reach each other. None of a world's programs listens there, and a world that is run again later, beside other worlds, comes out the same. A network for each world would be stricter.
- It has been run on one server at a time, on x86-64 only.

## New in this hackathon

All the code in this repository was written during the Virtax holiday hackathon, from 29 December 2026 on. The story of the missing ships is older.

Licensed under [Apache-2.0](LICENSE).
