"use strict";
/* The window that replays a family's histories, two at a time. It needs what every family has: its manifest, and the feed
   and the answer key of each history. */

const $ = (id) => document.getElementById(id);
const page = {
  family: null,
  path: "",
  one: null, // the two histories on the page
  two: null,
  step: 1, // the minute on the page
  reach: Infinity, // up to where the lines are inked
  playing: false,
  side: "two", // where a click on the tree puts a history
};
const prices = new Prices($("prices"), (step) => go(step));
const tree = new Tree($("tree"), (branch) => pick(page.side, branch));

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
  $("families").parentElement.hidden = all.length < 2;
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
  $("about").textContent = `${family.name}, played by ${by}`;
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
  const [root, ...others] = family.rows;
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
  [$("one").value, $("two").value] = [one.name, two.name];
  const shared = one.line.filter((branch) => two.line.includes(branch)).at(-1);
  page.parted = Math.min(...[one, two].map((branch) => branch.line[branch.line.indexOf(shared) + 1]?.step ?? family.until));
  page.shared = shared;
  page.differs = Array.from({ length: family.until + 1 }, (_, step) => ({
    feed: differ(one.minute(step)?.feed, two.minute(step)?.feed),
    truth: differ(one.minute(step)?.truth, two.minute(step)?.truth),
  }));

  const apart = one.price(family.until) - two.price(family.until);
  $("finding").textContent = apart
    ? `${one.name} closed ${dollars(Math.abs(apart))} ${apart > 0 ? "above" : "below"} ${two.name}`
    : `${one.name} and ${two.name} closed at the same price`;
  const seen = page.differs.findIndex(({ feed }) => feed);
  if (page.reach === Infinity) page.step = seen > 0 ? seen : page.parted;
  lay();
}

const differ = (one, two) => JSON.stringify(one) !== JSON.stringify(two);

function lay() {
  const { family, one, two } = page;
  if (!family || !two) return;
  const width = $("prices").clientWidth;
  const others = family.histories.filter((branch) => branch !== one && branch !== two).map((branch) => ({ branch, as: "other" }));
  const height = innerWidth > 1000 ? Math.max(200, Math.min(360, innerHeight - 512)) : 240;
  prices.lay(family, width, height, [...others, { branch: two, as: "two" }, { branch: one, as: "one" }]);
  if (tree.family !== family || tree.width !== $("tree").clientWidth) {
    tree.lay(family, $("tree").clientWidth, Math.min(700, 40 * family.branches.size));
    // Twice: the first round finds the scale.
    for (const branch of [...family.rows, ...family.rows]) tree.draw(branch, family.until + 1);
  }
  const chosen = [{ branch: one, as: "one" }, { branch: two, as: "two" }];
  tree.select(page.side === "one" ? chosen : chosen.reverse());
  marks();
  show();
}

/* Under the prices: where the two were frozen, and the minutes in which something differs between them. */
function marks() {
  const { family, one, two, shared, differs } = page;
  const [left, right] = [prices.left, prices.width - prices.right];
  const frozen = [one, two].flatMap((branch) => branch.line.slice(branch.line.indexOf(shared) + 1).map(({ step }) => step));
  for (const step of new Set(frozen)) {
    prices.svg.append(el("path", { class: "moment", d: `M${prices.x(step)} ${prices.top - 8}V${prices.bottom}` }), el("path", { class: "freeze", d: `M${prices.x(step) - 5} ${prices.top - 16}h10l-5 8z` }));
  }
  const row = (name, kind) => [
    el("span", { class: kind }, name),
    el("div", { class: `minutes ${kind}`, style: `grid-template-columns: repeat(${family.until}, 1fr)` },
      differs.slice(1).map((minute, index) => el("button", {
        type: "button",
        class: index + 1 < page.parted ? "past" : minute[kind] ? "yes" : "",
        "aria-label": `${family.time(index + 1)}: ${name} ${minute[kind] ? "differs" : "is the same"}`,
        onclick: () => go(index + 1),
      }))),
  ];
  $("apart").style.cssText = `grid-template-columns: ${left - 6}px 1fr; padding-right: ${right}px`;
  $("apart").replaceChildren(...row("feed", "feed"), ...row("truth", "truth"), el("p", {}, "Filled in the minutes in which the two differ"));
}

/* Shows a minute: all that is on the page belongs to it. */
function show() {
  const { family, one, two, step } = page;
  const key = $("key").checked;
  prices.show(step, page.reach);
  $("clock").textContent = family.time(step);
  $("back").disabled = step <= 1;
  $("next").disabled = step >= family.until;
  $("play").textContent = page.playing ? "Pause" : "Play";
  $("apart").classList.toggle("public", !key);
  harbour(key);

  const [first, second] = [one, two].map((branch) => parts(family, branch, step).filter(({ secret }) => key || !secret));
  const names = [...new Set([...first, ...second].map(({ name }) => name))];
  const order = ["Feed", "Market", "Answer key", ...family.people];
  names.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const opened = new Set([...$("board").querySelectorAll("details[open]")].map((one) => one.closest("[data-name]").dataset.name));
  $("board").replaceChildren(
    el("span"),
    head(one, "one"),
    head(two, "two"),
    ...names.flatMap((name) => {
      const pair = [first, second].map((all) => all.find((part) => part.name === name));
      const cell = (part, as) => el("div", { class: as, "data-name": name }, part ? shown(part) : el("p", { class: "empty" }, "Nothing"));
      const same = !differ(pair[0], pair[1]);
      return [
        el("h4", {}, name, same && el("span", {}, "same in both")),
        ...(same ? [cell(pair[0], "both")] : [cell(pair[0], "one"), cell(pair[1], "two")]),
      ];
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
    el("h3", {}, branch.name),
    own.length
      ? own.map((one) => el("p", {}, el("b", {}, family.time(one.step)), " ", changeInWords(family, one.change).join(" ")))
      : el("p", {}, "The other one comes from this world."));
}

/* The ships that are due, if the feed says that there are any: as the market sees them, or as they are. */
const SHIP = "M2 13h40l-5 9H7zM8 6h7v6H8zM16 6h7v6h-7zM16 1h7v4h-7zM24 6h7v6h-7zM34 3h5v9h-5z";

function harbour(key) {
  const { family, one, two, step } = page;
  const ships = family.root.minute(0).feed.find(({ kind }) => kind === "schedule")?.ships;
  $("harbour").hidden = !ships;
  if (!ships) return;
  const strip = (branch, as) => {
    const past = Array.from({ length: step + 1 }, (_, at) => branch.minute(at));
    const feed = past.flatMap((minute) => minute.feed);
    const truth = past.flatMap((minute) => minute.truth);
    const at = ships.map(({ ship, due }) => {
      const is = truth.find((line) => line.kind === "due" && line.ship === ship);
      if (key && truth.some((line) => line.kind === "diverted" && line.ship === ship)) return ["away", "sent away"];
      if (feed.some((line) => line.kind === "tracking" && line.ship === ship)) return ["berth", "at berth"];
      if (family.step(due) > step) return ["sea", `due ${due}`];
      if (!key) return ["lost", "no record"];
      return is?.docks ? ["hidden", "unseen"] : ["never", "absent"];
    });
    const count = (state) => at.filter(([is]) => is === state).length;
    const words = key && count("hidden") ? `${count("berth") + count("hidden")} ships at berth, ${count("berth")} of them on the feed` : `${count("berth")} ships at berth`;
    let row = $("harbour").querySelector(`.${as}`);
    if (!row) {
      row = $("harbour").appendChild(el("div", { class: `quay ${as}` }, el("p", {}, el("i"), el("span")), el("ul", {}, ships.map(({ ship }) => el("li", {}, el("svg", { viewBox: "0 0 44 23" }, el("path", { d: SHIP })), el("b", {}, ship), el("small"))))));
    }
    row.querySelector("span").textContent = `${branch.name}: ${words}${key ? "" : ", says the feed"}`;
    row.querySelectorAll("li").forEach((item, index) => {
      item.className = at[index][0];
      item.lastChild.textContent = at[index][1];
    });
  };
  strip(one, "one");
  strip(two, "two");
}

/* The whole family: every history, whom its change reached, what was checked, and how long everything took. */
function results(report) {
  const { family } = page;
  $("all").textContent = `All ${family.branches.size} histories`;
  const reached = ({ reached = {} }) => {
    const people = Object.entries(reached).filter(([who]) => family.people.includes(who));
    const when = [...new Set(people.map(([, step]) => step))].sort((a, b) => a - b);
    const at = when.map((step) => people.filter((one) => one[1] === step).map(([who]) => who));
    return at.map((all, index) => `${all.length === family.people.length ? "everybody" : several(all)} at ${family.time(when[index])}`).join(", ") || "nobody";
  };
  $("table").replaceChildren(
    el("thead", {}, el("tr", {}, ["History", "What was changed", "Whom it reached, and when", "Close"].map((name) => el("th", {}, name)))),
    el("tbody", {}, family.rows.map((branch) => el("tr", {},
      el("td", { class: "name" }, branch.name),
      el("td", {}, branch.change ? `${family.time(branch.step)} ${changeInWords(family, branch.change).join(" ")}` : "Nothing"),
      el("td", {}, branch.change ? reached(branch) : ""),
      el("td", { class: "figure" }, dollars(branch.price(family.until))),
    ))),
  );
  if (!report) return;
  const times = Object.entries(report.seconds).map(([what, { median, all }]) => ({ what, median, all }));
  const [least, most] = [0.05, Math.max(...times.flatMap(({ all }) => all)) * 1.3];
  const place = (time) => (100 * Math.log(Math.max(time, least) / least)) / Math.log(most / least);
  $("report").replaceChildren(
    el("div", {}, el("h2", {}, "What was checked"),
      el("dl", { class: "proofs" }, Object.entries(report.proofs).map(([what, held]) => el("div", {}, el("dt", {}, sentence(what)), el("dd", {}, held))),
        el("div", {}, el("dt", {}, `Answers that a model was asked for. ${report.answers["asked for"] ? "The others were on record, because another history had asked the same." : "All were on record from an earlier run."}`), el("dd", {}, `${report.answers["asked for"]} of ${report.answers.given}`)))),
    el("div", {}, el("h2", {}, "How long it took"),
      el("div", { class: "times" },
        times.map(({ what, median, all }) => [
          el("p", {}, sentence(what), el("b", {}, seconds(median))),
          el("div", { class: "took" }, all.map((time) => el("i", { style: `left: ${place(time)}%`, title: seconds(time) }))),
        ]),
        el("div", { class: "axis" }, [0.1, 1, 10, 100, 1000].filter((time) => time < most).map((time) => el("span", { style: `left: ${place(time)}%` }, `${time} s`))))),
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
for (const button of document.querySelectorAll(".side")) {
  button.addEventListener("click", () => {
    page.side = button.classList.contains("one") ? "one" : "two";
    for (const other of document.querySelectorAll(".side")) other.setAttribute("aria-pressed", other === button);
    lay();
  });
}
addEventListener("keydown", (event) => {
  if (event.target.closest("select, button, input, summary, svg") || !page.family) return;
  if (event.key === " ") play();
  else if (event.key === "ArrowLeft" && page.step > 1) go(page.step - 1);
  else if (event.key === "ArrowRight" && page.step < page.family.until) go(page.step + 1);
  else return;
  event.preventDefault();
});
new ResizeObserver(([{ contentRect }]) => contentRect.width !== prices.width && lay()).observe($("prices"));
open();
requestAnimationFrame(frame);
