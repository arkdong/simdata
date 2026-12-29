"use strict";
/* The window that shows a family while it grows. All that is on it follows from the events up to one moment. So a family
   that is done can grow once more on the page, at any speed. */

/* What is known of a family at one moment. */
class Growth {
  constructor() {
    this.family = null;
    this.given = 0; // answers that participants were given
    this.asked = 0; // those that a model was asked for
    this.freezing = []; // how long each freeze took, in seconds
    this.copying = [];
    this.lanes = []; // for every machine at a time, the worlds that ran in it one after another
    this.models = new Set();
  }

  take(event) {
    if (Object.hasOwn(HAPPENS, event.kind)) HAPPENS[event.kind](this, event, this.world(event.branch));
  }

  /* A branch, or its rerun from the beginning. */
  world(name) {
    const branch = this.family?.branches.get(name?.replace(/^again-/, ""));
    if (!name?.startsWith("again-")) return branch;
    return (branch.again ??= { branch, state: "planned", now: 1 });
  }

  starts(world, at) {
    world.state = "starting";
    let lane = this.lanes.find((lane) => lane.at(-1).to !== undefined);
    if (!lane) this.lanes.push((lane = []));
    world.run = { world, from: at };
    lane.push(world.run);
  }

  get histories() {
    return this.family?.histories ?? [];
  }

  /* Holds every world that is done against the one that it has to be the same as. */
  compare() {
    const same = (one, other) => (one.sum && other.sum ? one.sum === other.sum : undefined);
    const branches = [...this.family.branches.values()];
    this.unchanged = branches.filter(({ unchanged }) => unchanged).map((copy) => same(copy, copy.parent));
    this.reruns = branches.filter(({ again }) => again).map((branch) => same(branch.again, branch));
    for (const branch of branches) {
      const checks = [branch.unchanged ? same(branch, branch.parent) : undefined, branch.again && same(branch.again, branch)];
      branch.held = checks.includes(false) ? false : checks.includes(true) ? true : undefined;
    }
  }
}

const HAPPENS = {
  family(growth, { name, freezes, machines, reruns, began }) {
    growth.family = new Family(name);
    growth.family.plan(freezes);
    Object.assign(growth, { machines, planned: reruns, began });
  },
  boots: (growth, { at }, world) => growth.starts(world, at),
  copies: (growth, { at }, world) => growth.starts(world, at),
  runs(growth, { at }, branch) {
    Object.assign(branch, { state: "alive", now: branch.step });
    branch.run.ready = at;
    growth.copying.push(at - branch.run.from);
  },
  minute(growth, { at, step, change, world: { time, until, since } }, world) {
    const { family } = growth;
    if (world.state !== "over") world.state = "alive";
    world.now = step;
    world.run.ready ??= at;
    if (time) family.opens = minutes(time) - step;
    if (until) family.until = family.step(until);
    if (world.branch) return;
    world.own(step);
    if (since) growth.write(world, since);
  },
  told(growth, { step, ...told }, branch) {
    branch.own(step).told.push(told);
    growth.given += told.source !== "change";
    growth.asked += told.source === "model";
    if (told.source !== "change") growth.models.add(told.model);
  },
  frozen(growth, { at, step, seconds }, branch) {
    (branch.points ??= new Map()).set(step, { seconds });
    (branch.run.freezes ??= []).push(at);
    growth.freezing.push(seconds);
  },
  forgotten(growth, { step }, branch) {
    branch.points.get(step).gone = true;
  },
  ends(growth, { at, sum, since }, world) {
    if (!world.branch) growth.write(world, since);
    Object.assign(world, { state: "over", sum });
    world.run.to = at;
  },
  report: (growth, report) => (growth.report = report),
  stopped: (growth, { why }) => (growth.stopped = why),
};

/* The lines of a minute that is over. A copy's first ones are its parent's last. */
Growth.prototype.write = function (branch, since) {
  for (const [file, lines] of Object.entries(since)) {
    const own = lines.filter(({ time }) => this.family.step(time) >= branch.step);
    this.family.file(branch, file.replace(".jsonl", ""), own);
  }
};

/* The machines at work over the seconds since the beginning, and the moment that the page shows. */
class Machines {
  constructor(box, go, pick) {
    this.svg = box.appendChild(el("svg", { class: "lanes", role: "img", "aria-label": "Which world ran in which machine, and when" }));
    this.go = go;
    this.svg.addEventListener("pointerdown", (event) => {
      this.world = event.target.world;
      this.svg.setPointerCapture(event.pointerId);
      this.move(event);
    });
    this.svg.addEventListener("pointermove", (event) => {
      if (!event.buttons || !event.movementX) return;
      this.world = undefined; // it is not a click on a world, but the moment being moved
      this.move(event);
    });
    this.svg.addEventListener("pointerup", () => this.world && pick(this.world.branch ?? this.world));
  }

  move({ clientX }) {
    const x = clientX - this.svg.getBoundingClientRect().left - 1;
    this.go(Math.max(0, Math.min(1, x / (this.width - 2))) * this.end);
  }

  /* Draws all the worlds that ran so far. The width of a second is set by what draws the moment. */
  lay(width, growth) {
    this.width = width;
    const [top, tall, gap] = [20, 10, 3];
    const lanes = Math.max(growth.machines ?? 1, growth.lanes.length);
    this.top = top;
    this.height = top + lanes * (tall + gap);
    this.svg.setAttribute("width", width);
    this.svg.setAttribute("height", this.height + 20);
    this.open = [];
    // The worlds that are run once more begin together, after the last history is done.
    this.reruns = Math.min(...growth.lanes.flat().filter(({ world }) => world.branch).map(({ from }) => from));
    const bars = growth.lanes.flatMap((lane, index) => lane.flatMap((run) => {
      const y = top + index * (tall + gap);
      const { world, from, ready, to, freezes = [] } = run;
      const kind = world.branch ? "again" : world.parent ? "copy" : "first";
      const until = (end) => Math.max(0, (end ?? this.end ?? from) - from);
      const starts = el("rect", { class: `starts ${kind}`, x: from, y, height: tall, width: until(ready) });
      const lives = ready !== undefined && el("rect", { class: `lives ${kind}`, x: ready, y, height: tall, width: Math.max(0, until(to) - (ready - from)) });
      for (const bar of [starts, lives]) {
        if (!bar) continue;
        bar.world = world;
        bar.append(el("title", {}, `${world.branch ? `${world.branch.name}, once more from the beginning` : world.name}${to ? `: ${seconds(to - from)}` : ""}`));
      }
      if (to === undefined) this.open.push(ready === undefined ? { bar: starts, from } : { bar: lives, from: ready });
      return [starts, lives, ...freezes.map((at) => el("path", { class: "froze", d: `M${at} ${y}v${tall}` }))].filter(Boolean);
    }));
    this.bars = el("g", {}, bars);
    this.axis = el("g", {});
    this.later = el("rect", { class: "later", y: top, height: this.height - top });
    this.hand = el("path", { class: "hand" });
    this.svg.replaceChildren(this.bars, this.later, this.axis, this.hand);
    this.end = undefined;
  }

  /* The moment that is shown, of all that there are so far. */
  show(clock, end) {
    if (this.end !== end) {
      this.end = end;
      this.wide = (this.width - 2) / end;
      this.bars.setAttribute("transform", `translate(1 0) scale(${this.wide} 1)`);
      const every = [5, 10, 15, 30, 60, 120, 300, 600].find((every) => every * this.wide >= 60) ?? 1800;
      const ticks = Array.from({ length: Math.floor(end / every) + 1 }, (_, index) => index * every);
      const again = 1 + this.reruns * this.wide;
      const late = again > this.width - 170;
      this.axis.replaceChildren(...[
        ...ticks.filter((at) => at * this.wide < this.width - 34).map((at) => el("text", { class: at ? "tick" : "tick start", x: 1 + at * this.wide, y: this.height + 15 }, clockTime(at))),
        (again > 130 || this.reruns > end) && el("text", { class: "phase", x: 1, y: 12 }, "Grown by copying"),
        this.reruns <= end && el("text", { class: "phase", x: late ? this.width - 1 : again, y: 12, "text-anchor": late ? "end" : "start" }, "Run again from the beginning"),
      ].filter(Boolean));
    }
    const x = 1 + clock * this.wide;
    this.later.setAttribute("x", x);
    this.later.setAttribute("width", Math.max(0, this.width - x));
    this.hand.setAttribute("d", `M${x} ${this.top - 3}V${this.height + 3}`);
    for (const { bar, from } of this.open) bar.setAttribute("width", Math.max(0, clock - from));
  }
}

const clockTime = (at) => `${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, "0")}`;
const count = (number) => number.toLocaleString("en");
const median = (all) => {
  const [sorted, half] = [all.toSorted((a, b) => a - b), (all.length - 1) / 2];
  return (sorted[Math.floor(half)] + sorted[Math.ceil(half)]) / 2;
};
const $ = (id) => document.getElementById(id);

const page = {
  events: [],
  taken: 0, // how many of the events the growth on the page has
  growth: new Growth(),
  clock: 0, // the moment on the page, in seconds since the beginning
  live: true, // whether it follows the run
  playing: false,
  chosen: { follow: true }, // the history and the minute in the notes. No step: its newest minute
};
const tree = new Tree($("tree"), (branch, step) => choose(branch, step));
const machines = new Machines($("lanes"), (clock) => over() && go(clock), (branch) => choose(branch, null));

const last = () => page.events.at(-1);
const over = () => ["report", "stopped"].includes(last()?.kind);

/* Shows another moment. To go back, everything is taken anew from the beginning. */
function go(clock) {
  page.live = false;
  page.clock = Math.max(0, Math.min(clock, last().at));
  if (page.taken && page.events[page.taken - 1].at > page.clock) {
    page.growth = new Growth();
    page.taken = 0;
  }
  take(true);
}

/* Takes the events up to the moment on the page. After a jump nothing moves: it is just there. */
function take(jump) {
  const events = [];
  while (page.taken < page.events.length && page.events[page.taken].at <= page.clock) events.push(page.events[page.taken++]);
  if (!events.length && !jump) return;
  for (const event of events) page.growth.take(event);
  const { family } = page.growth;
  if (!family) return;
  // Of a family that is done, the hours of its market are known from the beginning.
  if (page.whole) [family.opens, family.until] = [page.whole.family.opens, page.whole.family.until];
  if (!tree.fits(family)) lay();
  tree.family = family;
  if (jump) {
    for (const branch of family.branches.values()) Object.assign(branch, { reach: aim(branch), stale: true });
  }
  // The line of a copy shows how far it is from its parent, so it changes with both.
  for (const branch of events.map(({ branch }) => family.branches.get(branch)).filter(Boolean)) {
    for (const one of [branch, ...branch.copies]) one.stale = true;
  }
  // The bars change with all that happens to a machine. One that boots is ready with its first minute.
  page.lanes ||= jump || events.some(({ kind, step }) => kind !== "told" && (kind !== "minute" || step === 1));
  say();
}

/* Up to where the line of a branch goes. */
const aim = ({ state, step, now }) => (state === "over" ? page.growth.family.until + 1 : state === "alive" ? now : Math.max(1, step));

function lay() {
  const { family } = page.growth;
  if (!family) return;
  const wide = innerWidth > 1000;
  // Only rows of colour need a key: a line shows by itself whether it is above its parent or below.
  $("key").hidden = family.rows.length <= MOST_ROWS;
  $("machines").hidden = false;
  const taken = $("machines").offsetHeight + $("key").offsetHeight + $("tree").getBoundingClientRect().top + scrollY;
  tree.lay(family, $("tree").clientWidth, wide ? Math.max(300, innerHeight - taken) : 520);
  for (const branch of family.branches.values()) branch.stale = true;
  page.lanes = true;
  mark();
}

let before = performance.now();
function frame(now) {
  const passed = Math.min(0.25, (now - before) / 1000);
  before = now;
  if (page.live && page.lead !== undefined) page.clock = Math.max(page.clock, now / 1000 + page.lead);
  if (page.playing) {
    page.clock = Math.min(last().at, page.clock + passed * Number($("speed").value));
    if (page.clock === last().at) page.playing = false;
    controls();
  }
  if (page.events.length) {
    if (over() && page.live) page.clock = Math.min(page.clock, last().at);
    take(false);
    if (page.growth.family) move(passed);
  }
  requestAnimationFrame(frame);
}

const still = matchMedia("(prefers-reduced-motion: reduce)");

/* Brings all lines a little nearer to where they belong. */
function move(passed) {
  const { growth } = page;
  const { family } = growth;
  const near = still.matches ? 1 : 1 - Math.exp(-passed * 14);
  const nearer = (one, to) => {
    const from = one.reach ?? Math.max(1, one.step ?? 1);
    one.reach = Math.abs(to - from) < 0.01 ? to : from + (to - from) * near;
    return one.reach !== from;
  };
  const moved = new Set();
  for (const branch of family.branches.values()) {
    if (nearer(branch, aim(branch)) || branch.stale || (moved.has(branch.parent) && !tree.thin)) {
      tree.draw(branch, branch.reach);
      moved.add(branch);
      branch.stale = false;
    }
  }
  if (tree.grown) {
    tree.grown = false;
    for (const branch of family.branches.values()) branch.stale = true;
  }
  const alive = [];
  for (const branch of family.branches.values()) {
    if (branch.state === "alive") {
      const told = new Set(branch.minute(branch.now)?.told.map(({ who }) => who));
      const answered = who(family, branch).map((one) => told.has(one));
      alive.push({ branch, reach: branch.reach, answered, held: isHeld(family, branch) });
    }
    if (branch.again?.state === "alive") {
      nearer(branch.again, branch.again.now);
      alive.push({ branch, reach: branch.again.reach, again: true });
    }
  }
  tree.heads(alive);

  if (page.lanes) {
    machines.lay($("lanes").clientWidth, page.whole ?? growth);
    page.lanes = false;
  }
  machines.show(page.clock, over() ? last().at : Math.max(30, page.clock * 1.02));
  const silent = over() ? 0 : page.clock - last().at;
  const rest = over() ? ` / ${clockTime(last().at)}` : silent > 60 ? ` · no news for ${clockTime(silent)}` : "";
  const time = clockTime(page.clock);
  if (time + rest !== page.time) $("clock").replaceChildren(time, el("span", {}, rest));
  page.time = time + rest;
}

/* Whether a world waits for its machine to be frozen: nobody in it gets an answer before that. */
function isHeld(family, { unchanged, step, now, points }) {
  return !unchanged && now > step && family.freezes.includes(now) && !points?.has(now);
}

/* Who takes part. In the first minute only those are known who have an answer. */
function who(family, branch) {
  return family.people.length ? family.people : [...new Set(branch.minute(branch.now)?.told.map(({ who }) => who))].sort();
}

/* The line at the top: the family, how far it is, and what was measured and checked so far. */
function say() {
  const { growth } = page;
  growth.compare();
  const { family, histories, unchanged, reruns, report, stopped } = growth;
  const done = histories.filter(({ state }) => state === "over").length;
  const state = stopped ? ["bad", `Stopped: ${stopped}`] : report ? ["", ""] : done < histories.length ? ["busy", "Growing"] : ["busy", "Checking"];
  const models = [...growth.models].map((model) => (model === "stand-in" ? "the stand-in" : model)).join(" and ");
  const day = new Date(growth.began).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  const took = (all) => (all.length ? seconds(median(all)) : "–");
  const held = (checks, total = checks.length) => {
    const good = checks.filter(Boolean).length;
    return [`${good} / ${total}`, checks.includes(false) ? "broken" : total && good === total ? "ok" : ""];
  };
  const [caused, of] = report?.proofs["nothing differs before a change, or without one"]?.split(" of ") ?? [];
  const figures = [
    ["Histories", `${done} / ${histories.length}`],
    ["Freeze", took(growth.freezing), "", "group"],
    ["Copy", took(growth.copying)],
    ["Answers from the model", growth.given ? `${count(growth.asked)} / ${count(growth.given)}` : "–", "", "group"],
    ["Unchanged copies identical", ...held(unchanged), "group"],
    ["Reruns identical", ...held(reruns, growth.planned ?? family.branches.size)],
    ["Differ only by the change", caused ? `${caused} / ${of}` : "–", caused ? (caused === of ? "ok" : "broken") : ""],
  ];
  const said = JSON.stringify([family.name, state, models, day, figures]);
  if (said !== page.said) {
    page.said = said;
    $("name").textContent = family.name;
    $("state").className = `state ${state[0]}`;
    $("state").textContent = state[1];
    $("about").textContent = [models, day].filter(Boolean).join(" · ");
    $("figures").replaceChildren(...figures.map(([what, figure, how, group]) => el("div", { class: group }, el("dt", {}, what), el("dd", { class: how }, figure))));
  }
  if (page.chosen.follow) follow(family);
  mark();
}

/* As long as nobody has picked a history, the page shows one that lives: the same until it is over, then the newest. */
function follow(family) {
  const now = family.branches.get(page.chosen.name);
  if (now?.state === "alive") return;
  const lanes = page.growth.lanes.map((lane) => lane.at(-1)).filter(({ world }) => world.state === "alive" && tree.row.has(world.name));
  const newest = lanes.sort((a, b) => b.from - a.from)[0]?.world;
  page.chosen = { name: (newest ?? now ?? family.root).name, step: null, follow: true };
}

function choose(branch, step) {
  page.chosen = { name: branch.name, step };
  mark();
  controls();
}

/* The history and the minute that were picked: on the tree, and in the notes beside it. */
function mark() {
  const { family } = page.growth;
  const branch = family?.branches.get(page.chosen.name);
  if (!branch) return;
  const newest = branch.state === "over" ? family.until : branch.state === "alive" ? branch.now : Math.max(1, branch.step);
  const step = page.chosen.step ?? newest;
  tree.select([{ branch, step }]);
  // Once a family is written down, any of its histories can be laid beside its parent.
  $("replay").hidden = last().kind !== "report";
  const pair = branch.parent && !branch.unchanged ? { one: branch.name, two: branch.parent.name } : {};
  $("replay").href = `replay.html?${new URLSearchParams({ family: page.path, ...pair })}`;
  $("replay").title = pair.one ? `Replay ${branch.short} beside ${branch.parent.short}` : "";
  const what = JSON.stringify([page.growth.began, branch.name, step, branch.state, branch.now, branch.parent?.now, branch.minute(step), branch.again?.state, branch.held, branch.points?.size, page.chosen.step == null, branch.run?.to]);
  if (what === page.shown) return;
  page.shown = what;
  detail($("detail"), family, branch, step);
}

function detail(box, family, branch, step) {
  const opened = new Set([...box.querySelectorAll("details[open]")].map((one) => one.closest("section").dataset.name));
  const lived = branch.state === "over" || step < branch.step || (branch.state === "alive" && step <= branch.now);
  const prices = el("div", { class: "small" });
  const to = (step) => () => choose(branch, step);
  const all = parts(family, branch, step);
  const { state, price, apart } = standing(family, branch);

  box.replaceChildren(...[
    branch.parent && el("nav", { class: "trail", "aria-label": "Copied from" }, branch.line.slice(0, -1).map((one) => el("button", { type: "button", onclick: () => choose(one, null) }, one.short))),
    el("div", { class: "quote" }, el("h2", {}, branch.short), price !== undefined && el("b", {}, dollars(price))),
    el("p", { class: "standing" }, state, apart),
    branch.change && el("div", { class: "change" }, changeInWords(family, branch.change).map((words, index) => el("p", {}, !index && el("b", {}, family.time(branch.step)), words))),
    making(branch),
    prices,
    el(
      "div",
      { class: "stepper" },
      el("button", { type: "button", class: "icon", "aria-label": "The minute before", disabled: step <= 1, onclick: to(step - 1) }, "‹"),
      el("h3", {}, family.time(step)),
      el("button", { type: "button", class: "icon", "aria-label": "The next minute", disabled: step >= family.until, onclick: to(step + 1) }, "›"),
      el("button", { type: "button", class: "latest", "aria-pressed": page.chosen.step == null, onclick: to(null) }, "Latest"),
    ),
    copies(branch, step),
    ...(lived && all.length
      ? all.map((part) => el("section", { "data-name": part.name }, el("h4", {}, part.name), shown(part)))
      : [el("p", { class: "empty" }, lived ? "Nobody has an answer yet." : "Nothing has happened here yet.")]),
  ].filter(Boolean));
  for (const section of box.querySelectorAll("section")) {
    if (opened.has(section.dataset.name)) section.querySelector("details")?.setAttribute("open", "");
  }

  const chart = new Prices(prices, (step) => choose(branch, step));
  chart.lay(family, prices.clientWidth, 132, [...(branch.parent ? [{ branch: branch.parent, as: "ref" }] : []), { branch, as: "own" }]);
  chart.show(step);
}

/* Where a history stands: what it does now, its newest price, and how far that is from its parent's. */
function standing(family, branch) {
  const { state, now, parent, again } = branch;
  const words = (how, text) => el("span", { class: how }, text);
  if (state === "planned") return { state: words("", parent ? `Waits to be copied from ${parent.short}` : "Waits for its machine") };
  if (state === "starting") return { state: words("busy still", parent ? `Being copied from ${parent.short}` : "Its machine is starting") };
  const newest = state === "over" ? family.until : now;
  const at = branch.price(newest) === undefined ? newest - 1 : newest;
  const gap = parent ? branch.apart(at) : undefined;
  const apart = gap === undefined ? undefined : el("span", {}, gap ? `${signed(gap)} to ${parent.short}` : `same as ${parent.short}`);
  if (state === "alive") {
    const held = isHeld(family, branch);
    return { state: words(held ? "busy still" : "busy", `${held ? "Freezing" : "Live"} at ${family.time(now)}`), price: branch.price(at), apart };
  }
  return { state: words("", again && again.state !== "over" ? "Closed, and runs again" : "Closed"), price: branch.price(at), apart };
}

/* How a world came to be, and what it was held against. */
function making(branch) {
  const { parent, unchanged, run, again } = branch;
  if (!run?.ready) return null;
  const same = (one, other) => (one.sum && other.sum ? one.sum === other.sum : undefined);
  const said = (held) => [held ? "identical" : "differs", held ? "ok" : "broken"];
  const facts = [
    [parent ? "Copied in" : "Started in", seconds(run.ready - run.from)],
    run.to && ["Ran for", seconds(run.to - run.ready)],
    unchanged && same(branch, parent) !== undefined && [`Against ${parent.short}`, ...said(same(branch, parent))],
    again?.sum && branch.sum && [`Run again in ${seconds(again.run.to - again.run.from)}`, ...said(same(again, branch))],
  ].filter(Boolean);
  return el("dl", { class: "facts" }, facts.map(([what, figure, how]) => el("div", {}, el("dt", {}, what), el("dd", { class: how }, figure))));
}

/* If the world is frozen in this minute: how long it took, and what became of its copies. */
function copies(branch, step) {
  const all = branch.copies.filter((copy) => copy.step === step);
  const point = branch.points?.get(step);
  if (!all.length) return null;
  return el("div", { class: "copies" },
    el("p", { class: point ? "" : "planned" }, point ? `Frozen in ${seconds(point.seconds)}` : "Freezes here"),
    all.map((copy) => el("button", { type: "button", onclick: () => choose(copy, null) }, copy.short)));
}

function controls() {
  const done = over();
  const shows = [done, page.playing, !!page.chosen.follow].join();
  if (shows === page.controls) return;
  page.controls = shows;
  const button = $("play");
  if (done) {
    const what = page.playing ? "Pause" : "Play how it grew";
    button.replaceChildren(sign(page.playing ? "pause" : "play"));
    button.setAttribute("aria-label", what);
    button.title = what;
  } else {
    button.textContent = page.chosen.follow ? "Following the run" : "Follow the run";
    button.removeAttribute("aria-label");
    button.title = "";
  }
  button.className = done ? "icon primary" : "";
  button.disabled = !done && !!page.chosen.follow;
  $("speed").hidden = !done;
}

$("play").addEventListener("click", () => {
  if (!over()) {
    page.chosen = { follow: true };
    take(true);
  } else {
    if (!page.playing && page.clock >= last().at) go(0);
    page.playing = !page.playing;
  }
  controls();
});

/* The families that were written down while they grew, the newest first. */
async function families() {
  const all = await (await fetch("families.json", { cache: "no-store" })).json();
  return all.filter(({ has }) => has.includes("events.jsonl"));
}

/* Which family is on the page: the one that the address names, or the newest. */
async function open() {
  const all = await families();
  if (!all.length) return setTimeout(open, 1000);
  const asked = decodeURIComponent(location.hash.slice(1));
  const here = all.find(({ path }) => path === asked) ?? all[0];
  $("families").replaceChildren(...all.map(({ path }) => el("option", { value: path, selected: path === here.path }, path || "this one")));
  $("families").hidden = all.length < 2;
  Object.assign(page, { events: [], taken: 0, growth: new Growth(), clock: 0, live: true, playing: false, whole: undefined, lead: undefined, said: undefined, controls: undefined });
  Object.assign(page, { path: here.path, silent: here.silent });
  page.chosen = { follow: true };
  read(new Tail((here.path && here.path + "/") + "events.jsonl"), here.path);
}

/* Fetches what is new, again and again, until the family is done. */
async function read(tail, path) {
  const first = !page.events.length;
  const events = await tail.more().catch(() => []);
  if (path !== page.path) return;
  page.events.push(...events);
  if (events.length) {
    // The run's clock is at least as far as its newest event. The page stays a little behind, so that nothing comes in jerks.
    const behind = 0.6 - (first ? (page.silent ?? 0) : 0);
    page.lead = Math.max(page.lead ?? -Infinity, last().at - behind - performance.now() / 1000);
    if (first || over()) controls();
    if (first) {
      page.clock = last().at;
      take(true);
    }
    if (over()) {
      page.whole = new Growth();
      for (const event of page.events) page.whole.take(event);
      page.lanes = true;
    }
  }
  if (!over()) setTimeout(() => read(tail, path), 400);
  else if (page.silent !== undefined) next(path); // no time is given where nothing grows
}

/* A family that begins to grow takes the place of one that is done, unless somebody is busy with that one. */
async function next(path) {
  if (path !== page.path) return;
  const [newest] = await families().catch(() => [{ path }]);
  if (newest.path !== path && page.chosen.follow && !page.playing && !location.hash) open();
  else setTimeout(() => next(path), 2000);
}

$("families").addEventListener("change", ({ target }) => (location.hash = encodeURIComponent(target.value)));
addEventListener("hashchange", open);
new ResizeObserver(([{ contentRect }]) => contentRect.width !== tree.width && lay()).observe($("tree"));
addEventListener("resize", lay);
document.fonts?.ready.then(lay);
// In a window of its own, unless the page is shown inside another one.
if (top === self) $("replay").target = "replay";
open();
requestAnimationFrame(frame);
