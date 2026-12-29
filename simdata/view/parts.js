"use strict";
/* What both windows show of a world: its price as a chart, and one of its minutes in words. */

/* The share's price over the market's minutes. A minute is as wide as its cell, and its price stands at its end. */
class Prices {
  constructor(box, pick) {
    this.svg = box.appendChild(el("svg", { class: "prices", role: "img", "aria-label": "The share's price" }));
    this.hint = box.appendChild(el("div", { class: "hint", hidden: true }));
    this.svg.addEventListener("pointerdown", (event) => {
      this.svg.setPointerCapture(event.pointerId);
      pick(this.step(event));
    });
    this.svg.addEventListener("pointermove", (event) => {
      this.point(this.step(event));
      if (event.buttons) pick(this.step(event));
    });
    this.svg.addEventListener("pointerleave", () => (this.hint.hidden = true));
  }

  /* The prices of the minute under the pointer. */
  point(step) {
    const lines = this.lines.filter(({ branch, as }) => as !== "other" && branch.price(step) !== undefined).reverse();
    this.hint.hidden = !lines.length;
    this.hint.replaceChildren(el("b", {}, this.family.time(step)), ...lines.map(({ branch }) => el("div", {}, `${dollars(branch.price(step))} ${branch.name}`)));
    this.hint.style.top = `${this.top}px`;
    const x = this.x(step + 1) + 10;
    this.hint.style.left = `${x + this.hint.offsetWidth < this.width ? x : this.x(step) - 10 - this.hint.offsetWidth}px`;
  }

  /* Lines are given from the back to the front, each with a class that says how it looks. */
  lay(family, width, height, lines) {
    Object.assign(this, { family, width, height, lines });
    const all = lines.flatMap(({ branch }) => this.known(branch).map(([, price]) => price));
    const [low, high] = all.length ? [Math.min(...all), Math.max(...all)] : [4990, 5010];
    const every = [10, 20, 25, 50, 100, 200, 500, 1000].find((every) => (high - low) / every <= height / 45) ?? 2000;
    this.low = Math.floor((low - 4) / every) * every;
    this.high = Math.ceil((high + 4) / every) * every;
    [this.left, this.right, this.top, this.bottom] = [44, width - 8, 18, height - 22];
    this.cell = (this.right - this.left) / family.until;

    const { svg } = this;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    svg.replaceChildren();
    this.cursor = svg.appendChild(el("rect", { class: "cursor", y: this.top - 6, width: this.cell, height: this.bottom - this.top + 12 }));
    for (let price = this.low; price <= this.high; price += every) {
      svg.append(
        el("path", { class: "grid", d: `M${this.left} ${this.y(price)}H${this.right}` }),
        el("text", { class: "tick end", x: this.left - 6, y: this.y(price) + 4.5 }, dollars(price)),
      );
    }
    const apart = [1, 2, 5, 10, 15, 30].find((steps) => steps * this.cell >= 44) ?? 60;
    for (let step = 1; step <= family.until; step++) {
      const x = this.x(step);
      svg.append(el("rect", { class: step % 2 ? "scale odd" : "scale", x, y: this.bottom, width: this.cell, height: 4 }));
      if (step % apart === 1 % apart) svg.append(el("text", { class: "tick", x, y: height - 3 }, family.time(step)));
    }
    this.paths = lines.map(({ branch, as }) => ({
      branch,
      later: svg.appendChild(el("path", { class: `price later ${as}` })),
      path: svg.appendChild(el("path", { class: `price ${as}` })),
      dot: svg.appendChild(el("circle", { class: `dot ${as}`, r: 4.5 })),
    }));
    this.both = svg.appendChild(el("path", { class: "price both" }));
  }

  /* From step to price, as far as it is known. The price of minute 3 is drawn where minute 4 begins. */
  known(branch) {
    const points = [];
    for (let step = 0; step <= this.family.until; step++) {
      const price = branch.price(step);
      if (price === undefined) break;
      points.push([step + 1, price]);
    }
    return points;
  }

  /* Marks a minute, and inks the lines up to a moment. What comes after it stays pale. Where the two lines in front are
     one, they are drawn as one. */
  show(step, reach = Infinity) {
    this.cursor.setAttribute("x", this.x(step));
    this.cursor.setAttribute("visibility", step >= 1 ? "visible" : "hidden");
    const drawn = (some) => (some.length ? `M${some.map(([at, price]) => `${this.x(at).toFixed(1)} ${this.y(price).toFixed(1)}`).join("L")}` : "");
    const inked = this.paths.map(({ branch, later, path, dot }) => {
      const points = this.known(branch);
      const lived = points.filter(([at]) => at <= reach);
      const next = points[lived.length];
      if (next && lived.length && reach > lived.at(-1)[0]) {
        const [at, price] = lived.at(-1);
        lived.push([reach, price + (next[1] - price) * (reach - at)]);
      }
      later.setAttribute("d", next ? drawn(points) : "");
      path.setAttribute("d", drawn(lived));
      dot.setAttribute("visibility", lived.length ? "visible" : "hidden");
      if (lived.length) {
        dot.setAttribute("cx", this.x(lived.at(-1)[0]));
        dot.setAttribute("cy", this.y(lived.at(-1)[1]));
      }
      return lived;
    });
    const [one, two] = inked.slice(-2);
    const same = two ? one.map(([at, price], index) => at === two[index]?.[0] && price === two[index][1]) : [];
    this.both.setAttribute("d", one.slice(1).map((point, index) => (same[index] && same[index + 1] ? drawn([one[index], point]) : "")).join(""));
  }

  x(step) {
    return this.left + (step - 1) * this.cell;
  }

  y(price) {
    return this.bottom - ((price - this.low) / (this.high - this.low)) * (this.bottom - this.top);
  }

  step({ clientX }) {
    const x = clientX - this.svg.getBoundingClientRect().left;
    return Math.min(this.family.until, Math.max(1, Math.floor((x - this.left) / this.cell) + 1));
  }
}

/* What happened in a minute, in parts that can be laid side by side: what everybody could see, what only the answer
   key says, and what each participant did. */
function parts(family, branch, step) {
  const { feed, truth, told } = branch.minute(step) ?? { feed: [], truth: [], told: [] };
  const made = branch.line.find((one) => one.step === step)?.change;
  const trades = ["trade", "book"];
  return [
    { name: "Feed", lines: feed.filter(({ kind }) => !trades.includes(kind)) },
    { name: "Market", lines: feed.filter(({ kind }) => trades.includes(kind)) },
    { name: "Answer key", secret: true, lines: truth.filter(({ kind }) => kind !== "action" && kind !== "fill") },
    ...family.people.map((who) => ({
      name: who,
      secret: true,
      action: truth.find((line) => line.kind === "action" && line.who === who),
      fills: truth.filter((line) => line.kind === "fill" && line.who === who),
      told: told.filter((one) => one.who === who),
      published: feed.some(({ kind, headline }) => kind === "story" && truth.some((line) => line.who === who && line.headline === headline)),
      made: made?.answers?.[who] ? "answer replaced" : made?.fresh?.[who] ? "asked once more" : "",
    })),
  ].filter((part) => part.action || part.told || part.lines.length);
}

function shown(part) {
  if (part.lines) return part.name === "Market" ? market(part.lines) : part.lines.map(news);
  const { action, told, fills, made, published } = part;
  const source = { model: "asked now", record: "on record", change: "answer replaced" }[told[0]?.source];
  const tag = made || source;
  const cells = action?.notebook ?? told.flatMap(({ said }) => said.filter((block) => block.type === "tool_use").map(({ input }) => ({ code: input.code })));
  const { did, why } = published ? { did: "reports the story above" } : action ? deed(action) : promised(told);
  return [
    el("p", { class: "did" }, did, tag && el("span", { class: made ? "tag made" : "tag" }, tag)),
    why && el("p", { class: "why" }, why),
    ...fills.map((fill) => el("p", { class: "fill" }, inWords(fill))),
    cells.length > 0 && notebook(cells, !action),
  ].filter(Boolean);
}

/* An answer whose minute is not over yet: the world has not said what came of it. */
function promised(told) {
  if (!told.length) return { did: "waits for an answer" };
  const words = told.at(-1).said.filter(({ type }) => type === "text").map(({ text }) => text).join(" ");
  if (told.at(-1).said.some(({ type }) => type === "tool_use")) return { did: "works in its notebook" };
  try {
    return deed(JSON.parse(words));
  } catch {
    return { did: words };
  }
}

function news(line) {
  if (line.kind === "story") return el("div", { class: "story" }, el("p", {}, line.headline), line.text && el("p", { class: "why" }, line.text));
  return el("p", {}, inWords(line));
}

/* The cells that a trader ran in a minute. They stand open as long as it is at work. */
function notebook(cells, open) {
  return el(
    "details",
    { open },
    el("summary", {}, cells.length === 1 ? "Notebook, one cell" : `Notebook, ${cells.length} cells`),
    cells.map(({ code, shown }) => [el("pre", { class: "code" }, code.trim()), shown && el("pre", {}, shown.trim())]),
  );
}

/* The trades of a minute, and what is offered at its end: buyers on the left, sellers on the right. */
function market(lines) {
  const trades = lines.filter(({ kind }) => kind === "trade");
  const book = lines.findLast(({ kind }) => kind === "book");
  const at = new Map();
  for (const { price, shares } of trades) at.set(price, (at.get(price) ?? 0) + shares);
  const most = Math.max(1, ...[...(book?.buy ?? []), ...(book?.sell ?? [])].map(([, shares]) => shares));
  const depth = Math.max(book?.buy.length ?? 0, book?.sell.length ?? 0);
  const side = (level, name) => [
    el("td", { class: `depth ${name}` }, level && el("i", { style: `width: ${(100 * level[1]) / most}%` }), level && el("span", {}, level[1])),
    el("td", { class: "offer" }, level && dollars(level[0])),
  ];
  return [
    el("p", {}, book && el("b", {}, `Last ${dollars(book.last)}. `), at.size ? `Traded ${[...at].map(([price, shares]) => `${shares} at ${dollars(price)}`).join(", ")}` : "Nobody traded"),
    depth > 0 &&
      el(
        "table",
        { class: "book" },
        el("thead", {}, el("tr", {}, el("th", { colspan: 2 }, "wanted"), el("th", { colspan: 2 }, "offered"))),
        el("tbody", {}, Array.from({ length: depth }, (_, index) => el("tr", {}, side(book.buy[index], "buy"), side(book.sell[index], "sell").reverse()))),
      ),
  ].filter(Boolean);
}
