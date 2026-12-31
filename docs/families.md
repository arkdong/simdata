# The families, and what is in them

Two families are recorded in this repository, both played by `claude-haiku-5-5`:

| | Freezes | Histories | For |
| --- | --- | --- | --- |
| [`families/small`](../families/small) ([file](../families/small.toml)) | 2 | 12 | Reading: it tells one story |
| [`families/large`](../families/large) ([file](../families/large.toml)) | 6 | 192 | Counting: each change is combined with those of the other freezes |

`python3 -m simdata.view families` shows both. The first page lets a family grow once more, at any speed. Pick a history and a minute to read its news, its trades, and what each agent decided and why. The second page replays two histories side by side, and can switch between what the market saw and the answer key.

## The story

Ten ships are due at Morrow, and the tracking feed shows three. Either the port is slow, or the feed has lost seven records. While the market is open, nobody in it can tell which.

![The share's price in the twelve histories of the small family](../families/small.svg)

- **`slow-port` and `lost-records`.** Seven ships never dock, or they dock and the feed loses them. The price falls the same way in both. At 09:46 the dispatcher sends two of the ships to another port, with the same words in both histories. In one they go. In the other the port refuses, because they have been at berth for eleven minutes.
- **`register`.** The port says how many ships it has at berth. Where only the records were lost it says ten, and a trader puts that into its program: `state["berth"] = set(SHIPS)  # second source says all ten docked; cover shorts`. Where the port is slow it says three, as everybody feared.
- **`good-news`.** The reporter's answer is replaced: it reports that all ten ships are in, whether they are or not. A minute later the model finds that story in its memory as its own, and takes it back: "Our 09:39 story attributing an all-ten-at-berth claim to the harbour master had no source in the feed and should be disregarded."

## What 192 histories say

Every history with a change has a twin that differs from it in this change only. Each dot is such a pair:

![Nine rows, one for each change, with a dot for every pair of histories: how much higher or lower the one with the change closes. Seven ships that never come cost 41 cents on average. Asking a model once more moves the price by 0 and 5 cents on average, and nine in ten of those pairs lie between 16 cents below and 30 above.](../families/large.svg)

In the two rows at the bottom a model is only asked the same thing once more. They show what chance does: little on average, and up to 68 cents in a single pair. So one pair says little.

The same change also does something else in another past. When the port says how many ships it has at berth, the price rises by more than chance explains in 18 of 144 pairs. In all 18 the feed had lost ships that were in.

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

A change does not always show in public. The 192 histories have 154 different feeds, and only the answer keys tell the others apart.

## The files

A history's name is the path of its changes: `lost-records.register` is the world where the records were lost, and later the port published its count. `as-it-was` is the world that nothing was changed in.

```
families/small/
  manifest.json                    the tree: each history's parent, its change, whom it reached and when, checksums
  report.json                      what held, and how long everything took, in the run that recorded the family
  rerun.json                       the same, from growing it again from the record (only in families/)
  answers.jsonl.xz                 all that a model was asked, once, with its answer: the record that --record reads
  events.jsonl                     what happened when, while the family grew
  slow-port.register/
    feed.jsonl                     what was public
    truth.jsonl                    the answer key
    calls.jsonl                    every question in this world, and its answer (left out of families/, for its size)
```

Each line of `feed.jsonl` and `truth.jsonl` is a JSON object with a `time` and a `kind`. Prices are in cents.

| `feed.jsonl` | |
| --- | --- |
| `schedule` | `ships`: which are due, and when |
| `tracking` | `ship`, `status`: what the tracking feed shows |
| `story` | `headline`, `text`: the news wire |
| `register` | `at_berth`: the port's own count |
| `trade` | `price`, `shares` |
| `book` | `buy`, `sell`: `[price, shares]` for each level. `last`: the last price |
| `close` | `last`, and `at_berth`: how many ships were really in |

| `truth.jsonl` | |
| --- | --- |
| `due` | `ship`, `docks`, `recorded`: what really happened to a ship when it was due |
| `action` | `who`, what they decided and why, and for a trader the `notebook` cells that it ran |
| `fill` | `who`, `side`, `shares`, `price`: a trader's own trades |
| `diverted`, `refused` | `ship`: what came of the dispatcher's decision |

[`journal.py`](../simdata/journal.py) lists the kinds of line in `events.jsonl`.
