"use strict";
/* What both windows know of a family: how its tree is made, what stands in its files, and how to say it. */

/* One world of a family. What happened in it before it was copied stands with its parent. */
class Branch {
  constructor(name, parent, change) {
    this.name = name;
    this.parent = parent;
    this.change = change; // none for the world that all others come from
    this.step = change ? change.step : 0; // its first own minute
    this.copies = [];
    this.minutes = new Map();
    this.state = "planned";
    parent?.copies.push(this);
  }

  get short() {
    return this.change?.name ?? this.name;
  }

  get unchanged() {
    return !!this.change && !["world", "answers", "fresh"].some((how) => how in this.change);
  }

  /* From the first world down to this one. */
  get line() {
    return this.parent ? [...this.parent.line, this] : [this];
  }

  own(step) {
    if (!this.minutes.has(step)) this.minutes.set(step, { feed: [], truth: [], told: [] });
    return this.minutes.get(step);
  }

  minute(step) {
    return this.minutes.get(step) ?? (step < this.step ? this.parent.minute(step) : undefined);
  }

  /* What the share was last paid at the end of a minute, in cents. */
  price(step) {
    return this.minute(step)?.feed.findLast((line) => "last" in line)?.last;
  }

  /* How far that is from the same minute in the world that this one was copied from. */
  apart(step) {
    if (!this.parent || step < this.step) return 0;
    const [here, there] = [this.price(step), this.parent.price(step)];
    return here === undefined || there === undefined ? undefined : here - there;
  }
}

class Family {
  constructor(name) {
    this.name = name;
    this.branches = new Map();
    this.freezes = []; // the steps at which worlds are frozen
    this.opens = undefined; // the time of step 0, in minutes after midnight
    this.until = 1; // the last step
    this.people = []; // who takes part, in the order in which the world names them
  }

  add(name, parent, change) {
    const branch = new Branch(name, parent, change);
    this.branches.set(name, branch);
    return branch;
  }

  get root() {
    return this.branches.values().next().value;
  }

  get histories() {
    return [...this.branches.values()].filter((branch) => !branch.unchanged);
  }

  /* Every branch in the order of the picture's rows. Later copies stand nearer to their parent, so that no two
     lines cross. */
  get rows() {
    const under = (branch) => [branch, ...branch.copies.toSorted((a, b) => b.step - a.step).flatMap(under)];
    return this.root ? under(this.root) : [];
  }

  /* The whole tree of a family that is yet to grow. A freeze copies every world that there is, once for each of its
     changes, but not the unchanged copies of earlier ones. */
  plan(freezes) {
    this.freezes = freezes.map((freeze) => freeze.step);
    this.until = Math.max(1, ...this.freezes) + 6; // a guess, until the world says it
    this.add("as-it-was", null, null);
    for (const { changes } of freezes) {
      for (const parent of this.histories) {
        for (const change of changes) {
          this.add(parent.parent ? `${parent.name}.${change.name}` : change.name, parent, change);
        }
      }
    }
  }

  /* The tree of a family that has grown. */
  static of(manifest) {
    const family = new Family(manifest.family);
    const described = new Map(manifest.histories.map((history) => [history.name, history]));
    const add = ({ name, parent, change = null, reached }) => {
      if (family.branches.has(name)) return family.branches.get(name);
      const branch = family.add(name, parent ? add(described.get(parent)) : null, change);
      return Object.assign(branch, { reached, state: "over" });
    };
    // The first world has to come first, wherever it stands.
    add(manifest.histories.find((history) => !history.parent));
    manifest.histories.forEach(add);
    family.freezes = [...new Set(manifest.histories.flatMap(({ change }) => change?.step ?? []))].sort((a, b) => a - b);
    return family;
  }

  step(time) {
    return minutes(time) - this.opens;
  }

  time(step) {
    if (this.opens === undefined) return String(step);
    const at = this.opens + step;
    return `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
  }

  /* Puts the lines of a world's files where they belong: with their minute. */
  file(branch, kind, lines) {
    for (const line of lines) {
      if (line.kind === "action" && !this.people.includes(line.who)) this.people.push(line.who);
      branch.own(this.step(line.time))[kind].push(line);
    }
  }
}

const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const lines = (text) => text.split("\n").filter(Boolean).map((line) => JSON.parse(line));

/* Reads a file that is still being written: every call gives the lines that have come since the last one. */
class Tail {
  constructor(url) {
    this.url = url;
    this.read = 0;
    this.rest = "";
    this.decoder = new TextDecoder();
  }

  async more() {
    // The last byte once more: a server has no answer for a range that is empty.
    const from = Math.max(0, this.read - 1);
    const answer = await fetch(this.url, { headers: { range: `bytes=${from}-` }, cache: "no-store" });
    if (!answer.ok) throw new Error(`${this.url}: ${answer.status}`);
    const all = new Uint8Array(await answer.arrayBuffer());
    const bytes = all.subarray(this.read - (answer.status === 206 ? from : 0));
    this.read += bytes.length;
    const text = this.rest + this.decoder.decode(bytes, { stream: true });
    const end = text.lastIndexOf("\n") + 1;
    this.rest = text.slice(end);
    return lines(text.slice(0, end));
  }
}

/* An element with its attributes and what is in it. Words are always put in as words: a model wrote many of them. */
function el(tag, attributes = {}, ...inside) {
  const drawn = ["svg", "g", "path", "rect", "circle", "line", "text", "tspan", "title", "use"].includes(tag);
  const node = drawn ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) value && node.addEventListener(name.slice(2), value);
    else if (value !== undefined && value !== false) node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...inside.flat(Infinity).filter((one) => one !== undefined && one !== null && one !== false));
  return node;
}

/* What stands on a button that plays or stops. */
const SIGNS = { play: "M3.5 1.5v11l9-5.5z", pause: "M3 2h3v10H3zM8 2h3v10H8z" };
const sign = (name) => el("svg", { width: 14, height: 14, viewBox: "0 0 14 14", "aria-hidden": "true" }, el("path", { d: SIGNS[name] }));

const dollars = (cents) => (cents / 100).toFixed(2);
const signed = (cents) => (cents > 0 ? "+" : cents < 0 ? "−" : "±") + dollars(Math.abs(cents));
const several = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : `${names[0]}`);
const seconds = (time) => (time < 10 ? time.toFixed(2) : time.toFixed(1)) + " s";
const isPlain = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const said = (value) => (typeof value === "string" ? value : JSON.stringify(value));

/* What was changed, in words. Changes of a world that is not known here are shown as its family file has them. */
const fleet = (ships) => (ships.length > 3 ? `${ships.length} ships, ${ships[0]} to ${ships.at(-1)},` : several(ships));
const CHANGES = {
  docks: (value, ships) => `${fleet(ships)} ${value ? "dock" : "never dock"}.`,
  recorded: (value, ships) => `${fleet(ships)} dock, ${value ? "and the tracking feed shows them" : "but the tracking feed loses them"}.`,
  register: (step, _, family) => `The port says at ${family.time(step)} how many ships it has at berth.`,
  maker: (quotes) => `The market maker ${quotes ? "quotes" : "stops quoting"}.`,
};

function changeInWords(family, change) {
  if (!change) return [];
  const facts = new Map(); // what is the same for many things is said once
  const walk = (value, path) => {
    if (isPlain(value)) return Object.entries(value).forEach(([name, inner]) => walk(inner, [...path, name]));
    const key = JSON.stringify([path.at(-1), value]);
    facts.set(key, [...(facts.get(key) ?? []), ...path.slice(-2, -1)]);
  };
  walk(change.world ?? {}, []);
  const words = [...facts].map(([key, whose]) => {
    const [name, value] = JSON.parse(key);
    if (Object.hasOwn(CHANGES, name)) return CHANGES[name](value, whose, family);
    return `${name} = ${said(value)}${whose.length ? ` for ${several(whose)}` : ""}`;
  });
  const fresh = Object.keys(change.fresh ?? {});
  if (fresh.length) words.push(`${several(fresh)} ${fresh.length > 1 ? "ask" : "asks"} the model once more.`);
  for (const [who, answer] of Object.entries(change.answers ?? {})) {
    const { did, why = "" } = deed(answer);
    words.push(`Another answer for ${who}: “${did}${/[.!?]$/.test(did) || !why ? "" : "."}${why && ` ${why}`}”`);
  }
  return words.length ? words : ["Nothing is changed: it has to go on exactly like its parent."];
}

/* What a line of a world's files says. A kind that is not here is shown as it stands. */
const WORDS = {
  schedule: ({ ships }) => `${ships.length} ships are due from ${ships[0].due} to ${ships.at(-1).due}`,
  tracking: ({ ship, status }) => `${ship} is ${status}, says the tracking feed`,
  register: ({ at_berth }) => `The port says that ${at_berth} ships are at berth`,
  close: ({ last, at_berth }) => `The market closes at ${dollars(last)}, with ${at_berth} ships at berth`,
  due: ({ ship, docks, recorded }) =>
    !docks ? `${ship} does not come` : recorded ? `${ship} docks` : `${ship} docks, and the feed loses her`,
  diverted: ({ ship }) => `${ship} is sent to another port`,
  refused: ({ ship, why }) => `${ship} cannot be sent away: ${why}`,
  fill: ({ side, shares, price }) => `${side === "buy" ? "bought" : "sold"} ${shares} at ${dollars(price)}`,
};

function inWords(line) {
  if (Object.hasOwn(WORDS, line.kind)) return WORDS[line.kind](line);
  const rest = Object.entries(line).filter(([name]) => name !== "time" && name !== "kind" && name !== "who");
  return `${line.kind}: ${rest.map(([name, value]) => `${name} ${said(value)}`).join(", ")}`;
}

/* What a participant did in a minute: the thing itself, and why. */
function deed(action) {
  if ("side" in action) {
    const { side, shares, price, why } = action;
    return { did: side === "buy" || side === "sell" ? `${side}s ${shares} at ${dollars(price)}` : "sends no order", why };
  }
  if ("headline" in action) return { did: action.headline || "reports nothing", why: action.text };
  if ("divert" in action) {
    return { did: action.divert.length ? `sends away ${several(action.divert)}` : "sends nobody away", why: action.why };
  }
  const { time, kind, who, notebook, why, ...rest } = action;
  const did = Object.entries(rest).map(([name, value]) => `${name} ${said(value)}`).join(", ");
  return { did: did || "does nothing", why };
}
