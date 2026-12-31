"use strict";
/* The demo: whoever looks at it forks the recorded small family themselves. At each freeze the market stands still until
   a change is picked, and then goes on in the history that has this change. Everything shown was recorded on Virtax. */

const $ = (id) => document.getElementById(id);
const FAMILY = "view/small/";

/* The changes of the small family in short words. The empty name is the fork that is told nothing new. */
const WHAT = {
  "": "Nothing changes",
  "slow-port": "Seven ships never arrive",
  "lost-records": "Seven arrive, but the feed loses them",
  register: "The port publishes its own count",
  "good-news": "The news says all ten are in",
  "another-story": "The reporter is asked once more",
};
const DONE = {
  "slow-port": "Seven ships will never arrive. No agent is told.",
  "lost-records": "Seven ships will arrive unseen. No agent is told.",
  register: "The port publishes its own count at 09:40.",
  "good-news": "The reporter's answer was replaced. The news says all ten ships are in.",
  "another-story": "The reporter answers the same question once more.",
};
/* What is worth trying after a history, best first. */
const TRY = ["slow-port", "lost-records", "lost-records.register", "slow-port.register", "lost-records.good-news", "register"];

const page = { family: null, picks: [], step: 1, reach: 1, playing: false, seen: new Set() };
const prices = new Prices($("prices"), (step) => step <= Math.ceil(page.reach) - 1 && go(step));
const still = matchMedia("(prefers-reduced-motion: reduce)");

const name = (picks) => picks.filter(Boolean).join(".") || "as-it-was";
const branch = () => page.family.branches.get(name(page.picks));
const root = () => page.family.root;
/* The step at which the market stands still: the next freeze that nothing was picked for, or the end. */
const stop = () => page.family.freezes[page.picks.length] ?? page.family.until + 1;
const frozen = () => page.reach >= stop() && page.picks.length < page.family.freezes.length;
const over = () => page.reach >= page.family.until + 1;

async function open() {
  const read = async (path, how) => {
    const answer = await fetch(FAMILY + path);
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return answer[how]();
  };
  const [manifest, report] = await Promise.all([read("manifest.json", "json"), read("report.json", "json")]);
  const family = Family.of(manifest);
  const files = [...family.branches.values()].flatMap((one) => ["feed", "truth"].map((kind) => ({ one, kind })));
  const texts = await Promise.all(files.map(({ one, kind }) => read(`${one.name}/${kind}.jsonl`, "text")));
  const first = lines(texts[files.findIndex(({ one, kind }) => one === family.root && kind === "feed")]);
  family.opens = minutes(first[0].time);
  family.until = family.step(first.at(-1).time);
  files.forEach(({ one, kind }, index) => family.file(one, kind, lines(texts[index])));
  Object.assign(page, { family, report });

  // A link can name a history: #lost-records.register
  const asked = location.hash.slice(1);
  if (family.branches.has(asked)) jump(asked);
  else restart();
}

function restart() {
  Object.assign(page, { picks: [], step: 1, reach: 1, playing: true, ahead: null });
  if (still.matches) skip();
  lay();
}

/* The picks that lead to a history, with an empty one for each freeze that it passed unchanged. */
function path(wanted) {
  const line = page.family.branches.get(wanted).line;
  return page.family.freezes.map((step) => line.find((one) => one.step === step)?.short ?? "");
}

function jump(wanted) {
  page.picks = path(wanted);
  page.playing = false;
  page.reach = page.family.until + 1;
  page.step = page.family.until;
  lay();
}

/* Forks at a freeze. What was picked at a later one is forgotten: that future belongs to another history. */
function fork(at, change) {
  page.picks = [...page.picks.slice(0, at), change];
  page.ahead = null;
  page.reach = page.family.freezes[at];
  page.step = page.reach - 1;
  page.playing = true;
  if (still.matches) skip();
  lay();
}

/* Without motion, the market is at its next stop at once. */
function skip() {
  page.reach = stop();
  page.step = page.reach - 1;
  page.playing = false;
}

function lay() {
  const { family } = page;
  if (!family) return;
  const [own, ref] = [branch(), root()];
  const width = $("prices").clientWidth;
  // Every history is laid out, so that the scale stays. Those that nobody has grown yet are not drawn.
  const others = family.histories.filter((one) => one !== own && one !== ref).map((one) => ({ branch: one, as: "other" }));
  const front = own === ref ? [{ branch: own, as: "own" }] : [{ branch: ref, as: "ref" }, { branch: own, as: "own" }];
  prices.lay(family, width, width < 600 ? 220 : 270, [...others, ...front], { ends: true, freezes: family.freezes });
  for (const { as, branch: one, later } of prices.paths) if (as !== "other" || !page.seen.has(one.name)) later.style.display = "none";
  show();
}

function show() {
  const { family, step, reach } = page;
  if (over() && !page.seen.has(branch().name)) {
    page.seen.add(branch().name);
    history.replaceState(null, "", `#${branch().name}`);
  }
  prices.show(step, reach);
  $("clock").textContent = family.time(step);
  $("back").disabled = step <= 1;
  $("next").disabled = frozen() && step >= stop() - 1 || step >= family.until;
  $("play").disabled = frozen() || over();
  if ($("play").dataset.shows !== String(page.playing)) {
    $("play").dataset.shows = page.playing;
    $("play").replaceChildren(sign(page.playing ? "pause" : "play"));
    $("play").setAttribute("aria-label", page.playing ? "Pause" : "Play");
  }
  say();
  forks();
  harbour();
  notes();
}

/* One sentence above the chart: what just happened, or what is to be done. */
function say() {
  const { family, picks, report } = page;
  const own = branch();
  let [head, more] = ["Ten ships are due at a port. Five AI agents trade its share, run the port and report the news.", "Every decision was made by a model."];
  if (over()) {
    const apart = own.price(family.until) - root().price(family.until);
    head = own === root() ? `The morning as it was. It closed at ${dollars(own.price(family.until))}.`
      : `It closed ${apart ? `${dollars(Math.abs(apart))} ${apart > 0 ? "above" : "below"}` : "at the same price as"} the same morning without a change.`;
    more = found(own) ?? "";
  } else if (frozen()) {
    head = picks.length ? "Frozen again, one fork deeper. What changes now?" : "Frozen while all five wait for an answer. What changes in the fork?";
    more = `Virtax captured the whole machine in about ${report.seconds["a freeze"].median.toFixed(2)} s, and started a fork in ${report.seconds["a copy, until everyone in it waits again"].median.toFixed(2)} s.`;
  } else if (picks.length) {
    const last = picks.at(-1);
    head = DONE[last] ?? "A fork without a change. It goes on exactly like the original.";
    more = own === root() ? "" : "Grey is the original, which runs on without the change.";
  }
  if ($("say").textContent !== head) $("say").textContent = head;
  const next = over() && TRY.find((wanted) => !page.seen.has(wanted));
  const key = `${more}|${next}`;
  if ($("more").dataset.shows === key) return;
  $("more").dataset.shows = key;
  const words = next && path(next).filter(Boolean).map((change) => WHAT[change]);
  $("more").replaceChildren(more, next ? el("button", { type: "button", onclick: () => grow(next) }, `Try: ${words.join(". ")}`) : "");
}

/* Takes the way to a history from the first freeze at which it differs from this one. */
function grow(wanted) {
  const want = path(wanted);
  const at = want.findIndex((change, index) => change !== page.picks[index]);
  fork(at, want[at]);
  page.ahead = want;
}

/* What only two histories together can tell. */
function found(own) {
  const { family } = page;
  const change = own.line.find((one) => one.short in { "slow-port": 1, "lost-records": 1 })?.short;
  if (!change) return null;
  const twin = family.branches.get(own.name.replace(change, change === "slow-port" ? "lost-records" : "slow-port"));
  if (!page.seen.has(twin.name)) return null;
  const closed = (one) => one.price(family.until);
  const other = change === "slow-port" ? "arrived unseen" : "never arrived";
  if (closed(own) === closed(twin)) return `Just as when the seven ships ${other}: nobody in the market could tell. Only the answer key can.`;
  return `When the seven ships ${other}, the same step closed at ${dollars(closed(twin))}.`;
}

/* The changes to pick from, under the chart: a group for each freeze. One that was grown says how it closed. */
function forks() {
  const { family, picks } = page;
  const key = JSON.stringify([picks, frozen(), page.seen.size]);
  if ($("forks").dataset.shows === key) return;
  $("forks").dataset.shows = key;
  const focus = document.activeElement?.closest("#forks button")?.dataset.pick;
  $("forks").replaceChildren(...family.freezes.map((step, at) => {
    const changes = ["", ...new Set(family.histories.filter((one) => one.step === step && one.change).map(({ short }) => short))]
      .sort((a, b) => Object.keys(WHAT).indexOf(a) - Object.keys(WHAT).indexOf(b));
    const ready = at < picks.length || (at === picks.length && frozen());
    return el("fieldset", { class: at === picks.length && frozen() ? "now" : "", disabled: !ready },
      el("legend", {}, family.time(step)),
      changes.map((change) => {
        const last = at === family.freezes.length - 1;
        const leaf = last && family.branches.get(name([...picks.slice(0, at), change]));
        const closed = leaf && ready && page.seen.has(leaf.name) && dollars(leaf.price(family.until));
        return el("button", { type: "button", "data-pick": `${at}${change}`, "aria-pressed": String(picks[at] === change), onclick: () => fork(at, change) },
          WHAT[change] ?? change, closed && el("span", {}, closed));
      }));
  }));
  if (focus) [...$("forks").querySelectorAll("button")].find((one) => one.dataset.pick === focus)?.focus({ preventScroll: true });
}

/* The ships twice: as the feed has them, and as they are. */
const SHIP = "M2 13h40l-5 9H7zM8 6h7v6H8zM16 6h7v6h-7zM16 1h7v4h-7zM24 6h7v6h-7zM34 3h5v9h-5z";

function harbour() {
  const { family, step } = page;
  const ships = root().minute(0).feed.find(({ kind }) => kind === "schedule").ships;
  if (!$("harbour").firstChild) {
    const row = (as, who) => el("tr", { class: as }, el("th", { class: "who" }, who),
      ships.map(() => el("td", {}, el("svg", { viewBox: "0 0 44 23" }, el("path", { d: SHIP })))), el("td", { class: "sum" }));
    $("harbour").append(el("table", { class: "quay" }, el("tbody", {}, row("feed", "On the feed"), row("truth", "In truth"))));
  }
  const past = Array.from({ length: step + 1 }, (_, at) => branch().minute(at));
  const [feed, truth] = ["feed", "truth"].map((kind) => past.flatMap((minute) => minute[kind]));
  const draw = (as, state) => {
    const at = ships.map(state);
    const row = $("harbour").querySelector(`.${as}`);
    row.querySelectorAll("td:not(.sum)").forEach((cell, index) => {
      cell.className = at[index];
      cell.title = ships[index].ship;
    });
    row.lastChild.replaceChildren(el("b", {}, `${at.filter((is) => is === "berth").length} in`));
  };
  const due = ({ due }) => family.step(due) <= step;
  draw("feed", (one) => (feed.some((line) => line.kind === "tracking" && line.ship === one.ship) ? "berth" : due(one) ? "lost" : "sea"));
  draw("truth", (one) => {
    if (truth.some((line) => line.kind === "diverted" && line.ship === one.ship)) return "away";
    return !due(one) ? "sea" : truth.find((line) => line.kind === "due" && line.ship === one.ship)?.docks ? "berth" : "never";
  });
}

/* The minute at the right: the news, the trades, and what each agent decided and why. */
const WHO = { dispatcher: "Port", wire: "Reporter", "trader-1": "Trader 1", "trader-2": "Trader 2", "trader-3": "Trader 3", Feed: "News", Market: "Market" };

function notes() {
  const { family, step } = page;
  const key = `${branch().name} ${step}`;
  if ($("detail").dataset.shows === key) return;
  $("detail").dataset.shows = key;
  const opened = new Set([...$("detail").querySelectorAll("details[open]")].map((one) => one.closest("section").dataset.name));
  $("detail").replaceChildren(
    el("h3", { class: "time" }, family.time(step)),
    ...parts(family, branch(), step).filter((part) => part.name !== "Answer key" && part.name !== "Market").map((part) =>
      el("section", { "data-name": part.name }, el("h4", {}, WHO[part.name] ?? part.name), part.lines?.length === 0 ? el("p", { class: "empty" }, "Nothing new") : shown(part))),
  );
  for (const one of $("detail").querySelectorAll(".why")) one.tabIndex = 0; // a click unfolds it
  for (const one of $("detail").querySelectorAll("details")) one.open = opened.has(one.closest("section").dataset.name);
}

/* Shows a minute that the market has reached, or lets it reach one more. */
function go(step) {
  if (step + 1 > stop()) return;
  page.playing = false;
  page.step = step;
  page.reach = Math.max(page.reach, step + 1);
  show();
}

let before = performance.now();
function frame(now) {
  const passed = Math.min(0.1, (now - before) / 1000);
  before = now;
  if (page.family && page.playing) {
    page.reach = Math.min(stop(), page.reach + passed / 1.3); // a minute takes 1.3 seconds
    const step = Math.max(1, Math.ceil(page.reach) - 1);
    if (page.reach >= stop()) page.playing = false;
    const changed = step !== page.step || !page.playing;
    page.step = step;
    if (changed) show();
    else prices.show(step, page.reach);
    // Somebody who asked for a history further down does not have to pick again on the way.
    if (frozen() && page.ahead) {
      const [ahead, at] = [page.ahead, page.picks.length];
      page.ahead = null;
      setTimeout(() => page.picks.length === at && frozen() && fork(at, ahead[at]), 1200);
    }
  }
  requestAnimationFrame(frame);
}

$("play").append(sign("play"));
$("play").addEventListener("click", () => {
  page.playing = !page.playing;
  show();
});
$("back").addEventListener("click", () => go(page.step - 1));
$("next").addEventListener("click", () => go(page.step + 1));
$("again").addEventListener("click", restart);
new ResizeObserver(([{ contentRect }]) => contentRect.width !== prices.width && lay()).observe($("prices"));
open().catch((error) => {
  $("more").textContent = `The recorded market could not be loaded (${error.message}).`;
});
requestAnimationFrame(frame);
