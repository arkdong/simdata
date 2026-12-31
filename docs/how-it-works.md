# How it works

The [README](../README.md) has the short version. This is the detail, and the reasons.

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

## What has to be forked

A world is one Virtax machine with six programs in it: the exchange ([`main.py`](../worlds/morrow/main.py)), which also keeps the clock, and five agents ([`participant.py`](../worlds/morrow/participant.py)). One step is one minute of the market. In each, every agent sees what became public since the last one and asks its model what to do, all at the same time. A world has 16 of them.

What an agent knows is only in its memory. The traders can trade only by running cells in a Python notebook ([`notebook.py`](../worlds/morrow/notebook.py)). In the first minute the model writes its view of the share there as a function, and later it changes that function, wraps it, or writes it anew. By the end, three notebooks have become 20 different programs in the small family, and 180 in the large one.

Whether such a notebook could be saved to a file depends on what the model has put into it. `pickle` fails on all of them. `cloudpickle` does not, but it fails on one of the stand-in's, which keeps a generator. A fork of the machine does not have to know what is in it.

## The two services

**The guest service** ([`guest.rs`](../services/src/bin/guest.rs)) is the one door out of a world. Programs use it as the model's API, with their own name as the API key, and need no change.

- It gives every question a *place*: the step, who asks, and which of their questions in this step it is.
- It sends the question to the gateway until there is an answer, with a new connection for each try.
- After a start from a point, Virtax calls its `after-start-from-point` hook. It then drops the dead requests and sends every waiting question again. The program's own connection is to `127.0.0.1`, inside the machine, so it is still alive.

**The gateway** ([`gateway.rs`](../services/src/bin/gateway.rs)) is a host service at `10.64.0.10`.

- It asks the worker which machine is calling (`WhoIs`), and reads the family and the branch from the machine's labels, `simdata/family` and `simdata/branch`. Nothing inside a fork has to know that it is one.
- It answers with the first of these that there is: the branch's own change, the answer on record for this question at this place, a new answer from the model, which then goes on record.
- If two branches ask the same thing at the same place at the same time, the model is asked once, and both get that answer.
- So forks share the model's answers. In the large family the agents were given 10,056 answers, and the model was asked for 2,621 of them.
- The model's key stays here. It is never in a world.

## One freeze, step by step

1. The controller tells the gateway at which steps a branch is *held* (`PUT /families/{f}/branches/{b}`).
2. When a held step comes, the gateway collects the questions and gets the answers, but gives none out.
3. `GET …/waits/{step}` returns to the controller once everyone who asks in this step has asked, and every answer is there. Now nothing in the world can move.
4. The controller captures a point, and then releases the original (`DELETE …/hold/{step}`), which goes on.
5. For each change it registers a new branch at the gateway, copies the point's boot disk, and creates a machine from the point with the new branch's label.
6. The hook fires in the new machine, the questions come in again, and the gateway answers them for the new branch.

There are three kinds of change, and all of them are only answers that the gateway gives:

| In the family's file | What it does |
| --- | --- |
| `world` | Something in the world is different. The exchange asks "what changes now?" once a step, and is told |
| `answers` | An agent decides differently: its model's answer is replaced |
| `fresh` | An agent's model is asked the same thing once more, to see what chance does |

## The tree

[`grow.py`](../simdata/grow.py) grows the family. Every branch that is alive at a freeze gets every change of that freeze, and also goes on unchanged. One extra fork at each freeze is told nothing new. It is the control, and is not frozen again.

A machine is not kept for its forks: they start from its point, also after it is gone. A point is removed once its last fork runs.

**Room on the disk.** A point takes about 300 MiB of the pool. Forks wait for one of a fixed number of machines, and whoever came last goes first (`Room`). So the youngest points are used up first, and few are there at once. In the order in which they were made, they took all that a 16 GiB pool gives away within a minute, and nothing could go on.

## The checks

[`proofs.py`](../simdata/proofs.py) and `replay` in [`grow.py`](../simdata/grow.py) do these on every run. If one fails, `simdata grow` ends with an error.

- **A fork without a change is identical.** Every question, every answer and every byte that the control wrote equal the original's.
- **Forking equals running.** A world is made again from its beginning, and told what its branch was told. It gets answers from the record only, and fails if it asks anything that is not there. The result is compared as above.
- **No difference without a cause.** For each fork, every question and answer is compared with its parent's. A difference is allowed only from the change on, and only where the change was made or can have reached.

`simdata check` ([`check.py`](../simdata/check.py)) is a smaller test with a program that nobody could run again: it draws a number by chance, and keeps it in memory only. Its forks all know the number, and so does a fork of a fork whose parent machine is gone.

## Why not just run it again?

With every answer on record, a history can also be made by running its world again from the beginning. That is the second check, and it takes 3.4 times as long for the small family and nearly nine times as long for the large one. Nearly all of that is machines that start and programs that load.

It also works only because these programs do the same thing each time. The notebooks were made for that: their dice are seeded, they have no clock, and a cell that never ends is stopped by counting its lines and not by the time. A fork needs none of it.

## What a world can reach

Agents run Python that a model wrote. So a world's machine has no way out to the internet (`egress=False`), and the gateway is the only service that it is given. The gateway refuses every request about families that comes from a machine. The agents run as `nobody`, and the answer key is in a directory that they cannot open.

The worlds of a family are all on one Virtax network, and Virtax lets machines on one network reach each other on every port: its egress rules are for the internet only. None of a world's programs listens there: the exchange and the agents talk to the guest service at `127.0.0.1`, and the guest service talks to the gateway. So one world tells another nothing, unless code that a model wrote opened a port in one world and called it from another. The second check would show that. A world that is run again from its beginning runs later, beside other worlds than before, and all 370 came out the same. A network for each world would rule it out, and is not done here.

The gateway has no sign-in for the server itself: whoever can run programs on the server can use it.

## Your own world

A world is a directory with a `main.py` and a `world.toml`. Over HTTP, at `127.0.0.1:4141`, it says when a step begins and who asks in it (`POST /step`), asks once a step what changes (`POST /world`), and says when it is over (`POST /end`). Its programs ask their model at the same address. [`worlds/toy/main.py`](../worlds/toy/main.py) does all of it in 36 lines.

A family is a TOML file that names a world, the steps at which it is frozen, and the changes. [`families/small.toml`](../families/small.toml) is a good one to start from.
