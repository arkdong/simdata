# Measurements

**Where.** A cloud machine with 4 CPUs and 15 GiB ([boxd](https://boxd.sh), kernel 6.18), with stock Virtax 0.1.26 and at most four worlds' machines at a time.

**What.** Both families were grown again from their recorded answers, so no time was spent waiting for a model. All histories came out the same as those in this repository, byte for byte. `simdata grow` measures all of this on every run and writes it to `report.json`.

**The reports.** The figures below are in [`families/small/rerun.json`](../families/small/rerun.json) and [`families/large/rerun.json`](../families/large/rerun.json). The `report.json` beside each is from the first run, with a model playing, and has other times.

## What held

| | small | large |
| --- | --- | --- |
| A fork without a change went on exactly like the original | 4 of 4 | 178 of 178 |
| A world made by forking equalled the same world run from its beginning | 16 of 16 | 370 of 370 |
| Nothing differed before a change, or without one | 15 of 15 | 369 of 369 |

The large family has 192 histories and 370 worlds: the other 178 are the forks without a change.

## How long it took

| | small | large |
| --- | --- | --- |
| A freeze, until its point can be forked (median) | 0.17 s | 0.17 s |
| A fork, until all six programs in it wait for an answer again (median) | 0.42 s | 0.47 s |
| All worlds by forking | 34 s for 16 | 5 min for 370 |
| One world from its beginning (median) | 28.8 s | 27.9 s |
| All worlds from their beginnings | 116 s | 43 min |

The small family has only four freezes, and one or two of them are slower than the rest, up to 1.8 s in this run. Its median changes from run to run, so the large family's is the one to go by.

Of the 28.8 seconds, all but one go by before the first freeze: a machine starts, and five Python programs load their packages on one CPU. A fork does neither. The fourteen minutes of market after that take less than a second when every answer is on record.

## With a model playing

| | small | large |
| --- | --- | --- |
| All worlds by forking | 156 s | 14 min |
| Of that, waiting for the model (about) | 120 s | 9 min |
| Answers given to the agents | 799 | 10,056 |
| Answers that the model was asked for | 336 | 2,621 |
| Cost (`claude-haiku-5-5`) | 9 cents | 78 cents |

The other answers were on record already, because another branch had asked the same thing at the same place. So forks do not pay again for the minutes that they share.

## Memory and storage

- A point takes about 300 MiB of the pool until its last fork has started. A look every five seconds found at most 17 of the large family's 178 points at once, and at most 5.3 GiB in the pool.
- Over all 370 reruns the gateway stayed under 20 MiB, and the controller at 0.7 GiB.

These figures were read on the server while it ran. They are not in the reports.

## On another machine

[A run on a GitHub runner](https://github.com/arkdong/simdata/actions/runs/52983516510) (kernel 7.0, 31 December 2026) installed Virtax on an empty machine and grew the small family from the record. The manifest was the same, byte for byte, and all checks held. A freeze took 0.67 s and a fork 0.32 s (medians), all 16 worlds took 29 s by forking and 95 s from their beginnings.
