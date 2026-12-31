# The film

It plays at the top of the [README](../README.md), and lasts 2 minutes 11. All curves in it are drawn from the families in this repository. This is what is said:

**What it is.** A market happens only once. You never get to see the same morning with one thing changed. SimData lets you. It runs a small market inside one Virtax machine: five AI agents trade the share of a port, and ten ships are due this morning. At nine thirty-two it freezes the machine, and forks it three ways.

**Three mornings.** In the first, nothing changes: all ten ships dock, and the price holds. In the second, seven ships never arrive, and the price falls. In the third they do arrive, but the tracking feed misses them. The traders can't tell, so the price falls just the same. Only the answer key knows which morning is which. That's what SimData makes: histories that share a past and differ by one known cause, to test a trading model on what could have happened.

**How, on Virtax.** The hard part is the fork itself. Every agent is a running program, halfway through a question to its model. Copy the machine, and that connection is dead.

1. A host service holds back every answer until all the agents are waiting. Then Virtax captures the machine as a point, in a sixth of a second.
2. New machines start from that point. In each one, a Virtax hook wakes a guest service, which asks the open questions again.
3. The host service asks Virtax who's calling. The machine's labels say which fork it is, and each fork gets its own answer.

**What came of it.** Then the forks are forked again, six levels deep. One morning becomes a hundred and ninety-two histories. And that many can be compared. When the port says how many ships it really has, the price recovers in eighteen pairs. In all eighteen, the feed had missed the ships. As a check, every world was also run from the very beginning, with no fork. All three hundred and seventy came out identical, byte for byte. Forking took five minutes. Running each from the beginning took forty-three.

SimData. Market histories with an answer key, forked on Virtax.
