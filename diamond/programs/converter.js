// Converter, a Shop program: units of length, weight, temperature, speed,
// area, volume, time and data. It lives only in the page.
(() => {
  // Each unit: [name, how many of the base unit it is].
  const KINDS = {
    Length: { units: [["millimetre", 0.001], ["centimetre", 0.01], ["metre", 1], ["kilometre", 1000], ["inch", 0.0254], ["foot", 0.3048], ["yard", 0.9144], ["mile", 1609.344], ["nautical mile", 1852]], from: "kilometre", to: "mile" },
    Weight: { units: [["milligram", 1e-6], ["gram", 0.001], ["kilogram", 1], ["tonne", 1000], ["ounce", 0.028349523125], ["pound", 0.45359237], ["stone", 6.35029318]], from: "kilogram", to: "pound" },
    Temperature: { units: [["Celsius"], ["Fahrenheit"], ["Kelvin"]], from: "Celsius", to: "Fahrenheit" },
    Speed: { units: [["metres per second", 1], ["kilometres per hour", 1 / 3.6], ["miles per hour", 0.44704], ["knot", 1852 / 3600], ["feet per second", 0.3048]], from: "kilometres per hour", to: "miles per hour" },
    Area: { units: [["square millimetre", 1e-6], ["square centimetre", 1e-4], ["square metre", 1], ["hectare", 1e4], ["square kilometre", 1e6], ["square inch", 0.00064516], ["square foot", 0.09290304], ["acre", 4046.8564224], ["square mile", 2589988.110336]], from: "square metre", to: "square foot" },
    Volume: { units: [["millilitre", 0.001], ["centilitre", 0.01], ["litre", 1], ["cubic metre", 1000], ["teaspoon (US)", 0.00492892159375], ["tablespoon (US)", 0.01478676478125], ["cup (US)", 0.2365882365], ["fluid ounce (UK)", 0.0284130625], ["pint (UK)", 0.56826125], ["gallon (UK)", 4.54609], ["gallon (US)", 3.785411784]], from: "litre", to: "pint (UK)" },
    Time: { units: [["millisecond", 0.001], ["second", 1], ["minute", 60], ["hour", 3600], ["day", 86400], ["week", 604800], ["year (365.25 days)", 31557600]], from: "hour", to: "minute" },
    Data: { units: [["bit", 0.125], ["byte", 1], ["kilobyte (1000)", 1e3], ["megabyte (1000²)", 1e6], ["gigabyte (1000³)", 1e9], ["terabyte (1000⁴)", 1e12], ["kibibyte (1024)", 1024], ["mebibyte (1024²)", 1048576], ["gibibyte (1024³)", 1073741824]], from: "gigabyte (1000³)", to: "megabyte (1000²)" },
  };

  // Temperatures aren't just multiplied, so they go through Celsius.
  const toC = { Celsius: (v) => v, Fahrenheit: (v) => ((v - 32) * 5) / 9, Kelvin: (v) => v - 273.15 };
  const fromC = { Celsius: (v) => v, Fahrenheit: (v) => (v * 9) / 5 + 32, Kelvin: (v) => v + 273.15 };

  function convert(kind, value, from, to) {
    if (kind === "Temperature") return fromC[to](toC[from](value));
    const units = Object.fromEntries(KINDS[kind].units);
    return (value * units[from]) / units[to];
  }

  function format(n) {
    if (!Number.isFinite(n)) return "";
    const abs = Math.abs(n);
    if (abs !== 0 && (abs >= 1e15 || abs < 1e-6)) return n.toExponential(6).replace(/\.?0+e/, "e");
    return String(Number(n.toPrecision(10)));
  }

  const css = `
.pg-conv { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 16px; padding: 20px 22px; overflow-y: auto; }
.pg-conv-kinds { display: flex; flex-wrap: wrap; gap: 6px; }
.pg-conv-kinds .chip[aria-checked="true"] { border-color: transparent; background: var(--accent); color: #fff; }
.pg-conv-pair { display: grid; grid-template-columns: 1fr auto 1fr; align-items: end; gap: 10px; }
.pg-conv-side { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.pg-conv-side input, .pg-conv-side select { width: 100%; min-width: 0; height: 44px; padding: 0 12px; border: 1px solid var(--glass-line); border-radius: 12px; background: color-mix(in srgb, var(--bg) 55%, transparent); color: var(--fg); font: inherit; }
.pg-conv-side input { height: 56px; font-size: 24px; font-variant-numeric: tabular-nums; }
.pg-conv-side select option { background: var(--bg); color: var(--fg); }
.pg-conv-side input:focus, .pg-conv-side select:focus { border-color: var(--accent); outline: none; }
.pg-conv-swap { display: grid; place-items: center; width: 40px; height: 40px; margin-bottom: 8px; padding: 0; border: 1px solid var(--glass-line); border-radius: 50%; background: none; color: var(--muted); font-size: 18px; cursor: var(--cursor-click, pointer); }
.pg-conv-swap:hover { color: var(--fg); background: color-mix(in srgb, var(--fg) 8%, transparent); }
.pg-conv-sentence { margin: 0; color: var(--muted); font-size: 14px; }
.pg-conv-sentence b { color: var(--fg); }
.pg-conv-all { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--glass-line); }
.pg-conv-all li { display: flex; justify-content: space-between; gap: 12px; padding: 8px 2px; border-bottom: 1px solid var(--glass-line); font-size: 13.5px; }
.pg-conv-all li span:first-child { color: var(--muted); }
.pg-conv-all li span:last-child { font-variant-numeric: tabular-nums; text-align: right; overflow-wrap: anywhere; }
@container (max-width: 460px) { .pg-conv-pair { grid-template-columns: 1fr; } .pg-conv-swap { margin: 0 auto; transform: rotate(90deg); } }
`;

  Programs.add({
    id: "converter",
    css,
    build(body, win, kit) {
      const { el } = kit;
      let kind = "Length";
      let from = KINDS[kind].from;
      let to = KINDS[kind].to;

      const kinds = el("div", { class: "pg-conv-kinds", role: "radiogroup", "aria-label": "What to convert" });
      const left = el("input", { type: "number", step: "any", value: "1", "aria-label": "Amount" });
      const right = el("input", { type: "number", step: "any", "aria-label": "Converted amount" });
      const fromPick = el("select", { "aria-label": "From" });
      const toPick = el("select", { "aria-label": "To" });
      const sentence = el("p", { class: "pg-conv-sentence", "aria-live": "polite" });
      const all = el("ul", { class: "pg-conv-all" });

      function drawKinds() {
        kinds.replaceChildren(...Object.keys(KINDS).map((name) => el("button", {
          type: "button", class: "chip", role: "radio", "aria-checked": String(kind === name),
          onclick: () => {
            kind = name;
            from = KINDS[name].from;
            to = KINDS[name].to;
            left.value = name === "Temperature" ? "20" : "1";
            drawKinds();
            drawUnits();
            update("left");
          },
        }, name)));
      }

      function drawUnits() {
        const options = (selected) => KINDS[kind].units.map(([name]) => {
          const option = el("option", { value: name }, name);
          option.selected = name === selected;
          return option;
        });
        fromPick.replaceChildren(...options(from));
        toPick.replaceChildren(...options(to));
      }

      // Typing in either box converts into the other one.
      function update(changed) {
        if (changed === "left") {
          const value = parseFloat(left.value);
          right.value = Number.isFinite(value) ? format(convert(kind, value, from, to)) : "";
        } else {
          const value = parseFloat(right.value);
          left.value = Number.isFinite(value) ? format(convert(kind, value, to, from)) : "";
        }
        const value = parseFloat(left.value);
        sentence.replaceChildren(...(Number.isFinite(value)
          ? [el("b", {}, `${format(value)} ${from}`), " is ", el("b", {}, `${format(convert(kind, value, from, to))} ${to}`)]
          : ["Type an amount."]));
        all.replaceChildren(...(Number.isFinite(value) ? KINDS[kind].units.filter(([name]) => name !== from).map(([name]) =>
          el("li", {}, el("span", {}, name), el("span", {}, format(convert(kind, value, from, name)))))
          : []));
      }

      left.addEventListener("input", () => update("left"));
      right.addEventListener("input", () => update("right"));
      fromPick.addEventListener("change", () => { from = fromPick.value; update("left"); });
      toPick.addEventListener("change", () => { to = toPick.value; update("left"); });
      const swap = el("button", { type: "button", class: "pg-conv-swap", title: "Swap", "aria-label": "Swap the units", onclick: () => {
        [from, to] = [to, from];
        left.value = right.value || left.value;
        drawUnits();
        update("left");
      } }, "⇄");

      body.append(el("div", { class: "pg-conv" },
        kinds,
        el("div", { class: "pg-conv-pair" },
          el("div", { class: "pg-conv-side" }, left, fromPick),
          swap,
          el("div", { class: "pg-conv-side" }, right, toPick)),
        sentence,
        all));
      drawKinds();
      drawUnits();
      update("left");
    },
  });
})();
