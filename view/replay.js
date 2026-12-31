"use strict";
/* The window that replays a family's histories, two at a time: one, and the one it is held against. It needs what every
   family has: its manifest, and the feed and the answer key of each history. */

const $ = (id) => document.getElementById(id);
const page = {
  family: null,
  path: "",
  one: null, // the history on the page
  two: null, // the one it is held against
  step: 1, // the minute on the page
  reach: Infinity, // up to where the lines are inked
  playing: false,
};
const prices = new Prices($("prices"), (step) => go(step));
// A click on the tree picks the history. With the shift key it picks the one to hold it against.
const tree = new Tree($("tree"), (branch, _, event) => pick(event?.shiftKey || event?.altKey || event?.metaKey ? "two" : "one", branch));

const read = async (path, how = "json") => {
  const answer = await fetch(page.path + path, { cache: "no-cache" });
  if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
  return answer[how]();
};

/* Reads one of the two files of a history, once. */
function file(branch, kind) {
  branch.read ??= {};
  return (branch.read[kind] ??= read(`${branch.name}/${kind}.jsonl`, "text").then((text) => page.family.file(branch, kind, lines(text))));
}

async function open() {
  const asked = new URLSearchParams(location.search);
  const all = (await (await fetch("families.json", { cache: "no-store" })).json()).filter(({ has }) => has.includes("manifest.json"));
  if (!all.length) return ($("about").textContent = "There is no family here yet.");
  const here = all.find(({ path }) => path === asked.get("family")) ?? all[0];
  page.path = here.path && here.path + "/";
  $("families").replaceChildren(...all.map(({ path }) => el("option", { value: path, selected: path === here.path }, path || "this one")));
  $("families").hidden = all.length < 2;
  $("live").hidden = !here.has.includes("events.jsonl");
  $("live").href = `index.html#${encodeURIComponent(here.path)}`;

  const [manifest, report] = await Promise.all([read("manifest.json"), read("report.json").catch(() => null)]);
  const family = (page.family = Family.of(manifest));
  const feed = lines(await read(`${family.root.name}/feed.jsonl`, "text"));
  family.opens = minutes(feed[0].time);
  family.until = family.step(feed.at(-1).time);
  const waiting = [...family.branches.values()];
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (waiting.length) await file(waiting.shift(), "feed");
  }));

  const by = manifest["made of"]["answered by"].map((model) => (model === "stand-in" ? "the stand-in" : model)).join(" and ");
  page.about = `${family.name} · ${by}`;
  $("about").hidden = true;
  for (const side of ["one", "two"]) $(side).replaceChildren(...family.rows.map(({ name }) => el("option", {}, name)));
  const [one, two] = [asked.get("one"), asked.get("two")].map((name) => family.branches.get(name));
  [page.one, page.two] = one && two && one !== two ? [one, two] : furthest(family);
  await meet();
  results(report);
}

/* The two histories to begin with: the same change, made in worlds that nobody could tell apart by what was public then,
   and that closed furthest apart. If there are none, the first world and the one that closed furthest from it. */
function furthest(family) {
  const close = (branch) => branch.price(family.until);
  const apart = ([one, two]) => Math.abs(close(one) - close(two));
  const past = (branch) => Array.from({ length: branch.step }, (_, step) => branch.minute(step)?.feed);
  // An unchanged copy is its parent once more: it says nothing new.
  const [root, ...others] = family.rows.filter((branch) => !branch.unchanged);
  const alike = Object.values(Object.groupBy(others, (branch) => branch.short + JSON.stringify(past(branch))));
  const pairs = alike.map((group) => group.sort((a, b) => close(b) - close(a))).map((group) => [group[0], group.at(-1)]);
  const far = pairs.filter(apart);
  return (far.length ? far : others.map((branch) => [branch, root])).sort((a, b) => apart(b) - apart(a))[0];
}

function pick(side, branch) {
  const other = side === "one" ? "two" : "one";
  if (page[other] === branch) page[other] = page[side];
  page[side] = branch;
  meet();
}

/* Two histories meet on the page: everything on it is drawn for them. */
async function meet() {
  const { family, one, two } = page;
  await Promise.all([file(one, "truth"), file(two, "truth")]);
  if (one !== page.one || two !== page.two) return;
  picked();
  const shared = one.line.filter((branch) => two.line.includes(branch)).at(-1);
  const since = (branch) => branch.line.slice(branch.line.indexOf(shared) + 1);
  page.parted = Math.min(...[one, two].map((branch) => since(branch)[0]?.step ?? family.until));
  page.shared = shared;
  page.frozen = [...new Set([one, two].flatMap((branch) => since(branch).map(({ step }) => step)))];
  page.differs = Array.from({ length: family.until + 1 }, (_, step) => ({
    feed: differ(one.minute(step)?.feed, two.minute(step)?.feed),
    truth: differ(one.minute(step)?.truth, two.minute(step)?.truth),
  }));

  // The line at the top is a sentence: the two names, and between them how they closed.
  const apart = one.price(family.until) - two.price(family.until);
  $("finding").textContent = apart ? `closed ${dollars(Math.abs(apart))} ${apart > 0 ? "above" : "below"}` : "closed at the same price as";
  const seen = page.differs.findIndex(({ feed }) => feed);
  if (page.reach === Infinity) page.step = seen > 0 ? seen : page.parted;
  lay();
}

/* The two that are on the page, in the names at the top and in the table of all of them. */
function picked() {
  for (const side of ["one", "two"]) {
    $(side).value = page[side].name;
    for (const input of document.querySelectorAll(`#table input[name="${side}"]`)) input.checked = input.value === page[side].name;
  }
}

const beside = matchMedia("(min-width: 1240px)"); // the chart and the board stand side by side
const differ = (one, two) => JSON.stringify(one) !== JSON.stringify(two);

function lay() {
  const { family, one, two } = page;
  if (!family || !page.differs) return;
  harbour($("key").checked);
  const stage = $("prices").parentElement;
  const rest = [...stage.children].filter((part) => part !== $("prices")).reduce((sum, part) => sum + part.offsetHeight, 0);
  const height = beside.matches ? Math.max(220, Math.min(460, stage.clientHeight - rest - 68)) : 260;
  const others = family.histories.filter((branch) => branch !== one && branch !== two).map((branch) => ({ branch, as: "other" }));
  prices.lay(family, $("prices").clientWidth, height, [...others, { branch: two, as: "ref" }, { branch: one, as: "own" }], { ends: true, freezes: page.frozen });
  if (tree.family !== family || tree.width !== $("tree").clientWidth) {
    tree.lay(family, $("tree").clientWidth, Math.min(700, 40 * family.branches.size));
    // Twice: the first round finds the scale.
    for (const branch of [...family.rows, ...family.rows]) tree.draw(branch, family.until + 1);
  }
  tree.select([{ branch: one, as: "one" }, { branch: two, as: "two" }]);
  marks();
  show();
}

/* Under the prices: the minutes in which something differs between the two, in what everybody saw and in the answer key. */
function marks() {
  const { family, differs } = page;
  const row = (name, kind, what) => [
    el("span", { class: kind, title: `The minutes in which ${what} differs between the two` }, name),
    el("div", { class: `minutes ${kind}`, style: `grid-template-columns: repeat(${family.until}, 1fr)` },
      differs.slice(1).map((minute, index) => el("button", {
        type: "button",
        class: index + 1 < page.parted ? "past" : minute[kind] ? "yes" : "",
        "aria-label": `${family.time(index + 1)}: ${what} ${minute[kind] ? "differs" : "is the same"}`,
        onclick: () => go(index + 1),
      }))),
  ];
  $("apart").style.cssText = `grid-template-columns: ${prices.left}px 1fr; padding-right: ${prices.width - prices.right}px`;
  $("apart").replaceChildren(...row("Feed ≠", "feed", "the feed"), ...row("Key ≠", "truth", "the answer key"));
}

/* Shows a minute: all that is on the page belongs to it. */
function show() {
  const { family, one, two, step } = page;
  const key = $("key").checked;
  prices.show(step, page.reach);
  $("clock").textContent = family.time(step);
  $("back").disabled = step <= 1;
  $("next").disabled = step >= family.until;
  if ($("play").dataset.shows !== String(page.playing)) {
    $("play").dataset.shows = page.playing;
    $("play").replaceChildren(sign(page.playing ? "pause" : "play"));
    $("play").setAttribute("aria-label", page.playing ? "Pause" : "Play");
  }
  $("apart").classList.toggle("public", !key);
  harbour(key);

  const [first, second] = [one, two].map((branch) => parts(family, branch, step).filter(({ secret }) => key || !secret));
  const names = [...new Set([...first, ...second].map(({ name }) => name))];
  const order = ["Feed", "Market", "Answer key", ...family.people];
  names.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const opened = new Set([...$("board").querySelectorAll("details[open]")].map((one) => one.closest("[data-name]").dataset.name));
  $("board").replaceChildren(
    el("span", { class: "corner" }),
    head(one, "one"),
    head(two, "two"),
    // What is the same in both stands once, across both columns.
    ...names.flatMap((name) => {
      const pair = [first, second].map((all) => all.find((part) => part.name === name));
      const cell = (part, as) => el("div", { class: as, "data-name": name }, part ? shown(part) : el("p", { class: "empty" }, "Nothing"));
      return [el("h4", {}, name), ...(differ(pair[0], pair[1]) ? [cell(pair[0], "one"), cell(pair[1], "two")] : [cell(pair[0], "both")])];
    }),
  );
  for (const one of $("board").querySelectorAll("details")) one.open = opened.has(one.closest("[data-name]").dataset.name);
  for (const one of $("board").querySelectorAll(".both .why")) one.tabIndex = 0; // a click unfolds it
}

/* A history's name, and what was changed on its way since the two were one. */
function head(branch, as) {
  const { family, shared } = page;
  const own = branch.line.slice(branch.line.indexOf(shared) + 1);
  return el("div", { class: `head ${as}` },
    el("h3", {}, el("i", { class: "side" }), branch.name),
    own.length > 0 && el("div", { class: "change" }, own.map((one) => el("p", {}, el("b", {}, family.time(one.step)), changeInWords(family, one.change).join(" ")))));
}

/* The ships that are due, if the feed says that there are any: as the market sees them, or as they are. A ship stands
   in its column in both histories: black when the feed has her at berth, an outline when she is there unseen, grey
   and higher when she is at sea, and nothing when she never came. */
const SHIP = "M2 13h40l-5 9H7zM8 6h7v6H8zM16 6h7v6h-7zM16 1h7v4h-7zM24 6h7v6h-7zM34 3h5v9h-5z";

const STATES = { berth: "at berth", sea: "at sea", hidden: "not on the feed", never: "never came", lost: "overdue", away: "sent away" };

function harbour(key) {
  const { family, one, two, step } = page;
  const ships = family.root.minute(0).feed.find(({ kind }) => kind === "schedule")?.ships;
  $("harbour").hidden = !ships;
  if (!ships) return;
  if (!$("harbour").firstChild) {
    const row = (as) => el("tr", { class: as },
      el("th", { class: "who" }, el("i", { class: "side" })),
      ships.map(() => el("td", {}, el("svg", { viewBox: "0 0 44 23" }, el("path", { d: SHIP })))),
      el("td", { class: "sum" }));
    $("harbour").append(el("table", { class: "quay" },
      el("thead", {}, el("tr", {}, el("th", { class: "who" }), ships.map(({ ship, due }) => el("th", {}, ship, el("small", {}, due))), el("th", { class: "sum" }))),
      el("tbody", {}, row("one"), row("two"))));
  }
  const strip = (branch, as) => {
    const past = Array.from({ length: step + 1 }, (_, at) => branch.minute(at));
    const feed = past.flatMap((minute) => minute.feed);
    const truth = past.flatMap((minute) => minute.truth);
    const at = ships.map(({ ship, due }) => {
      const is = truth.find((line) => line.kind === "due" && line.ship === ship);
      if (key && truth.some((line) => line.kind === "diverted" && line.ship === ship)) return "away";
      if (feed.some((line) => line.kind === "tracking" && line.ship === ship)) return "berth";
      if (family.step(due) > step) return "sea";
      if (!key) return "lost";
      return is?.docks ? "hidden" : "never";
    });
    const count = (state) => at.filter((is) => is === state).length;
    const row = $("harbour").querySelector(`tbody .${as}`);
    row.querySelectorAll("td:not(.sum)").forEach((cell, index) => {
      cell.className = at[index];
      cell.title = `${ships[index].ship} ${STATES[at[index]]}`;
    });
    // The words at the end of a row say what its ships look like: all that are at berth, and of the others only those
    // that are not at sea.
    const rest = ["hidden", "never", "lost", "away"].filter(count).map((state) => el("span", {}, `${count(state)} ${STATES[state]}`));
    row.lastChild.replaceChildren(el("b", {}, `${count("berth") + count("hidden")} at berth`), ...rest);
  };
  strip(one, "one");
  strip(two, "two");
}

/* The whole family: every history, whom its change reached, what was checked, and how long everything took. */
function results(report) {
  const { family } = page;
  $("all").replaceChildren(`All ${family.branches.size} histories`, el("span", { class: "meta" }, page.about));
  const reached = ({ reached = {} }) => {
    const people = Object.entries(reached).filter(([who]) => family.people.includes(who));
    const when = [...new Set(people.map(([, step]) => step))].sort((a, b) => a - b);
    const at = when.map((step) => people.filter((one) => one[1] === step).map(([who]) => who));
    return at.map((all, index) => `${all.length === family.people.length ? "everybody" : several(all)} at ${family.time(when[index])}`).join(", ") || "nobody";
  };
  // Every row can be picked for either side: the two columns in front are the two lines of the chart.
  const side = (as, branch) => el("td", { class: `pick ${as}` }, el("input", {
    type: "radio", name: as, value: branch.name, "aria-label": `${as === "one" ? "Show" : "Hold it against"} ${branch.name}`, onchange: () => pick(as, branch),
  }));
  const apart = (branch) => (branch.apart(family.until) ? signed(branch.apart(family.until)) : "=");
  $("table").replaceChildren(
    el("thead", {}, el("tr", {},
      el("th", { class: "pick one" }, el("i", { class: "side" })),
      el("th", { class: "pick two" }, el("i", { class: "side" })),
      ["History", "At", "Change", "Reached"].map((name) => el("th", {}, name)),
      ["Close", "To parent"].map((name) => el("th", { class: "figure" }, name)))),
    el("tbody", {}, family.rows.map((branch) => el("tr", {},
      side("one", branch),
      side("two", branch),
      el("td", { class: "name", title: branch.name, style: `padding-left: ${(branch.line.length - 1) * 18}px` }, branch.short),
      el("td", { class: "when" }, branch.change && family.time(branch.step)),
      el("td", {}, changeInWords(family, branch.change).join(" ")),
      el("td", { class: "reach" }, branch.change && !branch.unchanged ? reached(branch) : ""),
      el("td", { class: "figure" }, dollars(branch.price(family.until))),
      el("td", { class: "figure delta" }, branch.parent && apart(branch)),
    ))),
  );
  picked();
  if (!report) return;
  const times = Object.entries(report.seconds).map(([what, { median, all }]) => ({ what, median, all }));
  const [least, most] = [0.05, Math.max(...times.flatMap(({ all }) => all)) * 1.3];
  const place = (time) => (100 * Math.log(Math.max(time, least) / least)) / Math.log(most / least);
  const held = (said) => {
    const [good, all] = said.split(" of ");
    return el("dd", { class: good === all ? "ok" : "broken" }, `${good} / ${all}`);
  };
  $("report").replaceChildren(
    el("div", {}, el("h3", {}, "What was checked"),
      el("dl", { class: "proofs" }, Object.entries(report.proofs).map(([what, said]) => el("div", {}, el("dt", {}, sentence(what)), held(said))),
        el("div", {}, el("dt", {}, `Answers that a model was asked for. ${report.answers["asked for"] ? "The others were on record, because another history had asked the same." : "All were on record from an earlier run."}`), el("dd", {}, `${report.answers["asked for"].toLocaleString("en")} / ${report.answers.given.toLocaleString("en")}`)))),
    el("div", {}, el("h3", {}, "How long it took"),
      el("div", { class: "times" },
        times.map(({ what, median, all }) => [
          el("p", {}, sentence(what), el("b", {}, seconds(median))),
          el("div", { class: "took" }, all.map((time) => el("i", { style: `left: ${place(time)}%`, title: seconds(time) }))),
        ]),
        el("div", { class: "span" }, [0.1, 1, 10, 100, 1000].filter((time) => time < most).map((time) => el("span", { style: `left: ${place(time)}%` }, `${time} s`))))),
  );
}

const sentence = (words) => words[0].toUpperCase() + words.slice(1);

function go(step) {
  page.step = step;
  page.reach = step + 1;
  show();
}

let before = performance.now();
function frame(now) {
  const passed = Math.min(0.1, (now - before) / 1000) * Number($("speed").value);
  before = now;
  if (page.playing) {
    // A minute takes two seconds. In the first half of the last one the price moves, then there is time to read.
    page.time += passed / 2;
    const step = Math.min(page.family.until, Math.floor(page.time));
    page.reach = step + Math.min(1, (page.time - step) * 2);
    if (page.time >= page.family.until + 1) page.playing = false;
    if (step !== page.step || !page.playing) {
      page.step = step;
      show();
    } else {
      prices.show(step, page.reach);
    }
  }
  requestAnimationFrame(frame);
}

function play() {
  page.playing = !page.playing;
  if (page.playing) page.time = page.step >= page.family.until || page.reach === Infinity ? 1 : page.step + 1;
  show();
}

$("play").addEventListener("click", play);
$("back").addEventListener("click", () => go(page.step - 1));
$("next").addEventListener("click", () => go(page.step + 1));
$("key").addEventListener("change", show);
$("swap").addEventListener("click", () => pick("one", page.two));
for (const side of ["one", "two"]) $(side).addEventListener("change", ({ target }) => pick(side, page.family.branches.get(target.value)));
$("families").addEventListener("change", ({ target }) => (location.search = `family=${encodeURIComponent(target.value)}`));
addEventListener("keydown", (event) => {
  if (event.target.closest("select, button, input, summary, svg") || !page.family) return;
  if (event.key === " ") play();
  else if (event.key === "ArrowLeft" && page.step > 1) go(page.step - 1);
  else if (event.key === "ArrowRight" && page.step < page.family.until) go(page.step + 1);
  else return;
  event.preventDefault();
});
// The two columns fill the window under the line at the top, however tall that line is.
new ResizeObserver(([{ target }]) => {
  document.documentElement.style.setProperty("--top", `${target.offsetHeight}px`);
  lay();
}).observe(document.querySelector(".top"));
new ResizeObserver(([{ contentRect }]) => contentRect.width !== prices.width && lay()).observe($("prices"));
addEventListener("resize", lay);
$("play").append(sign("play"));
open();
requestAnimationFrame(frame);
