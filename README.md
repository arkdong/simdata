# SimData's raw logs

What SimData's runs wrote on the server on 29 December 2026: 30 runs, 2.8 GB. Tries that were stopped and left no files are not in it. The code, the documents and the two recorded families are on [`main`](https://github.com/arkdong/simdata), which needs nothing from here.

`runs/NAME/` is what `simdata grow` wrote ([what each file is](https://github.com/arkdong/simdata/blob/main/docs/families.md#the-files)), and `runs/NAME.log` is what it printed (for `film` it is `film.out`). The logs of seven early runs (`small`, `again`, `story`, `large`, `live-again`, `haiku-again` and `trade-again`) lay in another folder on the server. Two things are stored in another way, to keep the download small:

- **`calls.tar.xz`** holds the `calls.jsonl` of all histories of a run: every question that was asked in a world, word for word, with its answer.
- **A repeat** has only its own `report.json`, and its own `events.jsonl` if it kept a journal. All its other files are the same as in an earlier run, byte for byte, and the table says in which.

This puts all runs back as they were, and checks every file against `SHA256SUMS`. It needs Python 3.12 and 3 GB of disk:

```sh
git clone --single-branch --branch raw-logs https://github.com/arkdong/simdata simdata-raw-logs
python3 simdata-raw-logs/restore.py simdata-runs
```

## What they show

`events.jsonl` has a checksum for every world that has run to its end, and another one when the world is run again from its beginning. So that all 370 worlds of the large family come out the same without a fork can be checked here, and not only read in a report:

```sh
python3 simdata-raw-logs/reruns.py simdata-raw-logs/runs/let-go-large/events.jsonl
```

## The runs

Simple rules, the stand-in, play the agents where no model is named. "From its record" means that a family is grown again from the answers that a run has written down, and no model is asked.

| Run | Began (UTC) | What it was | Code | Same files as |
| --- | --- | --- | --- | --- |
| `small` | 13:11 | The small family, first time |  |  |
| `again` | 13:14 | `small` from its record |  | `small` |
| `story` | 13:23 | The small family, with a story that always shows |  |  |
| `large` | 14:08 | The large family, first time that it came to its end |  |  |
| `live` | 17:38 | **Claude Opus 5.6** plays the small family, before the traders had notebooks |  |  |
| `live-again` | 17:43 | `live` from its record |  | `live` |
| `notebook` | 18:17 | The traders get notebooks |  |  |
| `haiku` | 18:20 | **Claude Haiku 5.5** plays the small family with notebooks |  |  |
| `haiku-again` | 18:24 | `haiku` from its record |  | `haiku` |
| `trade` | 18:36 | The traders can trade only from their notebooks |  |  |
| `trade-again` | 18:40 | `trade` from its record |  | `trade` |
| `two-cells` | 18:50 | The stand-in runs two cells in a minute | [`2eabc34`](https://github.com/arkdong/simdata/commit/2eabc34) |  |
| `haiku-trade` | 19:00 | **Claude Haiku 5.5** trades only from notebooks | [`2eabc34`](https://github.com/arkdong/simdata/commit/2eabc34) |  |
| `large-notebooks` | 19:06 | The large family with notebooks | [`2eabc34`](https://github.com/arkdong/simdata/commit/2eabc34) |  |
| `view` | 19:18 | The first run with a journal (`events.jsonl`) | [`aedc980`](https://github.com/arkdong/simdata/commit/aedc980) |  |
| `haiku-rules` | 19:21 | **Claude Haiku 5.5** with its final instructions. This is `families/small` on `main` | [`aedc980`](https://github.com/arkdong/simdata/commit/aedc980) |  |
| `recorded` | 19:33 | `families/small` from its record | [`165bda3`](https://github.com/arkdong/simdata/commit/165bda3) | `haiku-rules` |
| `recorded-faster` | 19:35 | The same, with the packages compiled once for each world, a trial that was taken back (in the history as [`6b8ed8c`](https://github.com/arkdong/simdata/commit/6b8ed8c)) |  | `haiku-rules` |
| `large-final` | 19:40 | The large family, same trial. Another program was running, so its times are off |  |  |
| `watched` | 19:51 | `families/small` from its record, same trial, while the live page was open | [`6b8ed8c`](https://github.com/arkdong/simdata/commit/6b8ed8c) | `haiku-rules` |
| `large-final-quiet` | 19:55 | The large family, same trial, with nothing else running | [`6b8ed8c`](https://github.com/arkdong/simdata/commit/6b8ed8c) |  |
| `large-final-uncompiled-stopped` | 20:04 | Stopped after 32 seconds | [`beb82b7`](https://github.com/arkdong/simdata/commit/beb82b7) |  |
| `large-final-uncompiled` | 20:04 | `large-final-quiet` from its record, without the trial | [`beb82b7`](https://github.com/arkdong/simdata/commit/beb82b7) | `large-final-quiet` |
| `final` | 20:14 | `families/small` from its record. Its report is `families/small/rerun.json` | [`1a7cd9d`](https://github.com/arkdong/simdata/commit/1a7cd9d) | `haiku-rules` |
| `large-haiku` | 20:53 | **Claude Haiku 5.5** plays the large family. This is `families/large` on `main` | [`973ce12`](https://github.com/arkdong/simdata/commit/973ce12) |  |
| `large-again` | 21:18 | `families/large` from its record, all 370 worlds run again | [`59bb419`](https://github.com/arkdong/simdata/commit/59bb419) | `large-haiku` |
| `film` | 22:10 | `families/small` from its record, for the video. `film*.out` and `film*.timing` are its terminal | [`ea790a6`](https://github.com/arkdong/simdata/commit/ea790a6) | `haiku-rules` |
| `let-go-small` | 22:16 | `families/small` from its record, with less kept in memory | [`c7d05c1`](https://github.com/arkdong/simdata/commit/c7d05c1) | `haiku-rules` |
| `let-go-large` | 22:19 | `families/large` from its record, all 370 worlds run again. Its report is `families/large/rerun.json` | [`c7d05c1`](https://github.com/arkdong/simdata/commit/c7d05c1) | `large-haiku` |
| `main-small` | 23:09 | `families/small` from its record | [`c7d05c1`](https://github.com/arkdong/simdata/commit/c7d05c1) | `haiku-rules` |

Where no code is named, the commit was not noted, or it is not part of the public history. The two `let-go` runs had one line in another place than `c7d05c1`.

## Samples

`samples/NAME.txt` was written while the run of that name was going on, one line every 5 seconds, and every second for `recorded` and `recorded-faster`. There is none for `small`, `again`, `story` and `film`. `samples/main-small-files.txt` belongs to `main-small` and has only the time and the gateway's open files, about three times a second.

| Column | What it is |
| --- | --- |
| `time` | UTC |
| `machines`, `points` | How many machines there were, and how many frozen ones to fork from |
| `in_use_MiB`, `available_MiB` | The server's memory: in use, as Virtax last said, and still available at that moment |
| `allocated_MiB` | The memory of all machines, added up |
| `pool_used_MiB` | What Virtax's storage pool held: disks, and the memory of points |
| `disk_used_percent` | How full the server's disk was |
| `same_for_s` | For how many seconds exactly these machines and points had been there |
| `gateway_log_lines` | Lines in the gateway's log (not in `large`) |
| `gateway_MiB`, `controller_MiB`, `gateway_files` | The memory of the gateway and of `simdata grow`, and the gateway's open files (only in `let-go-small`, `let-go-large` and `main-small`) |

Apache-2.0, as on `main`.
