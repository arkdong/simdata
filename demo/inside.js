"use strict";
/* What happens inside a fork, for each of the 178 freezes of the recorded large family. inside.json (made by inside.py) says
   who asked, when the answer was there and where it came from, and when Virtax had the point and the forks. The page
   plays that slowly. How the calls go is from services/src/bin/ and simdata/grow.py; the times in the list are recorded. */

const $ = (id) => document.getElementById(id);
const PROGRAMS = ["world", "dispatcher", "wire", "trader-1", "trader-2", "trader-3"];
const NAMES = { world: "Exchange", dispatcher: "Port", wire: "Reporter", "trader-1": "Trader 1", "trader-2": "Trader 2", "trader-3": "Trader 3" };
const TOLD = {
  "slow-port": ["seven ships never arrive", ["world"]],
  "lost-records": ["seven ships arrive unseen", ["world"]],
  divert: ["the port sends five ships away", ["dispatcher"]],
  "register-0940": ["the port publishes its count at 09:40", ["world"]],
  "register-0942": ["the port publishes its count at 09:42", ["world"]],
  "register-0944": ["the port publishes its count at 09:44", ["world"]],
  "another-story": ["the reporter gets a second answer", ["wire"]],
  "other-replies": ["the traders get second answers", ["trader-1", "trader-2", "trader-3"]],
  "no-maker": ["the market maker stops quoting", ["world"]],
};
const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six"];

const page = { freezes: [], at: 0, time: 0, playing: false, score: null, wide: true };
const still = matchMedia("(prefers-reduced-motion: reduce)");
const clock = (step) => `09:${30 + step}`;
const short = (name) => name.slice(name.lastIndexOf(".") + 1);
const tag = (name) => (short(name).startsWith("unchanged") ? "unchanged" : short(name));

/* ---- Where everything stands. Two layouts: side by side, and for a phone. ---- */

function places(wide, forks) {
  if (wide) {
    const tall = Math.min(128, (470 - (forks - 1) * 14) / forks);
    const top = 214 + (470 - forks * tall - (forks - 1) * 14) / 2;
    return {
      size: [1080, 700],
      original: { x: 10, y: 28, w: 290, h: 128 },
      point: { x: 40, y: 392, w: 214, h: 104 },
      forks: Array.from({ length: forks }, (_, at) => ({ x: 372, y: top + at * (tall + 14), w: 290, h: tall })),
      gateway: { x: 776, y: 28, w: 190, h: 396 },
      virtax: { x: 776, y: 494, w: 190, h: 62 },
      controller: { x: 776, y: 622, w: 190, h: 62 },
      model: { x: 1020, y: 196, w: 60, h: 60 },
      side: 988,
    };
  }
  const tall = 104;
  return {
    size: [390, Math.max(500, 264 + forks * (tall + 10))],
    original: { x: 2, y: 20, w: 186, h: tall },
    point: { x: 26, y: 158, w: 138, h: 74 },
    forks: Array.from({ length: forks }, (_, at) => ({ x: 2, y: 264 + at * (tall + 10), w: 186, h: tall })),
    gateway: { x: 232, y: 62, w: 144, h: 268 },
    virtax: { x: 232, y: 372, w: 144, h: 44 },
    controller: { x: 232, y: 452, w: 144, h: 44 },
    model: { x: 284, y: 0, w: 40, h: 36 },
    side: 378,
  };
}

/* A way between two things: four points of a curve. */
const along = ([a, b, c, d], t) => {
  const u = 1 - t;
  return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]);
};
const curve = (ps) => `M${ps[0]}C${ps[1]} ${ps[2]} ${ps[3]}`;
const across = (a, b, bend = 0.5) => [a, [a[0] + (b[0] - a[0]) * bend, a[1]], [b[0] - (b[0] - a[0]) * bend, b[1]], b];
const down = (a, b) => [a, [a[0], a[1] + (b[1] - a[1]) / 2], [b[0], b[1] - (b[1] - a[1]) / 2], b];

/* ---- The score: what moves when, in seconds of the page. ---- */

function compose(freeze) {
  const { forks, told, step } = freeze;
  const all = [{ name: freeze.world, told }, ...forks];
  const score = { freeze, all, packets: [], slots: [], trace: [], phases: [], marks: {} };
  const { packets, slots, trace, phases, marks } = score;
  const send = (way, from, to, how = {}) => packets.push({ way, from, to, ...how });
  const note = (at, what, said, when) => trace.push({ at, what, said, when });
  const phase = (at, name, say) => phases.push({ at, name, say });
  const who = freeze.world === "as-it-was" ? "as-it-was" : freeze.world;

  // Ask: every program of the world has a question.
  phase(0, "Ask", `${clock(step)}. All six programs of the world ask at once, through one guest service.`);
  PROGRAMS.forEach((name, at) => {
    const start = 0.5 + at * 0.1;
    send(["ask", 0, at], start, start + 0.5);
    send(["out", 0], start + 0.5, start + 1.4);
    slots.push({ world: 0, name, asked: start + 1.4 });
  });
  note(0.5, "POST 127.0.0.1:4141", "programs to the guest service");
  note(1.0, "POST /ask", "guest service to the gateway, six times");
  send(["whois"], 1.9, 2.3);
  send(["whois"], 2.3, 2.7, { back: true });
  note(1.9, "WhoIs", `simdata/branch = ${who}`);

  // Hold: answers come in as they did, and stay.
  phase(3.0, "Hold", "The gateway keeps every answer until all six are there.");
  const sorted = [...told].sort((a, b) => a[1] - b[1]);
  sorted.forEach(([name, when, source], at) => {
    const there = 4.2 + at * 0.45;
    if (source === "model") {
      send(["model"], 3.1, 3.6);
      send(["model"], there - 0.5, there, { back: true, full: true });
    }
    Object.assign(slots.find((slot) => slot.world === 0 && slot.name === name), { there, changed: source === "change" });
    note(there, { model: "answer from the model", record: "answer on record", nothing: "no change", change: "changed answer" }[source], `${NAMES[name]}, held`, when);
  });

  // Capture.
  const full = 4.2 + 5 * 0.45 + 0.4;
  phase(full, "Capture", `Now nothing in the machine can move. Virtax captures it in ${freeze.took.toFixed(3)} s, memory and disk.`);
  send(["control"], full, full + 0.5, { back: true, full: true });
  note(full, `GET …/waits/${step}`, "the controller hears that all wait");
  send(["order"], full + 0.7, full + 1.1, { mark: true });
  note(full + 0.7, "machine.capture", `${freeze.took.toFixed(3)} s`, freeze.at);
  marks.capture = full + 1.2;
  marks.point = full + 2.6;

  // Release.
  const free = full + 3.2;
  phase(free, "Release", "The original gets its answers, and runs on.");
  send(["control"], free, free + 0.5);
  note(free, `DELETE …/hold/${step}`, "the controller lets the original go on");
  PROGRAMS.forEach((name, at) => {
    const start = free + 0.6 + at * 0.08;
    send(["out", 0], start, start + 0.7, { back: true, full: true });
    send(["ask", 0, at], start + 0.7, start + 1.1, { back: true, full: true });
    slots.find((slot) => slot.world === 0 && slot.name === name).gone = start;
  });
  marks.released = free + 1.9;

  // Fork.
  const fork = free + 2.7;
  phase(fork, "Fork", `${COUNT[forks.length]} machines start from the point. They share its memory, and copy a page only when they write it.`);
  forks.forEach((one, at) => {
    const start = fork + 0.2 + at * 0.35;
    send(["control"], start, start + 0.4);
    send(["order"], start + 0.4, start + 0.7, { mark: true });
    one.starts = start + 0.8;
    note(start, `PUT …/branches/${tag(one.name)}`, "its change, for the gateway");
    note(start + 0.4, "machine.create from point", `label simdata/branch = ${tag(one.name)}`, one.from);
  });

  // Wake: what the memory remembers is a connection that is gone.
  const wake = fork + 0.2 + forks.length * 0.35 + 1.8;
  phase(wake, "Wake", "Each fork wakes waiting for an answer, on a connection that did not come along.");
  marks.dead = wake;
  marks.hook = wake + 1.4;
  marks.alive = wake + 2.2;
  note(marks.hook, "after-start-from-point", "Virtax's hook tells the guest service");

  // Ask again.
  const again = marks.alive + 0.2;
  phase(again, "Ask again", "The guest service sends the six questions once more. The programs notice nothing.");
  forks.forEach((one, at) => {
    PROGRAMS.forEach((name, i) => {
      const start = again + 0.2 + at * 0.12 + i * 0.08;
      send(["out", at + 1], start, start + 0.9);
      slots.push({ world: at + 1, name, asked: start + 0.9 });
    });
  });
  note(again + 0.2, "POST /ask", `${forks.length} × 6 questions, from new addresses`);
  const know = again + 1.9;
  phase(know, "Tell apart", "The gateway asks Virtax who is calling. The machine's label says which fork it is.");
  forks.forEach((one, at) => {
    send(["whois"], know + 0.1 + at * 0.3, know + 0.4 + at * 0.3);
    send(["whois"], know + 0.4 + at * 0.3, know + 0.7 + at * 0.3, { back: true });
    one.known = know + 0.7 + at * 0.3;
    note(know + 0.1 + at * 0.3, "WhoIs", `simdata/branch = ${tag(one.name)}`);
  });

  // Answer: from the record, and in one place otherwise.
  const answer = know + 1.0 + forks.length * 0.3;
  const changed = forks.map(({ name }) => TOLD[short(name)]?.[0]).filter(Boolean);
  phase(answer, "Answer", changed.length === 1 ? `One fork is told something else: ${changed[0]}. The rest is on record.`
    : changed.length === 2 ? `In one fork ${changed[0]}, in another ${changed[1]}. The rest is on record.`
    : "Three forks are told when the port publishes its count. The rest is on record.");
  forks.forEach((one, at) => {
    const otherwise = TOLD[short(one.name)]?.[1] ?? [];
    PROGRAMS.forEach((name, i) => {
      const source = one.told.find(([who_]) => who_ === name)[2];
      const mark = otherwise.includes(name);
      let there = answer + 0.2 + i * 0.06;
      if (mark) there += 0.5;
      if (source === "model") {
        send(["model"], answer + 0.1, answer + 0.5, { mark: true });
        send(["model"], answer + 0.7, answer + 1.1, { mark: true, back: true, full: true });
        there = answer + 1.1;
      }
      Object.assign(slots.find((slot) => slot.world === at + 1 && slot.name === name), { there, changed: mark, gone: answer + 1.5 + i * 0.08 });
      send(["out", at + 1], answer + 1.5 + i * 0.08, answer + 2.3 + i * 0.08, { back: true, full: true, mark });
      send(["ask", at + 1, i], answer + 2.3 + i * 0.08, answer + 2.6 + i * 0.08, { back: true, full: true, mark });
    });
    const last = Math.max(...one.told.map(([, when]) => when));
    const fresh = one.told.filter(([, , source]) => source === "model").length;
    note(answer + 0.2 + at * 0.05, `${tag(one.name)}`, otherwise.length ? `${6 - otherwise.length} on record, ${otherwise.length} changed${fresh ? `, ${fresh} asked of the model` : ""}` : "all as they were", last);
    one.told_ = answer + 3.0;
  });
  marks.runs = answer + 3.1;
  forks.forEach((one, at) => note(marks.runs + at * 0.05, `${tag(one.name)} runs`, `${(one.runs - one.from).toFixed(2)} s after its start`, one.runs));

  // Go on.
  const on = marks.runs + 0.5;
  const [given, asked] = freeze.next;
  phase(on, "Share", `The point can go. In the next minute these ${forks.length + 1} worlds need ${given} answers, ${asked ? `and the model is asked for ${asked}` : "and all of them are on record"}.`);
  send(["order"], on, on + 0.4, { mark: true });
  marks.gone = on + 0.5;
  note(on, "point.remove", "the forks keep what they share", freeze.gone);
  const next = on + 1.4;
  all.forEach((_, world) => PROGRAMS.slice(1).forEach((_, i) => {
    send(["ask", world, i + 1], next + i * 0.08, next + 0.3 + i * 0.08);
    send(["out", world], next + 0.3 + i * 0.08, next + 1.2 + i * 0.08);
    send(["out", world], next + 2.6 + i * 0.08, next + 3.4 + i * 0.08, { back: true, full: true });
    send(["ask", world, i + 1], next + 3.4 + i * 0.08, next + 3.7 + i * 0.08, { back: true, full: true });
  }));
  for (let i = 0; i < asked; i++) {
    send(["model"], next + 1.4 + i * 0.06, next + 1.8 + i * 0.06);
    send(["model"], next + 2.0 + i * 0.06, next + 2.5 + i * 0.06, { back: true, full: true });
  }
  marks.next = next;
  note(next + 0.3, "POST /ask", `${given} questions of the next minute`);
  note(next + 1.4, asked ? "the model is asked" : "nothing is asked of the model", asked ? `${asked} times, the others share its answers` : "every answer is on record");
  score.end = next + 5;
  trace.sort((a, b) => a.at - b.at);
  return score;
}

/* ---- The scene, drawn once for each freeze. ---- */

let parts = null;
const CELLS = 32;

function draw() {
  const { score, wide } = page;
  const at = places(wide, score.freeze.forks.length);
  const [width, height] = at.size;
  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": "Machines, the gateway, Virtax and the model, and what goes between them" });
  const ways = {};
  const back = svg.appendChild(el("g"));
  const way = (key, points, kind) => {
    ways[key] = points;
    return back.appendChild(el("path", { class: `way ${kind}`, d: curve(points) }));
  };
  const box = ({ x, y, w, h }, kind) => el("rect", { class: `box ${kind}`, x, y, width: w, height: h, rx: wide ? 12 : 9 });
  const text = (x, y, words, kind = "") => el("text", { x, y, class: kind }, words);

  const machines = [at.original, ...at.forks].map((place, index) => {
    const { x, y, w, h } = place;
    const group = svg.appendChild(el("g", { class: index ? "machine fork" : "machine" }));
    const guest = { x: x + w - (wide ? 62 : 26), y: y + 10, w: wide ? 52 : 18, h: h - 20 };
    group.append(box(place, "body"), text(x + 12, y + 19, index ? tag(score.all[index].name) : wide ? score.all[0].name.length > 28 ? `…${score.all[0].name.slice(-27)}` : score.all[0].name : tag(score.all[0].name), "name"));
    // The programs, in three rows of two.
    const row = Math.min(19, (h - 58) / 2.4);
    const dots = PROGRAMS.map((name, i) => {
      const [cx, cy] = [x + 18 + (i % 2) * (wide ? 98 : 72), y + 37 + Math.floor(i / 2) * row];
      group.append(text(cx + 10, cy + 4, NAMES[name], "small"));
      ways[`ask,${index},${i}`] = across([cx, cy], [guest.x, guest.y + guest.h / 2], 0.6);
      return group.appendChild(el("circle", { class: "program", cx, cy, r: 4.5 }));
    });
    // The machine's memory. The number of pages is only drawn.
    const wideCell = (w - (wide ? 86 : 44)) / CELLS;
    const cells = Array.from({ length: CELLS }, (_, i) => group.appendChild(el("rect", { class: "page", x: x + 12 + i * wideCell, y: y + h - 17, width: wideCell - 1, height: 8 })));
    const door = group.appendChild(box(guest, "guest"));
    group.append(...(wide ? [text(guest.x + 26, guest.y + guest.h / 2 - 3, "guest", "small middle"), text(guest.x + 26, guest.y + guest.h / 2 + 12, "service", "small middle")] : [
      el("text", { class: "small middle", transform: `translate(${guest.x + 13} ${guest.y + guest.h / 2}) rotate(-90)` }, "guest"),
    ]));
    const row_ = at.gateway.y + 62 + index * (wide ? 66 : 42);
    const line = way(`out,${index}`, across([x + w, y + h / 2], [at.gateway.x, row_]), "out");
    const middle = along(ways[`out,${index}`], 0.35);
    const cut = svg.appendChild(el("path", { class: "cut", d: `M${middle[0] - 5} ${middle[1] - 5}l10 10m0 -10l-10 10` }));
    return { group, dots, cells, door, line, cut, place };
  });

  const { point, gateway, virtax, controller, model, side } = at;
  const stem = [point.x + point.w, point.y + point.h / 2];
  const births = at.forks.map((place, index) => way(`birth,${index}`, wide ? across(stem, [place.x, place.y + place.h / 2]) : [[point.x, point.y + point.h / 2], [13, point.y + point.h / 2], [13, point.y + point.h / 2], [13, place.y]], "birth"));
  const taken = back.appendChild(el("path", { class: "way birth", d: `M${point.x + point.w / 2} ${at.original.y + at.original.h}V${point.y}` }));
  const frozen = svg.appendChild(el("g", { class: "point_" }));
  frozen.append(box(point, "point"), text(point.x + 12, point.y + 21, "Point", "name mark"));
  const columns = CELLS / 2;
  const cell = (point.w - 24) / columns;
  for (let i = 0; i < CELLS; i++) frozen.append(el("rect", { class: "page kept", x: point.x + 12 + (i % columns) * cell, y: point.y + (wide ? 36 : 30) + Math.floor(i / columns) * 13, width: cell - 1.5, height: 10 }));
  if (wide) frozen.append(text(point.x + 12, point.y + 84, "memory and disk, frozen", "small"));

  // The gateway: a row for each world that asks, with a place for each answer.
  svg.append(box(gateway, "body"), text(gateway.x + 14, gateway.y + 24, "Gateway", "name"));
  const lock = svg.appendChild(text(gateway.x + gateway.w - 14, gateway.y + 24, "holds", "small mark end"));
  const gap = (gateway.w - 28) / 6;
  const rows = score.all.map((world, index) => {
    const y = gateway.y + 56 + index * (wide ? 66 : 42);
    const label = svg.appendChild(text(gateway.x + 14, y - 4, index ? tag(world.name) : wide ? "original" : "original", "small"));
    const places_ = PROGRAMS.map((_, i) => svg.appendChild(el("circle", { class: "slot", cx: gateway.x + 14 + gap * (i + 0.5), cy: y + (wide ? 13 : 9), r: wide ? 7 : 5.5 })));
    return { label, places: places_ };
  });
  const record = svg.appendChild(text(gateway.x + 14, gateway.y + gateway.h - 14, "", "small"));

  svg.append(box(virtax, "body"), text(virtax.x + 14, virtax.y + (wide ? 26 : 18), "Virtax", "name"), text(virtax.x + 14, virtax.y + (wide ? 45 : 34), wide ? "machines, points, labels" : "points, labels", "small"));
  svg.append(box(controller, "body"), text(controller.x + 14, controller.y + (wide ? 26 : 18), "Controller", "name"), text(controller.x + 14, controller.y + (wide ? 45 : 34), "simdata grow", "small"));
  svg.append(el("rect", { class: "model", x: model.x, y: model.y, width: model.w, height: model.h, rx: model.h / 2 }), text(model.x + model.w / 2, model.y + model.h / 2 + 4, "model", "small white middle"));

  const mid = gateway.x + gateway.w * 0.35;
  way("whois", down([mid, gateway.y + gateway.h], [mid, virtax.y]), "");
  way("order", down([mid, controller.y], [mid, virtax.y + virtax.h]), "");
  const edge = gateway.x + gateway.w;
  way("control", [[edge, controller.y + controller.h / 2], [side + 12, controller.y + controller.h / 2], [side + 12, gateway.y + gateway.h - 50], [edge, gateway.y + gateway.h - 50]], "");
  way("model", wide ? across([edge, model.y + model.h / 2], [model.x, model.y + model.h / 2]) : down([model.x + model.w / 2, gateway.y], [model.x + model.w / 2, model.y + model.h]), "");
  if (wide) svg.append(text(mid + 10, (gateway.y + gateway.h + virtax.y) / 2 + 4, "WhoIs", "small"), text(mid + 10, (virtax.y + virtax.h + controller.y) / 2 + 4, "capture, create", "small"));

  const flying = svg.appendChild(el("g"));
  const packets = score.packets.map((packet) => ({ ...packet, way: ways[String(packet.way)], dot: flying.appendChild(el("circle", { r: wide ? 5 : 4, class: `packet${packet.full ? " full" : ""}${packet.mark ? " marked" : ""}` })) }));
  parts = { machines, births, taken, frozen, rows, lock, record, packets };
  $("scene").replaceChildren(svg);
}

/* ---- What the scene looks like at one moment. ---- */

const between = (now, from, to) => Math.min(1, Math.max(0, (now - from) / (to - from)));
const ease = (t) => t * t * (3 - 2 * t);

function show() {
  const { score, time: now } = page;
  const { marks, freeze } = score;
  const { machines, births, taken, frozen, rows, lock, record, packets } = parts;

  machines.forEach(({ group, dots, cells, door, line, cut, place }, index) => {
    const fork = index && freeze.forks[index - 1];
    const born = fork ? ease(between(now, fork.starts, fork.starts + 0.9)) : 1;
    group.style.opacity = born;
    if (fork) {
      const { x, w, y, h } = place;
      group.setAttribute("transform", page.wide ? `translate(${(born - 1) * 90} 0)` : `translate(0 ${(born - 1) * 40})`);
      births[index - 1].style.opacity = born * (1 - 0.75 * between(now, marks.gone, marks.gone + 0.8));
      births[index - 1].classList.toggle("flows", born > 0 && born < 1);
    }
    // A program waits from its question to its answer.
    PROGRAMS.forEach((name, i) => {
      const asked = fork ? -1 : 0.5 + i * 0.1;
      const slot = score.slots.find((one) => one.world === index && one.name === name);
      const has = slot.gone + 1.15;
      const later = i > 0 && now >= marks.next + i * 0.08 && now < marks.next + 3.7 + i * 0.08;
      dots[i].classList.toggle("waits", (now >= asked && now < has) || later);
    });
    // Pages: shared with the point until they are written.
    const from = fork ? marks.runs - 0.4 : marks.released;
    const taken_ = now >= marks.capture;
    const written = Math.floor(CELLS * 0.55 * between(now, from, score.end));
    cells.forEach((one, i) => {
      const mine = (i * 13) % CELLS < written;
      one.classList.toggle("shared", taken_ && !mine);
      one.classList.toggle("flash", !fork && now >= marks.capture + (i / CELLS) * 1.2 && now < marks.point);
    });
    group.classList.toggle("still", !fork && now >= marks.capture - 0.6 && now < marks.point);
    const dead = fork && now >= marks.dead && now < marks.alive;
    door.classList.toggle("called", !!fork && now >= marks.hook && now < marks.alive);
    line.classList.toggle("dead", !!fork && now < marks.alive);
    line.style.opacity = born;
    cut.style.opacity = dead ? between(now, marks.dead + 0.2, marks.dead + 0.6) : 0;
  });

  const there = ease(between(now, marks.capture, marks.point));
  const left = 1 - between(now, marks.gone, marks.gone + 0.8);
  frozen.style.opacity = there * (0.15 + 0.85 * left);
  taken.style.opacity = there * left;
  taken.classList.toggle("flows", there > 0 && there < 1);

  rows.forEach(({ label, places: slots }, index) => {
    const known = index ? freeze.forks[index - 1].known : 2.7;
    label.style.opacity = now >= known ? 1 : 0;
    PROGRAMS.forEach((name, i) => {
      const slot = score.slots.find((one) => one.world === index && one.name === name);
      const { classList } = slots[i];
      classList.toggle("asked", now >= slot.asked);
      classList.toggle("there", now >= slot.there);
      classList.toggle("marked", now >= slot.there && !!slot.changed);
      classList.toggle("gone", now >= slot.gone);
    });
  });
  lock.style.opacity = now >= 3 && now < marks.released - 1.4 ? 1 : 0;
  const kept = freeze.record + (now >= marks.next + 2.4 ? freeze.next[1] : 0) + (now >= marks.runs - 2 ? freeze.forks.flatMap(({ told }) => told).filter(([, , source]) => source === "model").length : 0);
  const words = `${kept.toLocaleString("en")} answers on record`;
  if (record.textContent !== words) record.textContent = page.wide ? words : `${kept.toLocaleString("en")} on record`;

  for (const { way, from, to, dot, back } of packets) {
    const here = now >= from && now < to;
    dot.style.display = here ? "" : "none";
    if (!here) continue;
    const t = ease((now - from) / (to - from));
    const [x, y] = along(way, back ? 1 - t : t);
    dot.setAttribute("cx", x);
    dot.setAttribute("cy", y);
  }

  const phase = score.phases.findLastIndex(({ at }) => now >= at);
  if ($("say").textContent !== score.phases[phase].say) $("say").textContent = score.phases[phase].say;
  [...$("phases").children].forEach((button, at) => {
    const { at: from } = score.phases[at];
    button.setAttribute("aria-current", at === phase ? "step" : "false");
    button.firstChild.style.width = `${100 * between(now, from, score.phases[at + 1]?.at ?? score.end)}%`;
  });
  const until = score.trace.findLastIndex(({ at }) => now >= at);
  if ($("trace").dataset.until !== String(until)) {
    $("trace").dataset.until = until;
    [...$("trace").children].forEach((one, at) => {
      one.classList.toggle("to-come", at > until);
      one.classList.toggle("now", at === until);
    });
    // The list follows by itself, but does not move the page.
    const one = $("trace").children[until];
    if (one) $("trace").scrollTop = one.offsetTop - $("trace").offsetTop - $("trace").clientHeight * 0.6;
  }
  if ($("play").dataset.shows !== String(page.playing)) {
    $("play").dataset.shows = page.playing;
    $("play").replaceChildren(sign(page.playing ? "pause" : "play"));
    $("play").setAttribute("aria-label", page.playing ? "Pause" : "Play");
  }
}

function open(at, time = 0) {
  page.at = (at + page.freezes.length) % page.freezes.length;
  page.time = time;
  page.score = compose(page.freezes[page.at]);
  $("freeze").value = page.at;
  $("phases").replaceChildren(...page.score.phases.map(({ at: from, name }) => el("button", { type: "button", onclick: () => seek(from + 0.01) }, el("i"), el("span", {}, name))));
  $("trace").dataset.until = "";
  $("trace").replaceChildren(...page.score.trace.map(({ at: from, what, said, when }) => el("button", { type: "button", class: "to-come", onclick: () => seek(from + 0.01) },
    el("time", {}, when === undefined ? "" : `${when.toFixed(3)} s`), el("code", {}, what), el("small", {}, said))));
  draw();
  show();
}

function seek(time) {
  page.time = time;
  if (still.matches) page.playing = false;
  show();
}

async function load() {
  const answer = await fetch("inside.json");
  if (!answer.ok) throw new Error(String(answer.status));
  page.freezes = await answer.json();
  $("freeze").append(...page.freezes.map(({ world, step, forks }, at) => el("option", { value: at }, `Freeze ${at + 1} of ${page.freezes.length}: ${clock(step)}, ${forks.length} forks of ${world}`)));
  page.playing = !still.matches;
  open(Math.max(0, Math.min(page.freezes.length, Number(location.hash.slice(1)) || 1) - 1));
}

let last = performance.now();
let rested = 0;
function frame(now) {
  const gone = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (page.score && page.playing) {
    page.time = Math.min(page.score.end, page.time + gone * Number($("speed").value));
    show();
    // After a moment the next freeze follows.
    rested = page.time >= page.score.end ? rested + gone : 0;
    if (rested > 1.5) go(page.at + 1);
  }
  requestAnimationFrame(frame);
}

function go(at) {
  rested = 0;
  open(at);
  history.replaceState(null, "", `#${page.at + 1}`);
}

const fit = () => {
  const wide = $("scene").clientWidth > 620;
  if (wide === page.wide) return;
  page.wide = wide;
  if (page.score) {
    draw();
    show();
  }
};
$("play").append(sign("play"));
$("play").addEventListener("click", () => {
  if (!page.score) return;
  if (page.time >= page.score.end) page.time = 0;
  page.playing = !page.playing;
  show();
});
$("before").addEventListener("click", () => page.score && go(page.at - 1));
$("after").addEventListener("click", () => page.score && go(page.at + 1));
$("freeze").addEventListener("change", ({ target }) => go(Number(target.value)));
addEventListener("keydown", (event) => {
  if (!page.score || event.target.closest("select, button, a")) return;
  const { phases } = page.score;
  const phase = phases.findLastIndex(({ at }) => page.time >= at);
  if (event.key === " ") $("play").click();
  else if (event.key === "ArrowRight") phase + 1 < phases.length ? seek(phases[phase + 1].at + 0.01) : go(page.at + 1);
  else if (event.key === "ArrowLeft") phase > 0 ? seek(phases[phase - 1].at + 0.01) : go(page.at - 1);
  else return;
  event.preventDefault();
});
page.wide = $("scene").clientWidth > 620;
new ResizeObserver(fit).observe($("scene"));
load().catch((error) => ($("say").textContent = `The run could not be loaded (${error.message}).`));
requestAnimationFrame(frame);
