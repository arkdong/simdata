# SimData

One running market is frozen while everyone in it is waiting for an answer, and goes on many times, each time told something else.

SimData grows **families of market histories** on [Virtax](https://virtax.dev). A small market with AI participants runs in a machine. At a chosen minute, while every participant waits for its model, the machine is frozen, and each copy of it is changed in one thing: seven ships never dock, the wire's reporter is asked for its story once more, or reports something else. Every copy runs to its own end and leaves a history, with an answer key that says what was changed, what was true, and at which minute it reached whom.

![The share's price in the twelve histories of the small family, with Claude as the participants](families/small.svg)

Claude plays the traders, the wire's reporter and the port's dispatcher here. In the first plot seven ships never dock, or they dock and the tracking feed loses them. The price goes the same way, because nobody in the market can tell which. Only the answer key can. At the bottom these two are frozen again, and in `register` the port says how many ships it has at berth. The same change does opposite things: ten ships, and the price rises; three, and it falls, and the dispatcher sends the other seven away.

In `good-news` the reporter's answer is replaced by one that says all ten ships are in. Claude finds that story in its memory as its own, and takes it back a minute later: "CORRECTION: No harbour master statement seen; seven Morrow ships remain unconfirmed".

The histories of a family can be compared line by line, because nothing else differs between them. That is not assumed. It is checked for every family, on every run:

| | What has to hold |
| --- | --- |
| **Unchanged copy** | At every freeze one copy is told nothing new. It must go on exactly like the machine it was copied from: every question, every answer, every byte it writes. |
| **The other way** | Every history is made a second time without a copy, from the world's beginning. In a large family that can be some of them, drawn by chance. It must come out the same, byte for byte. |
| **No difference without a cause** | Nobody is shown, or answered, anything else than in the parent history before the change was made. |

## The problem

A program that waits for a model is hard to copy. Its question is on its way over an open connection, and what it knows is only in its memory. A machine started from a Virtax point has a new address, so that connection is dead: the program sees an error, or waits for nothing. If it asks again, the model gives every copy another answer, and nobody can tell afterwards what the change did and what was chance.

SimData takes the wait out of the program's hands:

```
 a world's machine                                  the server
┌──────────────────────────────────────┐           ┌───────────────────────────────────┐
│ dispatcher ─┐                        │           │ gateway (host service, 10.64.0.10)│
│ wire ───────┤  POST /v1/messages     │  POST     │  · WhoIs: which machine asks?     │
│ trader-1 ───┼───────► guest service ─┼─ /ask ───►│  · its labels: which branch?      │──► the model
│ trader-2 ───┤        127.0.0.1:4141  │           │  · its change, or the record      │
│ trader-3 ───┘             ▲          │           │  · held until the freeze is over  │
│ engine ── POST /world ────┘          │           └───────────────────────────────────┘
└──────────────────────────────────────┘                            ▲
          ▲  capture, copy disks, start from the point              │ hold, release, wait
          └───────────────────────── simdata grow ──────────────────┘
```

- **The guest service** ([`guest.rs`](services/src/bin/guest.rs)) is the one door out of a world. Programs use it as the model's API, with their name as the API key, and need no change: the participants here use the official `anthropic` package. It gives every question a place (the minute, who asks, and which of their questions it is) and asks the gateway until there is an answer. After a start from a point, Virtax calls its `after-start-from-point` hook, and it asks again for everyone who waits. The programs never see that they are in another machine.
- **The gateway** ([`gateway.rs`](services/src/bin/gateway.rs)) is a host service. It asks the worker who is calling (`WhoIs`), reads the branch from the machine's labels, and answers with the branch's change, with what is on record for this very question, or with a new answer of the model's, which then goes on record. Two branches that ask the same thing at the same place always get the same answer.
- **The moment** is exact. The gateway holds every answer of one minute until everybody has asked and all the answers are there. Nothing in the world can move then. The controller captures a point, and the gateway lets go.
- **The controller** ([`grow.py`](simdata/grow.py)) grows the tree. Copies are frozen and copied in turn, also after the machine that they came from is gone. The youngest points are used up first, and a point is removed once its last copy runs.

A world can reach nothing but the gateway. Its machines have no way out, and the gateway does not let a machine read or change a family.

## Look at it

The small family is in this repository, with all that happened while it grew. To look at it you need no server and no package, only Python:

```sh
git clone https://github.com/arkdong/simdata && cd simdata
python3 -m simdata.view families                    # then open http://127.0.0.1:8321
```

The first page lets the family grow once more, at any speed: the tree with every minute that is lived and every answer that arrives, which machine is running what, and how the checks come out. Pick a history and a minute to read its news, its trades and order book, and what each participant decided and why, down to the cells of a trader's notebook.

The second page replays two histories side by side, minute by minute. What is the same in both is shown once, and what differs stands in two columns. It can be switched between what the market could see and the answer key.

## Run it

You need a Linux server that Virtax runs on: x86-64, `/dev/kvm`, a kernel of 6.17 or later (Ubuntu 26.04 has one), sshd, and `sudo` without a password. The services are built with Rust 1.100 and `musl-tools`.

```sh
git clone https://github.com/arkdong/simdata && cd simdata
python3 -m venv .venv && . .venv/bin/activate && pip install -e .

server/up "$(server/image)"      # builds the two services, installs stock Virtax 0.1.26 with them
. ~/.simdata/env

simdata check                    # a waiting program is frozen and copied, and a copy is copied again
simdata grow families/small.toml --out runs/small --stand-in
```

The large family has 192 histories and takes about ten minutes: `simdata grow families/large.toml --out runs/large --stand-in --reruns 32`.

`--stand-in` has a few rules with real chance play the participants, so it needs no API key. Without it the participants are Claude (`claude-opus-5-6`), and `ANTHROPIC_API_KEY` has to be set on the server. The small family costs about $2 then. The key stays in the gateway and is never in a world.

A grown family can be grown again from its own record, without a model, and gives the same files:

```sh
simdata grow families/small.toml --out runs/again --record runs/small
diff runs/small/manifest.json runs/again/manifest.json
```

### Watch it grow

```sh
simdata view runs                # in a second terminal, then open http://127.0.0.1:8321
```

It is the same page, and it follows the newest family in `runs`. It only reads the files below, so it never gets in the way of a run. It has no sign-in, so it is served to the machine itself only: `ssh -L 8321:127.0.0.1:8321 <server>` brings it to your computer.

## What comes out

```
runs/small/
  manifest.json                    the tree: each history's parent, its change, whom it reached and when, checksums
  report.json                      what held, and how long everything took
  events.jsonl                     what happened when, while the family grew
  slow-port.register/
    feed.jsonl                     what was public: ship tracking, stories, trades, the book
    truth.jsonl                    the answer key: which ships docked, and what everyone decided and why
    calls.jsonl                    every question that was asked in this world, and its answer
```

A family is a small file. [`families/small.toml`](families/small.toml) tells one story of Morrow Ports: ten ships are due and the tracking feed shows three. Either the port is slow or the feed has lost seven records, and nobody in the market can tell which. Three kinds of change are possible, all by the same means: something in the world is otherwise, a participant decides otherwise, or a model is asked once more.

Your own world is a directory with a `main.py` and a `world.toml`. It says when a minute begins and who asks in it (`POST /step`), asks once a minute what changes (`POST /world`), and says when it is over (`POST /end`). [`worlds/toy`](worlds/toy/main.py) does all of it in 40 lines.

## Measured

All of this ran on a cloud machine with 4 CPUs and 15 GiB ([boxd](https://boxd.sh), kernel 6.18), with stock Virtax 0.1.26 and at most four machines at a time. The small family is frozen at two moments and has 12 histories. It was grown with the stand-in, and with Claude. The large one ([`families/large.toml`](families/large.toml)) is frozen at six and has 192: its copies are frozen and copied again, up to six deep. It was grown with the stand-in. `simdata grow` measures this on every run and writes it to `report.json`.

| What held | small | small, with Claude | large |
| --- | --- | --- | --- |
| An unchanged copy went on exactly like the machine it was copied from | 4 of 4 | 4 of 4 | 178 of 178 |
| A history made by copying equalled the same history run from its beginning | 16 of 16 | 16 of 16 | 32 of 32, drawn by chance |
| Nothing differed before a change, or without one | 15 of 15 | 15 of 15 | 369 of 369 |

| How long it took | small | small, with Claude | large |
| --- | --- | --- | --- |
| A freeze, until its point can be copied (median) | 0.15 s | 0.15 s | 0.21 s |
| A copy, until all six programs in it wait for an answer again (median) | 0.40 s | 0.28 s | 0.64 s |
| All worlds by copying, the unchanged copies too | 29.5 s for 16 | 131 s for 16 | 5.6 min for 370 |
| One world from its beginning, answered from the record (median) | 28.5 s | 29.1 s | 32.8 s |
| All worlds from their beginnings, answered from the record | 117 s | 119 s | 52 min, calculated from 32 of them |

About 19 of the 28.5 seconds go by before the first freeze, at 09:32: a machine starts, and five Python programs load their packages on one CPU. A copy does neither, and it does not live through the shared minutes again.

Of the 131 seconds with Claude, about 100 are the time that Claude took to answer. Grown again from its record, that family took 30 seconds and came out the same.

A copy does not pay for the shared minutes again either. Claude's family was given 782 answers, and Claude was asked for 332 of them. In the large family it was 2,250 of 10,022. The others were on record, because another branch had asked the same thing at the same place.

A point takes about 300 MiB of the server's storage until its last copy has started. That is why the youngest are used up first: of the large family's 178 points there were never more than 19 at once, in 6 GiB. Used up in the order in which they were made, they took all that a pool of 16 GiB gives away within a minute, and nothing could go on.

## What it does not say

A history is what these programs did, given one change. It is not a forecast, and nothing here shows that real markets would do the same. A change does not always show in public either: with the stand-in, which knows only a few rules, the 192 histories of the large family have 132 different feeds. A model's answer is one draw of many: ask it again (`fresh`) to see how much of a difference is chance.

## New in this repository

All of the code was written during the Virtax holiday hackathon, from 29 December 2026 on. The story of the missing ships is older.

Apache-2.0
