"use strict";
/* The picture of a family: a row for every world, and a column for every minute of its market. A copy leaves its
   parent's row at the minute in which the parent was frozen. Its line shows how far its price is from its parent's
   since then: flat as long as nothing differs. Hundreds of histories get thin rows of colour instead of lines: a band
   is as tall as all the histories that are still one in that minute, and splits where they are copied. */

const TOP = 34;
const MOST_ROWS = 60;

class Tree {
  constructor(box, pick) {
    this.pick = pick;
    this.svg = el("svg", { tabindex: 0, role: "group" });
    this.hint = el("div", { class: "hint", hidden: true });
    box.append(this.svg, this.hint);
    this.svg.addEventListener("pointermove", (event) => this.point(event));
    this.svg.addEventListener("pointerleave", () => this.point(null));
    this.svg.addEventListener("click", (event) => {
      const there = this.under(event);
      if (there) pick(there.branch, there.step, event);
    });
    this.svg.addEventListener("keydown", (event) => this.key(event));
  }

  /* Whether the picture is laid out for this family. Its world says only after a while how long the market is open. */
  fits({ name, opens, until }) {
    return this.laid === [name, opens, until].join();
  }

  /* Draws the rows of a family anew: when it is another one, or the window has another size. */
  lay(family, width, height) {
    Object.assign(this, { family, width, laid: [family.name, family.opens, family.until].join() });
    const all = family.rows;
    this.thin = all.length > MOST_ROWS;
    const rows = this.thin ? all.filter((branch) => !branch.unchanged) : all;
    const share = (branch) => (branch.unchanged ? 0.62 : 1);
    const [least, most] = this.thin ? [2.6, 7] : [22, 48];
    const unit = Math.min(most, Math.max(least, (height - TOP - 10) / rows.reduce((sum, branch) => sum + share(branch), 0)));
    this.roomy = width > 640;
    this.left = 92;
    this.right = width - (this.roomy ? (this.thin ? 20 : 126) : this.thin ? 8 : 56);
    this.cell = (this.right - this.left) / family.until;
    this.unit = unit;
    this.most = 0;

    let y = TOP;
    this.rows = rows.map((branch) => {
      const row = { name: branch.name, top: y, height: unit * share(branch), y: y + (unit * share(branch)) / 2 };
      y += row.height;
      return row;
    });
    this.row = new Map(this.rows.map((row) => [row.name, row]));
    this.height = y + 10;
    // Where the rows of a branch end, together with those of all that are still one with it in a minute.
    const low = (branch) => Math.max(this.row.get(branch.name)?.top + this.row.get(branch.name)?.height || 0, ...branch.copies.map(low));
    for (const row of this.rows) row.low = (step) => Math.max(row.top + row.height, ...family.branches.get(row.name).copies.filter((copy) => copy.step > step).map(low));

    const { svg } = this;
    svg.replaceChildren();
    svg.setAttribute("width", width);
    svg.setAttribute("height", this.height);
    svg.setAttribute("viewBox", `0 0 ${width} ${this.height}`);
    svg.classList.toggle("thin", this.thin);
    // What is picked lies under the lines. Bands of colour would hide it, so there it lies on top.
    const names = this.thin
      ? ["ground", "ways", "marks", "joints", "chosen", "points", "heads", "words", "over"]
      : ["chosen", "ground", "ways", "marks", "joints", "points", "heads", "words", "over"];
    this.layer = Object.fromEntries(names.map((name) => [name, svg.appendChild(el("g", { class: name }))]));
    this.ground();
    for (const branch of rows) this.place(branch);
  }

  x(step) {
    return this.left + (Math.max(1, step) - 1) * this.cell;
  }

  /* Where the line of a branch is when a minute begins, as far as that is known. */
  y(branch, step) {
    while (step > branch.step && branch.apart(step - 1) === undefined) step--;
    return this.row.get(branch.name).y - this.off(branch.apart(step - 1) ?? 0);
  }

  /* How far a line leaves its row, and in which direction. By the square root, so that a cent can be seen too. */
  off(apart) {
    return Math.sign(apart) * Math.sqrt(Math.abs(apart) / Math.max(20, this.most)) * (this.unit / 2 - 2.5);
  }

  /* The minutes of the market along the top. Those in which worlds are frozen stand out. */
  ground() {
    const { freezes, until } = this.family;
    const y = TOP - 10;
    const every = [1, 2, 5, 10, 15, 30].find((every) => every * this.cell >= 46) ?? 60;
    let ticks = "";
    for (let step = 1; step <= until + 1; step++) ticks += `M${this.x(step).toFixed(1)} ${y}v-3`;
    this.layer.ground.append(el("path", { class: "axis", d: `M${this.x(1)} ${y}H${this.right}${ticks}` }));
    for (let step = 1; step <= until; step++) {
      const x = this.x(step);
      const frozen = freezes.includes(step);
      const crowded = freezes.some((other) => other !== step && Math.abs(other - step) * this.cell < 46);
      if (frozen) {
        this.layer.ground.append(
          el("path", { class: "at", d: `M${x} ${y}V${this.height}` }),
          el("path", { class: "freeze", d: `M${x - 4.5} ${y - 6}h9l-4.5 7z` }),
        );
      }
      if (frozen || (step % every === 1 % every && !crowded)) {
        this.layer.ground.append(el("text", { class: frozen ? "tick frozen" : "tick", x, y: y - 10 }, this.family.time(step)));
      }
    }
  }

  place(branch) {
    const row = this.row.get(branch.name);
    const { layer } = this;
    const add = (into, tag, attributes) => layer[into].appendChild(el(tag, attributes));
    row.way = add("ways", "path", { class: "way" });
    row.joint = add("joints", "path", { class: "joint" });
    if (this.thin) {
      row.cells = add("marks", "g", {});
    } else {
      row.up = add("marks", "path", { class: "above" });
      row.down = add("marks", "path", { class: "below" });
      row.line = add("marks", "path", { class: `life${branch.parent ? "" : " trunk"}${branch.unchanged ? " faint" : ""}` });
      row.ahead = add("marks", "path", { class: "life ahead" });
      row.close = add("words", "text", { class: "close", x: this.right + 52, y: row.y + 4.5 });
      row.apart = add("words", "text", { class: "apart", x: this.right + (this.roomy ? 98 : 50), y: row.y + 4.5 });
      row.check = add("words", "path", { class: "check" });
    }
    // A name has the room that no row of its own copies needs, since they all start later. In front of it are only
    // the lines of the freeze before.
    const under = this.rows.filter(({ name }) => this.family.branches.get(name).line.includes(branch));
    const before = this.family.freezes.findLast((step) => step < branch.step);
    const fits = !this.thin || !before || this.x(branch.step) - this.x(before) > branch.short.length * 7 + 14;
    if (fits && under.reduce((sum, { height }) => sum + height, 0) >= 13) {
      const x = branch.parent ? this.x(branch.step) - 9 : this.left - 10;
      const y = this.thin ? row.top + 11 : row.y + 4.5;
      row.word = layer.words.appendChild(el("text", { class: branch.unchanged ? "name faint" : "name", x, y }, branch.short));
    }
    row.points = this.family.freezes
      .filter((step) => step > branch.step && !branch.unchanged)
      .map((step) => ({ step, dot: add("points", "circle", { r: 4.5 }) }));
  }

  /* Brings the row of a branch up to a moment of its market, which can lie within a minute. */
  draw(branch, reach) {
    const row = this.row.get(branch.name);
    if (!row) return;
    const start = Math.max(1, branch.step);
    const points = [[start, 0]];
    for (let step = start; step < reach; step++) {
      const apart = branch.apart(step);
      if (apart === undefined) break;
      if (Math.abs(apart) > this.most) {
        this.most = Math.abs(apart);
        this.grown = true; // every row has to be drawn once more, in the new scale
      }
      const part = Math.min(1, reach - step);
      points.push([step + part, points.at(-1)[1] + (apart - points.at(-1)[1]) * part]);
    }

    // A copy comes down from its parent's line, and turns into its own row.
    const x = this.x(start);
    const from = branch.parent ? this.y(branch.parent, branch.step) : row.y;
    row.bend = branch.parent && !this.thin ? Math.max(0, Math.min(6, (row.y - from) / 2, this.cell / 2)) : 0;
    const turn = row.bend ? `V${row.y - row.bend}Q${x} ${row.y} ${x + row.bend} ${row.y}` : `V${row.y}`;
    row.way.setAttribute("d", `M${x} ${from}${turn}H${this.right}`);
    row.joint.setAttribute("d", branch.parent && branch.state !== "planned" ? `M${x} ${from}${turn}` : "");
    row.joint.classList.toggle("copying", branch.state === "starting");

    if (this.thin) this.colour(row, points);
    else this.line(branch, row, points, reach);

    for (const { step, dot } of row.points) {
      dot.setAttribute("cx", this.x(step));
      dot.setAttribute("cy", reach >= step ? this.y(branch, step) : row.y);
      dot.setAttribute("class", branch.points?.has(step) || branch.state === "over" ? "point done" : "point");
    }
  }

  line(branch, row, points, reach) {
    const at = ([step, apart]) => `${this.x(step).toFixed(1)} ${(row.y - this.off(apart)).toFixed(1)}`;
    const whole = points.flatMap((point, index) => {
      const next = points[index + 1];
      if (!next || point[1] * next[1] >= 0) return [point];
      return [point, [point[0] + ((next[0] - point[0]) * point[1]) / (point[1] - next[1]), 0]];
    });
    const side = (cut) => `M${at([points[0][0], 0])}L${whole.map(([step, apart]) => at([step, cut(apart, 0)])).join("L")}L${at([points.at(-1)[0], 0])}Z`;
    const lived = branch.state !== "planned" && branch.state !== "starting";
    const begin = `M${(this.x(points[0][0]) + row.bend).toFixed(1)} ${row.y.toFixed(1)}`;
    row.up.setAttribute("d", lived ? side(Math.max) : "");
    row.down.setAttribute("d", lived ? side(Math.min) : "");
    row.line.setAttribute("d", lived && points.length > 1 ? begin + points.slice(1).map((point) => `L${at(point)}`).join("") : "");
    // A copy can live faster than its parent. Then there is nothing yet to hold it against.
    row.ahead.setAttribute("d", lived && points.at(-1)[0] < reach ? `M${at(points.at(-1))}H${this.x(reach)}` : "");

    const over = branch.state === "over" && points.at(-1)[0] > this.family.until;
    const apart = branch.apart(this.family.until);
    row.close.textContent = over && this.roomy ? dollars(branch.price(this.family.until)) : "";
    row.apart.textContent = !over || !branch.parent || apart === undefined ? "" : apart ? signed(apart) : "=";
    row.word?.classList.toggle("planned", branch.state === "planned");
    const x = this.right + (this.roomy ? 108 : 0);
    row.check.setAttribute("class", branch.held === undefined || !this.roomy ? "check" : branch.held ? "check held" : "check broken");
    row.check.setAttribute("d", branch.held === false ? `M${x + 1} ${row.y - 4}l8 8m0 -8l-8 8` : `M${x} ${row.y}l3.5 4l6.5 -8`);
  }

  colour(row, points) {
    row.cells.replaceChildren(
      ...points.slice(1).map(([step, apart], index) => {
        const from = points[index][0];
        const strong = Math.round(100 * Math.sqrt(Math.abs(apart) / Math.max(20, this.most)));
        const [x, width] = [this.x(from), (step - from) * this.cell];
        return el("rect", {
          class: apart > 0 ? "above" : apart < 0 ? "below" : "level",
          x, width, y: row.top + 0.5, height: row.low(from) - row.top - 1, style: `--strong: ${strong}%`,
        });
      }),
    );
  }

  /* Those that live now. Each participant is a dot, filled once it has its answer. */
  heads(alive) {
    this.layer.heads.replaceChildren(...alive.flatMap(({ branch, reach, answered, held, again }) => {
      const there = again ? branch.line.findLast((one) => one.step <= reach) : branch;
      const place = this.row.has(there.name) ? there : there.parent;
      const [x, y] = [this.x(reach), this.y(place, Math.floor(reach))];
      if (again) return [el("circle", { class: "again", cx: x, cy: y, r: this.thin ? 3 : 4 })];
      if (this.thin) return [el("circle", { class: "head", cx: x, cy: y, r: 3 })];
      const apart = Math.min(8, (this.cell - 6) / answered.length);
      return [
        held && el("circle", { class: "held", cx: x, cy: y, r: 8 }),
        el("circle", { class: "head", cx: x, cy: y, r: 4.5 }),
        ...answered.map((has, index) => el("circle", { class: has ? "answer has" : "answer", cx: x + 10 + index * apart, cy: y, r: Math.min(2.5, apart / 2.6) })),
      ].filter(Boolean);
    }));
  }

  /* The way of a history from the market's opening, through the machines that it was frozen in. */
  way(branch) {
    let path = `M${this.x(1)} ${this.row.get(this.family.root.name).y}`;
    for (const one of branch.line.slice(1)) path += `H${this.x(one.step)}V${this.row.get(one.name)?.y ?? this.row.get(one.parent.name).y}`;
    return path + `H${this.right}`;
  }

  select(chosen) {
    this.chosen = chosen;
    for (const row of this.rows) row.word?.classList.toggle("chosen", chosen.some(({ branch }) => branch.name === row.name));
    // The first one is drawn last, so that it lies on top.
    this.layer.chosen.replaceChildren(...chosen.toReversed().filter(({ branch }) => this.row.has(branch.name)).flatMap(({ branch, step, as = "" }) => {
      const row = this.row.get(branch.line.findLast((one) => one.step <= (step ?? Infinity) && this.row.has(one.name)).name);
      const tall = Math.max(10, Math.min(30, row.height - 4));
      return [
        el("path", { class: `route ${as}`, d: this.way(branch) }),
        step !== undefined && el("rect", { class: `minute ${as}`, x: this.x(step), y: row.y - tall / 2, width: this.cell, height: tall, rx: 3 }),
      ].filter(Boolean);
    }));
  }

  under({ clientX, clientY }) {
    const box = this.svg.getBoundingClientRect();
    const [x, y] = [clientX - box.left, clientY - box.top];
    const row = this.rows?.find((row) => y >= row.top && y < row.top + row.height);
    if (!row) return null;
    const step = Math.min(this.family.until, Math.max(1, Math.floor((x - this.left) / this.cell) + 1));
    return { branch: this.family.branches.get(row.name), step, x, y, row };
  }

  point(event) {
    const there = event && this.under(event);
    this.hint.hidden = !there;
    this.layer?.over.replaceChildren();
    if (!there) return;
    const { branch, step, row, x } = there;
    const [price, apart] = [branch.price(step), branch.apart(step)];
    const place = step < branch.step ? branch.line.findLast((one) => one.step <= step) : branch;
    this.layer.over.append(el("rect", { class: "row", x: 0, width: this.svg.clientWidth, y: row.top, height: row.height }));
    const against = place !== branch ? `still ${place.name}` : branch.parent && (apart ? `${signed(apart)} to ${branch.parent.name}` : `same as ${branch.parent.name}`);
    const what = price === undefined ? "not reached yet" : [this.family.time(step), dollars(price), against].filter(Boolean).join(" · ");
    this.hint.replaceChildren(el("b", {}, branch.name), what);
    const below = row.top < this.height / 2;
    this.hint.style.top = `${below ? row.top + row.height + 6 : row.top - this.hint.offsetHeight - 6}px`;
    this.hint.style.left = `${Math.max(8, Math.min(x + 14, this.svg.clientWidth - this.hint.offsetWidth - 8))}px`;
  }

  key(event) {
    const now = this.chosen?.[0];
    const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
    if (!now || !move) return;
    event.preventDefault();
    const index = this.rows.findIndex(({ name }) => name === now.branch.name) + move[0];
    const step = Math.min(this.family.until, Math.max(1, (now.step ?? this.family.until) + move[1]));
    if (this.rows[index]) this.pick(this.family.branches.get(this.rows[index].name), step, event);
  }
}
