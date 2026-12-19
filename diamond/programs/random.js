// Dice & Picker, a Shop program: roll dice, flip a coin, pick a number, pick
// a name from a list, or split the list into teams. It uses the browser's
// crypto random numbers, so it's fair. It lives only in the page.
(() => {
  // A fair whole number from 0 to n - 1.
  function random(n) {
    const limit = Math.floor(0x100000000 / n) * n;
    const box = new Uint32Array(1);
    do crypto.getRandomValues(box); while (box[0] >= limit);
    return box[0] % n;
  }
  const shuffled = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = random(i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  // Which of the 9 spots on a die face have a dot.
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const TABS = [["dice", "Dice"], ["coin", "Coin"], ["number", "Number"], ["names", "Names & teams"]];

  const css = `
.pg-rnd { position: absolute; inset: 0; display: flex; flex-direction: column; min-height: 0; }
.pg-rnd-tabs { padding: 14px 18px 12px; border-bottom: 1px solid var(--glass-line); }
.pg-rnd-body { display: flex; flex: 1; flex-direction: column; align-items: center; gap: 16px; min-height: 0; padding: 20px 20px 22px; overflow-y: auto; }
.pg-rnd-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px 14px; color: var(--muted); font-size: 13.5px; }
.pg-rnd-row select, .pg-rnd-row input[type="number"] { width: 84px; height: 36px; padding: 0 10px; border: 1px solid var(--glass-line); border-radius: 10px; background: color-mix(in srgb, var(--bg) 55%, transparent); color: var(--fg); font: inherit; }
.pg-rnd-row select option { background: var(--bg); color: var(--fg); }
.pg-rnd-step { display: flex; align-items: center; gap: 8px; }
.pg-rnd-step button { width: 32px; height: 32px; border: 1px solid var(--glass-line); border-radius: 50%; background: none; color: var(--fg); font: inherit; font-size: 16px; cursor: var(--cursor-click, pointer); }
.pg-rnd-step button:disabled { opacity: 0.35; cursor: default; }
.pg-rnd-dice { display: flex; flex-wrap: wrap; justify-content: center; gap: 14px; min-height: 86px; }
.pg-rnd-die { display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(3, 1fr); width: 78px; height: 78px; padding: 12px; border-radius: 18px; background: linear-gradient(150deg, #fff, #e5e7eb); box-shadow: 0 10px 24px -10px rgb(0 0 0 / 0.7), inset 0 -3px 0 rgb(0 0 0 / 0.08); }
.pg-rnd-die i { width: 12px; height: 12px; margin: auto; border-radius: 50%; background: #111827; opacity: 0; }
.pg-rnd-die i.on { opacity: 1; }
.pg-rnd-die.num { display: grid; place-items: center; grid-template-columns: 1fr; grid-template-rows: 1fr; color: #111827; font-size: 30px; font-weight: 700; }
.pg-rnd-die.roll { animation: pg-rnd-roll 0.5s cubic-bezier(.3,1.4,.6,1); }
@keyframes pg-rnd-roll { 0% { transform: rotate(-200deg) scale(0.6); } 100% { transform: none; } }
.pg-rnd-total { font-size: 18px; font-weight: 600; }
.pg-rnd-total span { color: var(--muted); font-weight: 400; }
.pg-rnd-history { margin: 0; color: var(--faint); font-size: 12.5px; text-align: center; }
.pg-rnd-coin { display: grid; place-items: center; width: 130px; height: 130px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fde68a, #d97706); box-shadow: inset 0 0 0 6px #b45309, 0 14px 30px -12px rgb(0 0 0 / 0.7); color: #78350f; font-size: 22px; font-weight: 800; letter-spacing: 0.04em; }
.pg-rnd-coin.flip { animation: pg-rnd-flip 0.8s ease-out; }
@keyframes pg-rnd-flip { 0% { transform: rotateY(0) translateY(0); } 50% { transform: rotateY(900deg) translateY(-40px); } 100% { transform: rotateY(1800deg) translateY(0); } }
.pg-rnd-big { font-size: clamp(52px, 16cqi, 96px); font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1; letter-spacing: -0.03em; }
.pg-rnd-names { width: min(100%, 440px); min-height: 130px; padding: 10px 12px; border: 1px solid var(--glass-line); border-radius: 12px; background: color-mix(in srgb, var(--bg) 55%, transparent); color: var(--fg); font: inherit; font-size: 14px; resize: vertical; }
.pg-rnd-names:focus, .pg-rnd-row input:focus, .pg-rnd-row select:focus { border-color: var(--accent); outline: none; }
.pg-rnd-picked { min-height: 52px; font-size: clamp(28px, 7cqi, 44px); font-weight: 700; text-align: center; overflow-wrap: anywhere; }
.pg-rnd-picked.spin { color: var(--muted); }
.pg-rnd-teams { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; width: 100%; }
.pg-rnd-team { padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--fg) 5%, transparent); box-shadow: inset 0 0 0 1px var(--glass-line); }
.pg-rnd-team h4 { margin: 0 0 6px; font-size: 13px; color: var(--accent-2); }
.pg-rnd-team ul { margin: 0; padding-left: 18px; font-size: 13.5px; }
.pg-rnd-check { display: flex; align-items: center; gap: 6px; }
.pg-rnd-check input { accent-color: var(--accent); }
`;

  Programs.add({
    id: "random",
    css,
    build(body, win, kit) {
      const { el } = kit;
      let tab = "dice";
      // Everything is kept while the window is open.
      const state = {
        dice: { count: 2, sides: 6, faces: [], history: [] },
        coin: { face: "", heads: 0, tails: 0 },
        number: { min: 1, max: 100, value: null },
        names: { text: "", picked: "", remove: false, teams: 2, groups: [] },
      };
      let timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));
      const tabs = el("div", { class: "seg", role: "radiogroup", "aria-label": "Tool" });
      const page = el("div", { class: "pg-rnd-body" });
      body.append(el("div", { class: "pg-rnd" }, el("div", { class: "pg-rnd-tabs" }, tabs), page));

      function drawTabs() {
        tabs.replaceChildren(...TABS.map(([key, name]) => el("button", {
          type: "button", role: "radio", "aria-checked": String(tab === key),
          onclick: () => { tab = key; drawTabs(); draw(); },
        }, name)));
      }

      function draw() {
        for (const t of timers) clearTimeout(t);
        timers = [];
        page.replaceChildren(...({ dice, coin, number, names })[tab]());
      }

      /* Dice */
      function dieFace(value, sides, rolling) {
        if (sides !== 6) return el("div", { class: `pg-rnd-die num${rolling ? " roll" : ""}` }, String(value));
        return el("div", { class: `pg-rnd-die${rolling ? " roll" : ""}`, "aria-label": String(value) },
          ...Array.from({ length: 9 }, (_, i) => el("i", { class: PIPS[value].includes(i) ? "on" : "" })));
      }
      function dice(rolled = false) {
        const s = state.dice;
        const minus = el("button", { type: "button", "aria-label": "Fewer dice", disabled: s.count <= 1, onclick: () => { s.count--; s.faces = []; draw(); } }, "−");
        const plus = el("button", { type: "button", "aria-label": "More dice", disabled: s.count >= 6, onclick: () => { s.count++; s.faces = []; draw(); } }, "+");
        const sides = el("select", { "aria-label": "Sides" }, ...[4, 6, 8, 10, 12, 20].map((n) => {
          const option = el("option", { value: String(n) }, `${n} sides`);
          option.selected = n === s.sides;
          return option;
        }));
        sides.addEventListener("change", () => { s.sides = Number(sides.value); s.faces = []; draw(); });
        const roll = () => {
          s.faces = Array.from({ length: s.count }, () => random(s.sides) + 1);
          const total = s.faces.reduce((a, b) => a + b, 0);
          s.history = [total, ...s.history].slice(0, 12);
          page.replaceChildren(...dice(true));
        };
        const total = s.faces.reduce((a, b) => a + b, 0);
        return [
          el("div", { class: "pg-rnd-row" },
            el("div", { class: "pg-rnd-step" }, minus, `${s.count} ${s.count === 1 ? "die" : "dice"}`, plus), sides),
          el("div", { class: "pg-rnd-dice", "aria-live": "polite" }, ...(s.faces.length
            ? s.faces.map((v) => dieFace(v, s.sides, rolled))
            : Array.from({ length: s.count }, () => dieFace(s.sides === 6 ? 6 : s.sides, s.sides, false)))),
          s.faces.length > 1 ? el("div", { class: "pg-rnd-total" }, el("span", {}, "Total "), String(total)) : "",
          el("button", { type: "button", class: "btn", onclick: roll }, "Roll"),
          s.history.length > 1 ? el("p", { class: "pg-rnd-history" }, `Last rolls: ${s.history.slice(1).join(", ")}`) : "",
        ];
      }

      /* Coin */
      function coin(flipping = false) {
        const s = state.coin;
        const flip = () => {
          const face = random(2) ? "Heads" : "Tails";
          s.face = face;
          if (face === "Heads") s.heads++;
          else s.tails++;
          page.replaceChildren(...coin(true));
        };
        return [
          el("div", { class: `pg-rnd-coin${flipping ? " flip" : ""}`, "aria-live": "polite" }, s.face ? s.face.toUpperCase() : "?"),
          el("button", { type: "button", class: "btn", onclick: flip }, "Flip"),
          s.heads + s.tails ? el("p", { class: "pg-rnd-history" }, `Heads ${s.heads} · Tails ${s.tails}`) : "",
        ];
      }

      /* Number */
      function number() {
        const s = state.number;
        const min = el("input", { type: "number", value: String(s.min), "aria-label": "From" });
        const max = el("input", { type: "number", value: String(s.max), "aria-label": "To" });
        const big = el("div", { class: "pg-rnd-big", "aria-live": "polite" }, s.value === null ? "?" : String(s.value));
        const pick = () => {
          let lo = Math.ceil(Number(min.value));
          let hi = Math.floor(Number(max.value));
          if (!Number.isFinite(lo) || !Number.isFinite(hi)) return kit.showMessage("Type two whole numbers.");
          if (lo > hi) [lo, hi] = [hi, lo];
          if (hi - lo > 1e9) return kit.showMessage("That range is too big.");
          s.min = lo;
          s.max = hi;
          // A quick shuffle of numbers before it stops.
          for (let i = 0; i < 10; i++) later(() => { big.textContent = String(lo + random(hi - lo + 1)); }, i * 45);
          later(() => {
            s.value = lo + random(hi - lo + 1);
            big.textContent = String(s.value);
          }, 470);
        };
        return [
          el("div", { class: "pg-rnd-row" }, "From", min, "to", max),
          big,
          el("button", { type: "button", class: "btn", onclick: pick }, "Pick a number"),
        ];
      }

      /* Names and teams */
      function names() {
        const s = state.names;
        const box = el("textarea", { class: "pg-rnd-names", placeholder: "One name per line", "aria-label": "Names" });
        box.value = s.text;
        box.addEventListener("input", () => { s.text = box.value; });
        const list = () => s.text.split(/\r?\n/).map((n) => n.trim()).filter(Boolean);
        const picked = el("div", { class: "pg-rnd-picked", "aria-live": "polite" }, s.picked);
        const removeBox = el("input", { type: "checkbox" });
        removeBox.checked = s.remove;
        removeBox.addEventListener("change", () => { s.remove = removeBox.checked; });
        const teams = el("input", { type: "number", min: "2", max: "20", value: String(s.teams), "aria-label": "How many teams" });
        const groups = el("div", { class: "pg-rnd-teams" });
        const drawGroups = () => groups.replaceChildren(...s.groups.map((group, i) =>
          el("div", { class: "pg-rnd-team" }, el("h4", {}, `Team ${i + 1}`), el("ul", {}, ...group.map((name) => el("li", {}, name))))));
        drawGroups();

        const pickOne = () => {
          const all = list();
          if (!all.length) return kit.showMessage("Type some names first, one per line.");
          picked.classList.add("spin");
          for (let i = 0; i < 12; i++) later(() => { picked.textContent = all[random(all.length)]; }, i * 55 + i * i * 3);
          later(() => {
            const name = all[random(all.length)];
            s.picked = name;
            picked.textContent = name;
            picked.classList.remove("spin");
            if (s.remove) {
              const lines = s.text.split(/\r?\n/);
              lines.splice(lines.findIndex((line) => line.trim() === name), 1);
              s.text = lines.join("\n");
              box.value = s.text;
            }
          }, 1100);
        };
        const makeTeams = () => {
          const all = shuffled(list());
          const n = Math.max(2, Math.min(20, Math.floor(Number(teams.value)) || 2));
          s.teams = n;
          if (all.length < n) return kit.showMessage(`You need at least ${n} names for ${n} teams.`);
          s.groups = Array.from({ length: n }, () => []);
          all.forEach((name, i) => s.groups[i % n].push(name));
          drawGroups();
        };
        return [
          box,
          el("div", { class: "pg-rnd-row" },
            el("button", { type: "button", class: "btn small", onclick: pickOne }, "Pick one"),
            el("label", { class: "pg-rnd-check" }, removeBox, "Take picked names off the list")),
          picked,
          el("div", { class: "pg-rnd-row" }, "Split into", teams, "teams",
            el("button", { type: "button", class: "btn ghost small", onclick: makeTeams }, "Make teams")),
          groups,
        ];
      }

      drawTabs();
      draw();
      win.cleanup.push(() => { for (const t of timers) clearTimeout(t); });
    },
  });
})();
