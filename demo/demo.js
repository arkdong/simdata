"use strict";
/* The demo: the recorded large family, at work. It grows once more on the page, all 370 worlds of it, second by second as
   it did on Virtax. Meanwhile and afterwards the 192 histories can be steered by what was changed at each freeze, and
   every one of them can be opened. run.json (made by data.py) has the run, view/large/ has what stands in the histories. */

const $ = (id) => document.getElementById(id);
const FAMILY = "view/large/";

/* What can be changed at each freeze, in the order of the freezes. The first of each is the original. */
const FREEZES = [
  { step: 2, who: "Seven ships", ways: { "": "arrive", "slow-port": "never arrive", "lost-records": "arrive unseen" } },
  { step: 5, who: "The port", ways: { "": "decides itself", divert: "sends five away" } },
  { step: 9, who: "Its own count", ways: { "": "stays private", "register-0940": "is out at 09:40", "register-0942": "is out at 09:42", "register-0944": "is out at 09:44" } },
  { step: 10, who: "The reporter", ways: { "": "answers once", "another-story": "is asked again" } },
  { step: 11, who: "The traders", ways: { "": "answer once", "other-replies": "are asked again" } },
  { step: 13, who: "The market maker", ways: { "": "keeps quoting", "no-maker": "stops quoting" } },
];
const WHO = { dispatcher: "Port", wire: "Reporter", "trader-1": "Trader 1", "trader-2": "Trader 2", "trader-3": "Trader 3", Feed: "News", Market: "Market", "Answer key": "Answer key" };
const LAST = 16; // the last minute, 09:46

const page = {
  run: null,
  family: null, // from the manifest: what was changed, in full
  time: 0, // the second of the run that the page shows
  playing: false,
  picks: FREEZES.map(() => null), // none: every way is shown
  open: null, // the history at the right
  step: LAST, // and its minute
  over: null, // the history under the pointer
  dirty: true,
};
const clock = (step) => `09:${30 + step}`;
const pathOf = (picks) => picks.filter(Boolean).join(".") || "as-it-was";
const still = matchMedia("(prefers-reduced-motion: reduce)");

async function load() {
  const read = async (path) => {
    const answer = await fetch(path);
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return answer.json();
  };
  const [run, manifest] = await Promise.all([read("run.json"), read(`${FAMILY}manifest.json`)]);
  page.family = Family.of(manifest);
  page.family.opens = 570;
  page.family.until = LAST;
  const named = new Map(run.worlds.map((world) => [world.name, world]));
  const lanes = [];
  for (const world of run.worlds) {
    // A machine that has become free takes the next world.
    let lane = lanes.findIndex((to) => to <= world.from);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = world.to;
    world.lane = lane;
    if (world.name.startsWith("again-")) {
      world.again = named.get(world.name.slice(6));
      continue;
    }
    const branch = page.family.branches.get(world.name);
    if (!branch) {
      world.unchanged = named.get(world.name.includes(".") ? world.name.slice(0, world.name.lastIndexOf(".")) : "as-it-was");
      continue;
    }
    world.parent = branch.parent && named.get(branch.parent.name);
    world.first = branch.step;
    world.picks = FREEZES.map(({ step }) => branch.line.find((one) => one.step === step)?.short ?? "");
  }
  run.named = named;
  run.lanes = lanes.length;
  run.histories = run.worlds.filter((world) => world.picks);
  run.copies = run.worlds.filter((world) => !world.picks && !world.again);
  run.reruns = run.worlds.filter((world) => world.again);
  run.points = run.worlds.flatMap((world) => (world.froze ?? []).map(([step, at]) => ({ world, step, at }))).sort((a, b) => a.at - b.at);
  run.grown = Math.max(...run.histories.map(({ to }) => to));
  run.told = run.answers.map(([at]) => at);
  run.root = named.get("as-it-was");
  for (const world of run.histories) {
    world.line = Array.from({ length: LAST + 1 }, (_, step) => price(world, step));
    world.close = world.line[LAST];
  }
  const all = run.histories.flatMap(({ line }) => line);
  [run.low, run.high] = [Math.floor(Math.min(...all) / 20) * 20, Math.ceil(Math.max(...all) / 20) * 20];
  page.run = run;

  const asked = location.hash.slice(1);
  if (run.named.get(asked)?.picks) {
    page.time = run.end;
    enter(run.named.get(asked));
  } else {
    page.time = still.matches ? run.end : run.root.from;
    page.playing = !still.matches;
  }
  changed();
}

const price = (world, step) => (step < world.first ? price(world.parent, step) : world.price[step]);

/* How many of some sorted times have passed. */
function passed(times, now) {
  let [low, high] = [0, times.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (times[middle] <= now) low = middle + 1;
    else high = middle;
  }
  return low;
}

/* How far a world has come, in minutes of its market. */
function reach(world, now) {
  if (now >= world.to) return LAST + 1;
  if (now < world.from) return 0;
  let step = Math.max(1, world.first);
  while (world.at[step + 1] <= now) step++;
  const from = world.at[step] ?? world.from;
  return step + Math.min(1, Math.max(0, (now - from) / ((world.at[step + 1] ?? world.to) - from || 1)));
}

/* The history that a world shows: its own, or that of the world it is held against. */
const shows = (world) => (world.again ? shows(world.again) : world.unchanged ?? world);
const done = (world) => page.time >= world.to;
const fits = (world, picks = page.picks) => picks.every((pick, at) => pick === null || world.picks[at] === pick);
const signedCents = (dollars) => `${dollars > 0.005 ? "+" : dollars < -0.005 ? "−" : ""}${Math.abs(dollars).toFixed(2)}`;

/* What one way at a freeze does to the last price: every history that has it, held against its twin that differs in this
   alone. Only those count that fit what is picked at the other freezes, and that both have grown. */
function effect(at, way) {
  const { run, picks } = page;
  const others = picks.map((pick, index) => (index === at ? way : pick));
  const pairs = run.histories.filter((world) => done(world) && fits(world, others)).flatMap((world) => {
    const twin = run.named.get(pathOf(world.picks.with(at, "")));
    return done(twin) ? [world.close - twin.close] : [];
  });
  return pairs.length ? { pairs: pairs.length, mean: pairs.reduce((sum, one) => sum + one, 0) / pairs.length } : null;
}

/* The controls: six freezes, and beside each way what it does under all that is picked elsewhere. */
function steer() {
  const closed = page.run.histories.filter(done).length;
  const key = JSON.stringify([page.picks, closed]);
  if ($("steer").dataset.shows === key) return;
  $("steer").dataset.shows = key;
  if (!$("steer").firstChild) {
    $("steer").append(
      ...FREEZES.map(({ step, who, ways }, at) => el("fieldset", {}, el("legend", {}, el("b", {}, clock(step)), who),
        Object.entries(ways).map(([way, words]) => el("button", { type: "button", "data-at": at, "data-way": way, onclick: () => pick(at, way) },
          el("span", {}, words), way && el("i", { class: "bar" }, el("u")), way && el("em"))))),
      el("button", { type: "button", id: "all", onclick: () => { page.picks = FREEZES.map(() => null); shut(); } }, "Show all 192"),
    );
  }
  for (const button of $("steer").querySelectorAll("[data-way]")) {
    const [at, way] = [Number(button.dataset.at), button.dataset.way];
    button.setAttribute("aria-pressed", String(page.picks[at] === way));
    if (!way) continue;
    const found = effect(at, way);
    const cents = found?.mean ?? 0;
    button.title = found ? `${signedCents(cents / 100)} on average, in ${found.pairs} pairs of histories that differ in this alone` : "";
    button.querySelector("em").textContent = found ? signedCents(cents / 100) : "";
    const bar = button.querySelector("u");
    bar.className = cents > 0 ? "up" : "down";
    bar.style.width = `${Math.min(50, (Math.abs(cents) / 60) * 50)}%`;
  }
  $("all").disabled = page.picks.every((pick) => pick === null);
}

function pick(at, way) {
  page.picks = page.picks.with(at, page.picks[at] === way ? null : way);
  // Six picks are one history.
  if (page.picks.includes(null)) shut();
  else enter(page.run.named.get(pathOf(page.picks)));
}

/* Opens a history at the right. What is picked at the freezes becomes what was picked for it. */
function enter(world, step = page.step) {
  const shown_ = shows(world);
  Object.assign(page, { open: shown_, step, picks: [...shown_.picks] });
  history.replaceState(null, "", `#${shown_.name}`);
  const branch = page.family.branches.get(shown_.name);
  branch.read ??= Promise.all(["feed", "truth"].map(async (kind) => {
    const answer = await fetch(`${FAMILY}${shown_.name}/${kind}.jsonl`);
    if (!answer.ok) throw new Error(String(answer.status));
    page.family.file(branch, kind, lines(await answer.text()));
  })).then(() => (branch.here = true));
  branch.read.then(changed, () => {
    branch.read = undefined;
    $("detail").replaceChildren(el("p", { class: "empty" }, "This history could not be loaded."));
  });
  changed();
}

function shut() {
  page.open = null;
  history.replaceState(null, "", location.pathname);
  changed();
}

function changed() {
  page.dirty = true;
}

/* Everything on the page follows from the moment, what is picked, and what is open. */
function show() {
  const { run, time } = page;
  figures();
  steer();
  say();
  fan();
  lanes();
  if (page.open) world();
  else stream();
  $("compare").href = `view/replay.html?${new URLSearchParams({ family: "large", ...(page.open && page.open !== run.root ? { one: page.open.name, two: "as-it-was" } : {}) })}`;
  $("clock").replaceChildren(`${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, "0")}`, el("span", {}, ` / ${Math.floor(run.end / 60)}:${String(Math.floor(run.end % 60)).padStart(2, "0")}`));
  $("end").hidden = time >= run.end;
  const does = page.playing ? "Pause" : time >= run.end ? "Play again" : "Play";
  if ($("play").dataset.shows !== does) {
    $("play").dataset.shows = does;
    $("play").replaceChildren(sign(page.playing ? "pause" : "play"), does);
  }
}

function figures() {
  const { run, time } = page;
  const count = (worlds, of) => worlds.filter(of).length;
  const said = {
    Histories: `${count(run.histories, done)} / ${run.histories.length}`,
    "Machines running": count(run.worlds, (world) => world.from <= time && time < world.to),
    Freezes: passed(run.points.map(({ at }) => at), time),
    Forks: count(run.worlds, (world) => !world.again && world !== run.root && (world.ready ?? world.from) <= time),
    "Answers given": passed(run.given, time).toLocaleString("en"),
    "Asked of the model": passed(run.asked, time).toLocaleString("en"),
    "Unchanged forks identical": `${count(run.copies, (copy) => done(copy) && done(copy.unchanged))} / ${run.copies.length}`,
    "Reruns identical": `${count(run.reruns, done)} / ${run.reruns.length}`,
  };
  if (!$("figures").firstChild) $("figures").append(...Object.keys(said).map((name) => el("div", {}, el("dt", {}, name), el("dd"))));
  [...$("figures").querySelectorAll("dd")].forEach((cell, at) => {
    const now = String(Object.values(said)[at]);
    if (cell.textContent !== now) cell.textContent = now;
  });
}

function say() {
  const { run, open } = page;
  const here = run.histories.filter((world) => fits(world) && done(world));
  const all = page.picks.every((pick) => pick === null);
  let words;
  if (open) {
    const apart = open.close - run.root.close;
    words = !done(open) ? "This history has not grown yet."
      : open === run.root ? `The original closed at ${dollars(open.close)}.`
      : `This history closed at ${dollars(open.close)}, ${apart ? `${dollars(Math.abs(apart))} ${apart > 0 ? "above" : "below"}` : "the same as"} the original.`;
  } else if (all && here.length < run.histories.length) words = "One market morning of five AI agents, frozen six times and forked into 192.";
  else if (!here.length) words = "None of these histories has grown yet.";
  else {
    const mean = here.reduce((sum, { close }) => sum + close, 0) / here.length - run.root.close;
    words = `${here.length === run.histories.length ? "All 192" : `These ${here.length}`} histories closed ${dollars(Math.abs(mean))} ${mean < 0 ? "below" : "above"} the original on average.`;
  }
  if ($("say").textContent !== words) $("say").textContent = words;
}

/* A canvas as wide as its place and as sharp as the screen. */
function sheet(canvas, width, height) {
  const sharp = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(width * sharp) || canvas.height !== Math.round(height * sharp)) {
    [canvas.width, canvas.height] = [Math.round(width * sharp), Math.round(height * sharp)];
    canvas.style.cssText = `width: ${width}px; height: ${height}px`;
  }
  const draw = canvas.getContext("2d");
  draw.setTransform(sharp, 0, 0, sharp, 0, 0);
  draw.clearRect(0, 0, width, height);
  draw.font = "12px Geist, system-ui, sans-serif";
  draw.lineJoin = draw.lineCap = "round";
  return draw;
}

let inks = {};
function colours() {
  // Canvas knows no light-dark(): the browser is asked what each colour is now.
  const probe = document.body.appendChild(el("i"));
  for (const name of ["surface", "ink", "soft", "rule", "held", "hair", "mark", "above", "below"]) {
    probe.style.color = `var(--${name})`;
    inks[name] = getComputedStyle(probe).color;
  }
  probe.remove();
  changed();
}

/* The fan: every history's price, as far as it has grown. Blue ends above the original, orange below. At the right
   stands how many closed where. */
const place = {};
function fan() {
  const { run, time } = page;
  const box = $("fan");
  const [width, height] = [box.clientWidth, box.clientHeight];
  const draw = sheet(box.querySelector("canvas"), width, height);
  Object.assign(place, { left: 46, right: width - Math.min(150, width * 0.2), top: 22, bottom: height - 22 });
  const cell = (place.right - place.left) / LAST;
  place.x = (at) => place.left + (at - 1) * cell;
  place.y = (cents) => place.bottom - ((cents - run.low) / (run.high - run.low)) * (place.bottom - place.top);
  place.cell = cell;
  const { x, y, left, right, top, bottom } = place;

  // The scale, and the six freezes.
  draw.textBaseline = "middle";
  const every = [20, 50, 100].find((cents) => ((bottom - top) * cents) / (run.high - run.low) > 34) ?? 200;
  for (let cents = Math.ceil(run.low / every) * every; cents <= run.high; cents += every) {
    line(draw, inks.hair, 1, [[left, y(cents)], [right, y(cents)]]);
    draw.fillStyle = inks.soft;
    draw.textAlign = "right";
    draw.fillText(dollars(cents), left - 8, y(cents));
  }
  draw.textAlign = "center";
  FREEZES.forEach(({ step }, at) => {
    draw.globalAlpha = page.picks[at] ? 0.9 : 0.35;
    line(draw, inks.mark, 1, [[x(step), top - 4], [x(step), bottom]]);
    draw.globalAlpha = 1;
    draw.fillStyle = inks.mark;
    draw.beginPath();
    draw.moveTo(x(step) - 4.5, top - 11);
    draw.lineTo(x(step) + 4.5, top - 11);
    draw.lineTo(x(step), top - 4);
    draw.fill();
  });
  for (let step = 1; step <= LAST; step++) {
    const frozen = FREEZES.some((freeze) => freeze.step === step);
    if (cell < 36 && step % 5 !== 1) continue;
    draw.fillStyle = frozen ? inks.ink : inks.soft;
    draw.fillText(clock(step), x(step), height - 8);
  }

  // Those that are not picked stay in the back, and the open one comes last.
  const { open, over } = page;
  const grown = run.histories.filter((world) => world.from <= time);
  const fit = grown.filter((world) => fits(world));
  const some = fit.length < run.histories.length && page.picks.some((pick) => pick !== null);
  const trace = (world, colour, wide, alpha, whole) => {
    const to = reach(world, time);
    const points = [];
    for (let step = whole ? 0 : Math.max(0, world.first - 1); step + 1 <= to && step <= LAST; step++) points.push([x(step + 1), y(world.line[step])]);
    const full = Math.floor(to);
    if (to < LAST + 1 && points.length && full <= LAST) {
      const [a, b] = [world.line[full - 1], world.line[full]];
      points.push([x(to), y(a + (b - a) * (to - full))]);
    }
    draw.globalAlpha = alpha;
    line(draw, colour, wide, points);
    draw.globalAlpha = 1;
    return points.at(-1);
  };
  if (some) for (const world of grown) if (!fits(world)) trace(world, inks.rule, 1, 0.35);
  const crowd = fit.length > 60 ? 0.5 : 0.8;
  for (const world of fit) if (world !== run.root) trace(world, world.close >= run.root.close ? inks.above : inks.below, 1.25, crowd, some);
  trace(run.root, open && open !== run.root ? inks.held : inks.ink, 2.25, 1, true);
  for (const world of [open, over]) {
    if (!world || world.from > time) continue;
    const end = trace(world, inks.ink, 2.5, 1, true);
    if (end) dot(draw, end, inks.ink, 4.5);
  }
  for (const world of grown) {
    if (time >= world.to) continue;
    const points = trace(world, inks.ink, 1.75, 0.9);
    if (points) dot(draw, points, inks.ink, 4);
  }
  // A freeze flashes where it happens.
  const long = page.playing ? Number($("speed").value) * 0.5 : 0;
  for (const { world, step, at } of run.points) {
    if (!world.picks || at > time || at < time - long) continue;
    draw.globalAlpha = 1 - (time - at) / long;
    ring(draw, [x(step), y(world.line[step - 1])], inks.mark, 5 + (9 * (time - at)) / long);
    draw.globalAlpha = 1;
  }
  if (open && done(open)) {
    draw.fillStyle = inks.ink;
    draw.globalAlpha = 0.07;
    draw.fillRect(x(page.step), top - 4, cell, bottom - top + 4);
    draw.globalAlpha = 1;
  }

  // Where they closed: one square for each history, stacked beside its price.
  const [tall, stacks] = [6, new Map()];
  const closed = run.histories.filter(done).sort((a, b) => fits(b) - fits(a));
  for (const world of closed) {
    const bin = Math.round(y(world.close) / tall);
    stacks.set(bin, [...(stacks.get(bin) ?? []), world]);
  }
  const most = Math.max(1, ...[...stacks.values()].map(({ length }) => length));
  const wide = Math.min(6, (width - right - 18) / most);
  for (const [bin, worlds] of stacks) {
    worlds.forEach((world, at) => {
      draw.fillStyle = world === open || world === over ? inks.ink : !fits(world) ? inks.hair : world.close >= run.root.close ? inks.above : inks.below;
      draw.fillRect(right + 14 + at * wide, bin * tall - tall / 2, Math.max(1, wide - 1), tall - 1);
    });
  }
}

function line(draw, colour, wide, points) {
  if (points.length < 2) return;
  draw.strokeStyle = colour;
  draw.lineWidth = wide;
  draw.beginPath();
  points.forEach(([x, y], at) => (at ? draw.lineTo(x, y) : draw.moveTo(x, y)));
  draw.stroke();
}

function dot(draw, [x, y], colour, size) {
  draw.beginPath();
  draw.arc(x, y, size, 0, 7);
  draw.fillStyle = colour;
  draw.fill();
  draw.lineWidth = 2;
  draw.strokeStyle = inks.surface;
  draw.stroke();
}

function ring(draw, [x, y], colour, size) {
  draw.beginPath();
  draw.arc(x, y, size, 0, 7);
  draw.lineWidth = 2;
  draw.strokeStyle = colour;
  draw.stroke();
}

/* The machines: which world ran where. Magenta is a freeze, grey a world that was run again from its beginning. */
const TALL = 11;
function lanes() {
  const { run, time, open } = page;
  const width = $("run").clientWidth;
  const draw = sheet($("lanes"), width, run.lanes * (TALL + 3) + 2);
  const x = (at) => (at / run.end) * width;
  for (const world of run.worlds) {
    if (world.from > time) continue;
    const [from, to, y] = [x(world.from), x(Math.min(time, world.to)), world.lane * (TALL + 3)];
    const own = shows(world);
    const mine = open ? own === open : fits(own);
    draw.fillStyle = world.again ? inks.held : inks.ink;
    draw.globalAlpha = mine ? 1 : 0.22;
    draw.fillRect(from, y, Math.max(0.6, to - from - 0.6), TALL);
    draw.globalAlpha = 1;
    draw.fillStyle = inks.mark;
    for (const [, at] of world.froze ?? []) if (at <= time) draw.fillRect(x(at), y, 1.25, TALL);
  }
  draw.fillStyle = inks.mark;
  if (time < run.end) draw.fillRect(x(time) - 0.75, 0, 1.5, run.lanes * (TALL + 3));
}

/* While nothing is open: what the model answers, as it comes. */
function stream() {
  const { run, time } = page;
  const until = passed(run.told, time);
  const picked = [];
  for (let at = until - 1; at >= 0 && picked.length < 14; at--) {
    const own = run.named.get(run.answers[at][1]);
    if (fits(shows(own))) picked.push(run.answers[at]);
  }
  const key = `stream ${until} ${page.picks}`;
  if ($("detail").dataset.shows === key) return;
  $("detail").dataset.shows = key;
  $("detail").replaceChildren(el("h3", { class: "time" }, "The agents"), ...picked.map(([, name, step, who, words]) =>
    el("button", { type: "button", class: "said", onclick: () => enter(run.named.get(name), step) },
      el("b", {}, WHO[who] ?? who, el("span", {}, `${clock(step)} ›`)), words.startsWith("»") ? el("code", {}, words.slice(1)) : el("p", {}, words), el("small", {}, name))));
}

const SHIP = "M2 13h40l-5 9H7zM8 6h7v6H8zM16 6h7v6h-7zM16 1h7v4h-7zM24 6h7v6h-7zM34 3h5v9h-5z";

/* An open history: one of its minutes, with the ships on the feed and in truth, and what everybody did. */
function world() {
  const { family, open, step } = page;
  const branch = family.branches.get(open.name);
  const key = `${open.name} ${step} ${!!branch.here} ${done(open)}`;
  if ($("detail").dataset.shows === key) return;
  $("detail").dataset.shows = key;
  const opened = new Set([...$("detail").querySelectorAll("details[open]")].map((one) => one.closest("section").dataset.name));
  const head = [
    el("div", { class: "quote" }, el("h2", {}, open === page.run.root ? "The original" : open.picks.filter(Boolean).join(" · ")),
      el("button", { type: "button", class: "icon", "aria-label": "Close this history", onclick: () => { page.picks = FREEZES.map(() => null); shut(); } }, "×")),
    el("div", { class: "stepper" },
      el("button", { type: "button", class: "icon", disabled: step <= 1, "aria-label": "The minute before", onclick: () => go(step - 1) }, "‹"),
      el("h3", {}, clock(step)),
      el("button", { type: "button", class: "icon", disabled: step >= LAST, "aria-label": "The next minute", onclick: () => go(step + 1) }, "›"),
      el("b", { class: "latest" }, dollars(open.line[step]))),
  ];
  if (!branch.here || !done(open)) return $("detail").replaceChildren(...head, el("p", { class: "empty" }, done(open) ? "Loading" : "It has not grown yet."));
  const focus = document.activeElement?.closest("#detail") && document.activeElement.getAttribute("aria-label");
  $("detail").replaceChildren(...head, ships(branch, step), ...parts(family, branch, step).filter(({ lines }) => lines?.length !== 0).map((part) =>
    el("section", { "data-name": part.name }, el("h4", {}, WHO[part.name] ?? part.name), shown(part))));
  for (const one of $("detail").querySelectorAll(".why")) one.tabIndex = 0; // a click unfolds it
  for (const one of $("detail").querySelectorAll("details")) one.open = opened.has(one.closest("section").dataset.name);
  if (focus) $("detail").querySelector(`[aria-label="${focus}"]`)?.focus();
}

function ships(branch, step) {
  const past = Array.from({ length: step + 1 }, (_, at) => branch.minute(at)).filter(Boolean);
  const [feed, truth] = ["feed", "truth"].map((kind) => past.flatMap((minute) => minute[kind]));
  const all = feed.find(({ kind }) => kind === "schedule").ships;
  const due = (one) => page.family.step(one.due) <= step;
  const has = (lines, kind, ship) => lines.find((one) => one.kind === kind && one.ship === ship);
  const rows = {
    "On the feed": (one) => (has(feed, "tracking", one.ship) ? "berth" : due(one) ? "lost" : "sea"),
    "In truth": (one) => (has(truth, "diverted", one.ship) ? "away" : !due(one) ? "sea" : has(truth, "due", one.ship)?.docks ? "berth" : "never"),
  };
  return el("table", { class: "quay" }, el("tbody", {}, Object.entries(rows).map(([name, state]) =>
    el("tr", {}, el("th", { class: "who" }, name), all.map((one) => el("td", { class: state(one), title: one.ship }, el("svg", { viewBox: "0 0 44 23" }, el("path", { d: SHIP }))))))));
}

function go(step) {
  page.step = Math.min(LAST, Math.max(1, step));
  changed();
}

/* The history nearest to the pointer, among those that are picked and have come this far. */
function near(event) {
  const box = $("fan").getBoundingClientRect();
  const [px, py] = [event.clientX - box.left, event.clientY - box.top];
  const { run, time } = page;
  const fit = run.histories.filter((world) => world.from <= time && fits(world));
  const others = run.histories.filter((world) => world.from <= time && !fits(world));
  const at = Math.min(LAST + 1, Math.max(1, (px - place.left) / place.cell + 1));
  const from = Math.min(LAST, Math.floor(at));
  const find = (worlds) => {
    let best = { apart: 14 };
    for (const world of worlds) {
      if (px > place.right + 6 && !done(world)) continue;
      const cents = px > place.right + 6 ? world.close : world.line[from - 1] + (world.line[from] - world.line[from - 1]) * (at - from);
      if (reach(world, time) < at) continue;
      const apart = Math.abs(place.y(cents) - py);
      if (apart < best.apart) best = { apart, world };
    }
    return best.world;
  };
  return { world: find(fit) ?? find(others), step: from, px, py };
}

const hint = $("fan").querySelector(".hint");
$("fan").addEventListener("pointermove", (event) => {
  if (!page.run) return;
  const { world, step, px, py } = near(event);
  if (page.over !== world) {
    page.over = world;
    changed();
  }
  hint.hidden = !world;
  if (!world) return;
  const words = world.picks.map((way, at) => way && `${FREEZES[at].who} ${FREEZES[at].ways[way]}`).filter(Boolean);
  hint.replaceChildren(el("b", {}, `${clock(step)}  ${dollars(world.line[step])}`), ...(words.length ? words : ["The original"]).map((one) => el("div", {}, one)), page.open === world ? "" : el("div", { class: "press" }, "Click to open"));
  hint.style.left = `${Math.max(0, px + 16 + hint.offsetWidth < $("fan").clientWidth ? px + 16 : px - 16 - hint.offsetWidth)}px`;
  hint.style.top = `${Math.max(0, Math.min(py + 12, $("fan").clientHeight - hint.offsetHeight))}px`;
});
$("fan").addEventListener("pointerleave", () => {
  page.over = null;
  hint.hidden = true;
  changed();
});
$("fan").addEventListener("click", (event) => {
  if (!page.run) return;
  const { world, step } = near(event);
  if (world) enter(world, step);
  else if (page.open) go(step);
});

/* On the machines a drag moves the moment, and a click opens the world that ran there. */
let held = null;
const moment = (event) => {
  const box = $("lanes").getBoundingClientRect();
  return Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * page.run.end;
};
$("lanes").addEventListener("pointerdown", (event) => {
  held = { x: event.clientX, moved: false };
  $("lanes").setPointerCapture(event.pointerId);
});
$("lanes").addEventListener("pointermove", (event) => {
  if (!held || !page.run || (!held.moved && Math.abs(event.clientX - held.x) < 4)) return;
  held.moved = true;
  page.playing = false;
  page.time = moment(event);
  changed();
});
$("lanes").addEventListener("pointerup", (event) => {
  if (held && !held.moved && page.run) {
    const [at, lane] = [moment(event), Math.floor((event.clientY - $("lanes").getBoundingClientRect().top) / (TALL + 3))];
    const world = page.run.worlds.find((one) => one.lane === lane && one.from <= at && at < one.to);
    if (world && world.from <= page.time) enter(world);
    else page.time = at;
    changed();
  }
  held = null;
});

$("play").addEventListener("click", () => {
  if (!page.run) return;
  if (page.time >= page.run.end) page.time = page.run.root.from;
  page.playing = !page.playing;
  changed();
});
$("end").addEventListener("click", () => {
  if (!page.run) return;
  Object.assign(page, { playing: false, time: page.run.end });
  changed();
});
addEventListener("keydown", (event) => {
  if (!page.run || event.target.closest("select, button, input, summary, a")) return;
  if (event.key === " ") $("play").click();
  else if (event.key === "Escape") $("all").click();
  else if (page.open && event.key === "ArrowLeft") go(page.step - 1);
  else if (page.open && event.key === "ArrowRight") go(page.step + 1);
  else return;
  event.preventDefault();
});

let before = performance.now();
function frame(now) {
  const gone = Math.min(0.1, (now - before) / 1000);
  before = now;
  if (page.run && page.playing) {
    page.time = Math.min(page.run.end, page.time + gone * Number($("speed").value));
    if (page.time >= page.run.end) page.playing = false;
    page.dirty = true;
  }
  if (page.run && page.dirty) {
    page.dirty = false;
    show();
  }
  requestAnimationFrame(frame);
}

colours();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", colours);
document.fonts?.ready.then(changed);
new ResizeObserver(changed).observe($("fan"));
load().catch((error) => ($("say").textContent = `The run could not be loaded (${error.message}).`));
requestAnimationFrame(frame);
