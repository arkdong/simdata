# SimData

One running market is frozen while everyone in it is waiting for an answer, and goes on many times, each time told something else.

SimData grows **families of market histories** on [Virtax](https://virtax.dev). A small market with AI participants runs in a machine. Its traders think in Python notebooks that stay open all morning. At a chosen minute, while every participant waits for its model, the machine is frozen, and each copy of it is changed in one thing: seven ships never dock, the wire's reporter is asked for its story once more, or reports something else. Every copy runs to its own end and leaves a history, with an answer key that says what was changed, what was true, and at which minute it reached whom.

![The share's price in the twelve histories of the small family, with Claude as the participants](families/small.svg)

Claude plays the traders, the wire's reporter and the port's dispatcher here.

- **Seven ships never dock, or they dock and the tracking feed loses them** (the first plot). The price falls the same way in both, because nobody in the market can tell which it is. Only the answer key can. At 09:46 the dispatcher gives two of the ships up and sends them to another port, in both histories with the same words. In one they go. In the other the port refuses, because they have been at berth for eleven minutes.
- **The port says how many ships it has at berth** (`register`). Where only the records were lost it says ten, and a trader puts that into the program that it trades with: `state["berth"] = set(SHIPS)  # second source says all ten docked; cover shorts`. Where the port is slow it says three, as everybody feared.
- **The wire reports that all ten ships are in, whether they are or not** (`good-news`). Claude finds that story in its memory as its own, and takes it back: "Our 09:39 story attributing an all-ten-at-berth claim to the harbour master had no source in the feed and should be disregarded."

The histories of a family can be compared line by line, because nothing else differs between them. That is not assumed. It is checked for every family, on every run:

| | What has to hold |
| --- | --- |
| **Unchanged copy** | At every freeze one copy is told nothing new. It must go on exactly like the machine it was copied from: every question, every answer, every byte it writes. |
| **The other way** | Every history is made a second time without a copy, from the world's beginning. In a large family that can be some of them, drawn by chance. It must come out the same, byte for byte. |
| **No difference without a cause** | Nobody is shown, or answered, anything else than in the parent history before the change was made. |

## The problem

A program that waits for a model is hard to copy.

**What it knows is only in its memory.** Each trader has a Python notebook ([`notebook.py`](worlds/morrow/notebook.py)), and can trade only by running cells in it. In the first minute Claude writes its model of the share there, as a function, and while the morning goes on it changes that function, wraps it in another one, or writes it anew. Three notebooks have become 20 different programs by the end of the family above, and 180 by the end of the large one. Whether one could be saved to a file depends on what Claude has put into it: Python's `pickle` fails on all of them. `cloudpickle` does not, but it fails on one of the stand-in's, which keeps a generator. A copy of the machine does not have to know what is in it. It has the notebooks, the exchange and all the other programs as they were, at the same moment.

**Its question is on its way over an open connection.** A machine started from a Virtax point has a new address, so that connection is dead: the program sees an error, or waits for nothing. If it asks again, the model gives every copy another answer, and nobody can tell afterwards what the change did and what was chance.

SimData copies the whole machine, and takes the wait out of the program's hands:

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

### Why not just run it again?

With every answer on record, a history can also be made by running its world again from the beginning. SimData does that for every history, as a check. It takes 3.4 times as long for the small family and nearly nine times as long for the large one, and nearly all of that goes into machines that start and programs that load. And it works only because these programs come to the same thing each time. The notebooks were made for that: their dice are seeded, they have no clock, and a cell without an end is stopped by its lines and not by the time.

A copy needs none of it. It has its past as it was, whether or not anyone could repeat it. `simdata check` shows that with a program that nobody can run again, because it draws a number by chance and keeps it in its memory only. Its copies all know the number, and so does a copy of a copy.

## Look at it

Two families are in this repository, with all that happened while they grew: the small one above, and a large one with 192 histories. To look at them you need no server and no package, only Python:

```sh
git clone https://github.com/arkdong/simdata && cd simdata
python3 -m simdata.view families                    # then open http://127.0.0.1:8321
```

The first page lets a family grow once more, at any speed: the tree with every minute that is lived and every answer that arrives, which machine is running what, and how the checks come out. Pick a history and a minute to read its news, its trades and order book, and what each participant decided and why, down to the cells of a trader's notebook.

![The live page after 2:04: a tree in which 5 of 12 histories are done and four are being lived, the four machines that run them, and beside it one history at 09:41, whose reporter has just corrected its story](families/live.png)

The second page replays two histories side by side, minute by minute. What is the same in both is shown once, and what differs stands in two columns. It can be switched between what the market could see and the answer key.

### What 192 histories say

The small family tells a story. The large one ([`families/large.toml`](families/large.toml)) is for counting. It is frozen at six minutes, and each of its changes is made in every combination with the changes of the other freezes:

![The live page when all 192 histories are done. Time runs to the right. Each band is as tall as the histories that are still one, and splits where the machine is frozen and copied. It is blue where the price is above the parent's, and orange where it is below](families/large.png)

So every history with a change has a twin that differs from it in this change only. Each dot is such a pair:

![Nine rows, one for each change, with a dot for every pair of histories: how much higher or lower the one with the change closes. Seven ships that never come cost 41 cents on average. Asking a model once more moves the price by 0 and 5 cents on average, and nine in ten of those pairs lie between 16 cents below and 30 above.](families/large.svg)

In the two rows at the bottom a model is only asked once more for the same thing. They show what chance does: little on average, and up to 68 cents in a single pair. So one pair says little. It takes many, and nothing else may differ in them.

And the same change does something else in another past. When the port says how many ships it has at berth, the price rises by more than chance explains in 18 of 144 pairs. In all 18 the feed had lost ships that were in. [`compare.py`](families/compare.py) has the figures:

```
$ python3 families/compare.py families/large register-0940
How much higher a history closes with register-0940 than without, in cents, by what had been changed before
pairs  average  lowest  highest
    8     -1.8     -17      +17  nothing
    8     -2.9     -12       +3  divert
    8    +51.8     +29      +88  lost-records
    8     +1.2     -16      +15  slow-port
    8    +12.5     -15      +47  lost-records and divert
    8     +1.2     -16      +15  slow-port and divert
```

## Run it

You need a Linux server that Virtax runs on: x86-64, `/dev/kvm`, a kernel of 6.17 or later (Ubuntu 26.04 has one), sshd, and `sudo` without a password. The services are built with Rust 1.100 and `musl-tools`.

```sh
git clone https://github.com/arkdong/simdata && cd simdata
python3 -m venv .venv && . .venv/bin/activate && pip install -e .

server/up "$(server/image)"      # builds the two services, installs stock Virtax 0.1.26 with them
. ~/.simdata/env

simdata check                    # a waiting program is frozen and copied, and a copy is copied again
simdata grow families/small.toml --out runs/small --record families/small
diff families/small/manifest.json runs/small/manifest.json
```

This grows the family in the picture again, from Claude's answers in [`families/small`](families/small). It takes three minutes, needs no API key, and gives the same histories, byte for byte.

A new family needs somebody to play it. With `--stand-in` in the place of `--record` that is a few rules with real chance, and still no key is needed. With neither it is Claude (`claude-haiku-5-5`), and `ANTHROPIC_API_KEY` has to be set on the server. The small family costs about 10 cents then, and the large one about 80. The key stays in the gateway and is never in a world. Every family can be grown again from its own record.

The large family takes about ten minutes, if only 32 of its worlds are run from the beginning too: `simdata grow families/large.toml --out runs/large --record families/large --reruns 32`. Without `--reruns` it is all 370 of them, and 50 minutes.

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
  answers.jsonl.xz                 all that a model was asked, once, with its answer: the record that --record reads
  events.jsonl                     what happened when, while the family grew
  slow-port.register/
    feed.jsonl                     what was public: ship tracking, stories, trades, the book
    truth.jsonl                    the answer key: which ships docked, what everyone decided and why, and the traders' cells
    calls.jsonl                    every question that was asked in this world, and its answer (left out of families/)
```

A family is a small file. [`families/small.toml`](families/small.toml) tells one story of Morrow Ports: ten ships are due and the tracking feed shows three. Either the port is slow or the feed has lost seven records, and nobody in the market can tell which. Three kinds of change are possible, all by the same means: something in the world is otherwise, a participant decides otherwise, or a model is asked once more.

Your own world is a directory with a `main.py` and a `world.toml`. It says when a minute begins and who asks in it (`POST /step`), asks once a minute what changes (`POST /world`), and says when it is over (`POST /end`). [`worlds/toy`](worlds/toy/main.py) does all of it in 40 lines.

## Measured

All of this ran on a cloud machine with 4 CPUs and 15 GiB ([boxd](https://boxd.sh), kernel 6.18), with stock Virtax 0.1.26 and at most four machines at a time. The small family is frozen at two moments and has 12 histories. The large one is frozen at six and has 192: its copies are frozen and copied again, up to six deep. The figures are from growing both again from Claude's answers, as you can. All histories came out the same as those in this repository, byte for byte. `simdata grow` measures all of this on every run and writes it to `report.json`.

| What held | small | large |
| --- | --- | --- |
| An unchanged copy went on exactly like the machine it was copied from | 4 of 4 | 178 of 178 |
| A history made by copying equalled the same history run from its beginning | 16 of 16 | 370 of 370 |
| Nothing differed before a change, or without one | 15 of 15 | 369 of 369 |

| How long it took | small | large |
| --- | --- | --- |
| A freeze, until its point can be copied (median) | 0.17 s | 0.17 s |
| A copy, until all six programs in it wait for an answer again (median) | 0.42 s | 0.48 s |
| All worlds by copying, the unchanged copies too | 34 s for 16 | 5.1 min for 370 |
| One world from its beginning (median) | 28.8 s | 28.5 s |
| All worlds from their beginnings | 116 s | 45 min |

The small family has only four freezes, and one or two of them take 0.7 to 0.8 s here. So its median is between 0.15 and 0.47 s from run to run, and the large family's is the one to go by.

All but one of the 28.8 seconds go by before the first freeze, at 09:32: a machine starts, and five Python programs load their packages on one CPU. A copy does neither. The fourteen minutes after that take less than a second when every answer is on record.

While Claude was playing, the small family took 156 seconds, and about 120 of them were the time that Claude took to answer. The large one took 14 minutes, and about nine of them were Claude's.

A copy does not pay for the shared minutes again either. In the small family the participants were given 799 answers, and Claude was asked for 336 of them. In the large one it was asked for 2,621 of 10,056, for 78 cents. The others were on record, because another branch had asked the same thing at the same place.

A point takes about 300 MiB of the server's storage until its last copy has started. That is why the youngest are used up first: a look every five seconds found at most 17 of the large family's 178 points at once, and at most 5.3 GiB in the pool. Used up in the order in which they were made, they took all that a pool of 16 GiB gives away within a minute, and nothing could go on.

One thing does not go on for ever yet. The gateway and the controller keep in memory what every world was asked, until the family is done: 3.7 MiB for each world that is run again. That was no trouble with 370 of them. Several thousand would not fit on this machine.

## What it does not say

A history is what these programs did, given one change. It is not a forecast, and nothing here shows that real markets would do the same. A change does not always show in public either: the 192 histories of the large family have 154 different feeds, and only the answer keys tell the others apart. And a model's answer is one draw of many: ask it again (`fresh`) to see how much of a difference is chance.

## New in this repository

All of the code was written during the Virtax holiday hackathon, from 29 December 2026 on. The story of the missing ships is older.

Apache-2.0
