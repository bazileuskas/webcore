// Periodic Table, a Shop program: all 118 elements in their places. Click
// one to see its atomic number, mass, group, period, block, family, state
// and (for the first 20) its electron shells. It lives only in the page.
(() => {
  // Symbol, name and relative atomic mass (in brackets: the mass number of
  // the longest-lived form, for elements with no stable one).
  const DATA = `H Hydrogen 1.008|He Helium 4.0026|Li Lithium 6.94|Be Beryllium 9.0122|B Boron 10.81|C Carbon 12.011|N Nitrogen 14.007|O Oxygen 15.999|F Fluorine 18.998|Ne Neon 20.180|Na Sodium 22.990|Mg Magnesium 24.305|Al Aluminium 26.982|Si Silicon 28.085|P Phosphorus 30.974|S Sulfur 32.06|Cl Chlorine 35.45|Ar Argon 39.95|K Potassium 39.098|Ca Calcium 40.078|Sc Scandium 44.956|Ti Titanium 47.867|V Vanadium 50.942|Cr Chromium 51.996|Mn Manganese 54.938|Fe Iron 55.845|Co Cobalt 58.933|Ni Nickel 58.693|Cu Copper 63.546|Zn Zinc 65.38|Ga Gallium 69.723|Ge Germanium 72.630|As Arsenic 74.922|Se Selenium 78.971|Br Bromine 79.904|Kr Krypton 83.798|Rb Rubidium 85.468|Sr Strontium 87.62|Y Yttrium 88.906|Zr Zirconium 91.224|Nb Niobium 92.906|Mo Molybdenum 95.95|Tc Technetium [98]|Ru Ruthenium 101.07|Rh Rhodium 102.91|Pd Palladium 106.42|Ag Silver 107.87|Cd Cadmium 112.41|In Indium 114.82|Sn Tin 118.71|Sb Antimony 121.76|Te Tellurium 127.60|I Iodine 126.90|Xe Xenon 131.29|Cs Caesium 132.91|Ba Barium 137.33|La Lanthanum 138.91|Ce Cerium 140.12|Pr Praseodymium 140.91|Nd Neodymium 144.24|Pm Promethium [145]|Sm Samarium 150.36|Eu Europium 151.96|Gd Gadolinium 157.25|Tb Terbium 158.93|Dy Dysprosium 162.50|Ho Holmium 164.93|Er Erbium 167.26|Tm Thulium 168.93|Yb Ytterbium 173.05|Lu Lutetium 174.97|Hf Hafnium 178.49|Ta Tantalum 180.95|W Tungsten 183.84|Re Rhenium 186.21|Os Osmium 190.23|Ir Iridium 192.22|Pt Platinum 195.08|Au Gold 196.97|Hg Mercury 200.59|Tl Thallium 204.38|Pb Lead 207.2|Bi Bismuth 208.98|Po Polonium [209]|At Astatine [210]|Rn Radon [222]|Fr Francium [223]|Ra Radium [226]|Ac Actinium [227]|Th Thorium 232.04|Pa Protactinium 231.04|U Uranium 238.03|Np Neptunium [237]|Pu Plutonium [244]|Am Americium [243]|Cm Curium [247]|Bk Berkelium [247]|Cf Californium [251]|Es Einsteinium [252]|Fm Fermium [257]|Md Mendelevium [258]|No Nobelium [259]|Lr Lawrencium [266]|Rf Rutherfordium [267]|Db Dubnium [268]|Sg Seaborgium [269]|Bh Bohrium [270]|Hs Hassium [277]|Mt Meitnerium [278]|Ds Darmstadtium [281]|Rg Roentgenium [282]|Cn Copernicium [285]|Nh Nihonium [286]|Fl Flerovium [289]|Mc Moscovium [290]|Lv Livermorium [293]|Ts Tennessine [294]|Og Oganesson [294]`;

  const FAMILIES = {
    alkali: ["Alkali metal", "#f87171", [3, 11, 19, 37, 55, 87]],
    earth: ["Alkaline earth metal", "#fb923c", [4, 12, 20, 38, 56, 88]],
    transition: ["Transition metal", "#facc15", []],
    post: ["Post-transition metal", "#a3e635", [13, 31, 49, 50, 81, 82, 83, 84, 113, 114, 115, 116]],
    metalloid: ["Metalloid", "#2dd4bf", [5, 14, 32, 33, 51, 52]],
    nonmetal: ["Nonmetal", "#60a5fa", [1, 6, 7, 8, 15, 16, 34]],
    halogen: ["Halogen", "#818cf8", [9, 17, 35, 53, 85, 117]],
    noble: ["Noble gas", "#c084fc", [2, 10, 18, 36, 54, 86, 118]],
    lanthanide: ["Lanthanide", "#f472b6", []],
    actinide: ["Actinide", "#e879f9", []],
  };
  const GASES = [1, 2, 7, 8, 9, 10, 17, 18, 36, 54, 86];
  const LIQUIDS = [35, 80];

  function familyOf(z) {
    if (z >= 57 && z <= 71) return "lanthanide";
    if (z >= 89 && z <= 103) return "actinide";
    for (const [key, [, , list]] of Object.entries(FAMILIES)) if (list.includes(z)) return key;
    return "transition";
  }

  // Where each element sits: [row, column]. Rows 9 and 10 are the two rows
  // under the table (the lanthanides and actinides).
  function placeOf(z) {
    if (z === 1) return [1, 1];
    if (z === 2) return [1, 18];
    const starts = [[3, 2], [11, 3], [19, 4], [37, 5], [55, 6], [87, 7]];
    const [first, period] = starts.filter(([s]) => z >= s).at(-1);
    const n = z - first; // place within the period
    if (period <= 3) return [period, n < 2 ? n + 1 : n + 11];
    if (period <= 5) return [period, n + 1];
    if (n < 2) return [period, n + 1];
    if (n <= 16) return [period + 3, n + 1]; // La–Lu and Ac–Lr, under the table
    return [period, n - 13];
  }

  const ELEMENTS = DATA.split("|").map((entry, i) => {
    const [symbol, name, mass] = entry.split(" ");
    const z = i + 1;
    const [row, col] = placeOf(z);
    const period = row > 7 ? row - 3 : row;
    const group = row > 7 ? null : col;
    const block = row > 7 ? "f" : col <= 2 || z === 2 ? "s" : col >= 13 ? "p" : "d";
    const family = familyOf(z);
    const state = GASES.includes(z) ? "Gas" : LIQUIDS.includes(z) ? "Liquid" : z > 100 ? "Unknown (made in a lab, it lasts only moments)" : "Solid";
    return { z, symbol, name, mass, row, col, period, group, block, family, state };
  });

  // Electron shells, for the first 20 (as taught at school: 2, 8, 8, 2).
  function shells(z) {
    if (z > 20) return null;
    const out = [];
    let left = z;
    for (const size of [2, 8, 8, 2]) {
      if (left <= 0) break;
      out.push(Math.min(size, left));
      left -= size;
    }
    return out.join(", ");
  }

  const css = `
.pg-el { position: absolute; inset: 0; display: flex; flex-direction: column; min-height: 0; }
.pg-el-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 12px 16px; border-bottom: 1px solid var(--glass-line); }
.pg-el-search { width: 220px; height: 34px; padding: 0 12px; border: 1px solid var(--glass-line); border-radius: 10px; background: color-mix(in srgb, var(--bg) 55%, transparent); color: var(--fg); font: inherit; font-size: 13.5px; }
.pg-el-search:focus { border-color: var(--accent); outline: none; }
.pg-el-keys { display: flex; flex-wrap: wrap; gap: 4px; }
.pg-el-key { display: flex; align-items: center; gap: 5px; padding: 3px 8px; border: 1px solid transparent; border-radius: 99px; background: none; color: var(--muted); font: inherit; font-size: 11.5px; cursor: var(--cursor-click, pointer); }
.pg-el-key i { width: 9px; height: 9px; border-radius: 50%; background: var(--c); }
.pg-el-key:hover, .pg-el-key[aria-pressed="true"] { border-color: var(--glass-line); color: var(--fg); }
.pg-el-scroll { display: flex; flex: 1; min-height: 0; padding: 14px 16px 16px; overflow: auto; }
.pg-el-grid { position: relative; display: grid; grid-template-columns: repeat(18, minmax(38px, 1fr)); grid-template-rows: repeat(7, minmax(42px, 1fr)) 10px repeat(2, minmax(42px, 1fr)); flex: 1; gap: 3px; min-width: 700px; min-height: 440px; }
.pg-el-cell { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; min-height: 0; padding: 2px; border: 0; border-radius: 7px; background: color-mix(in srgb, var(--c) 22%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 45%, transparent); color: var(--fg); font: inherit; line-height: 1.05; cursor: var(--cursor-click, pointer); transition: transform 0.12s, opacity 0.2s, background 0.12s; }
.pg-el-cell:hover, .pg-el-cell:focus-visible { z-index: 1; background: color-mix(in srgb, var(--c) 45%, transparent); transform: scale(1.12); outline: none; }
.pg-el-cell.on { background: var(--c); color: #111; box-shadow: 0 0 0 2px var(--fg); }
.pg-el-cell.dim { opacity: 0.18; }
.pg-el-cell small { font-size: clamp(7px, 0.9cqi, 10px); opacity: 0.75; }
.pg-el-cell b { font-size: clamp(11px, 1.7cqi, 19px); }
.pg-el-cell span { max-width: 100%; overflow: hidden; font-size: clamp(6px, 0.75cqi, 9px); text-overflow: ellipsis; white-space: nowrap; opacity: 0.8; }
.pg-el-gap { display: grid; place-items: center; border-radius: 7px; color: var(--faint); font-size: clamp(7px, 0.8cqi, 10px); border: 1px dashed var(--glass-line); }
.pg-el-card { grid-row: 1 / 4; grid-column: 3 / 13; display: flex; align-items: center; gap: 16px; min-height: 0; margin: 0 6px 8px; padding: 8px 14px; overflow: auto; border-radius: 14px; background: color-mix(in srgb, var(--fg) 5%, transparent); }
.pg-el-big { display: grid; flex: none; place-items: center; width: clamp(60px, 8cqi, 96px); aspect-ratio: 1; border-radius: 14px; background: var(--c); color: #111; text-align: center; line-height: 1.05; }
.pg-el-big b { display: block; font-size: clamp(26px, 4cqi, 44px); }
.pg-el-big small { font-size: 12px; font-weight: 600; }
.pg-el-facts { flex: 1; min-width: 0; }
.pg-el-facts h3 { margin: 0 0 4px; font-size: clamp(16px, 2.2cqi, 22px); }
.pg-el-facts dl { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 4px 14px; margin: 0; font-size: 12.5px; }
.pg-el-facts dt { color: var(--muted); font-size: 11px; }
.pg-el-facts dd { margin: 0; font-weight: 600; }
.pg-el-hello { color: var(--muted); font-size: 14px; }
`;

  Programs.add({
    id: "elements",
    css,
    build(body, win, kit) {
      const { el } = kit;
      let chosen = null;
      let family = null;
      let query = "";

      const grid = el("div", { class: "pg-el-grid" });
      const card = el("div", { class: "pg-el-card", "aria-live": "polite" });
      const search = el("input", { class: "pg-el-search", type: "search", placeholder: "Find: name, symbol or number", "aria-label": "Find an element" });
      const keys = el("div", { class: "pg-el-keys", role: "group", "aria-label": "Families" });
      const cells = new Map();

      for (const element of ELEMENTS) {
        const [, color] = FAMILIES[element.family];
        const cell = el("button", {
          type: "button", class: "pg-el-cell", style: `grid-row: ${element.row}; grid-column: ${element.col}; --c: ${color}`,
          title: element.name, "aria-label": `${element.z} ${element.name}`,
          onclick: () => choose(element),
        }, el("small", {}, String(element.z)), el("b", {}, element.symbol), el("span", {}, element.name));
        cells.set(element.z, cell);
        grid.append(cell);
      }
      grid.append(
        el("div", { class: "pg-el-gap", style: "grid-row: 6; grid-column: 3" }, "57–71"),
        el("div", { class: "pg-el-gap", style: "grid-row: 7; grid-column: 3" }, "89–103"),
        card);

      function choose(element) {
        chosen = element;
        for (const [z, cell] of cells) cell.classList.toggle("on", z === element.z);
        const [familyName, color] = FAMILIES[element.family];
        const mass = element.mass.replace(/[[\]]/g, "");
        const synthetic = element.mass.startsWith("[");
        const facts = [
          ["Atomic number", String(element.z)],
          [synthetic ? "Mass number" : "Relative atomic mass", mass],
          ["Protons", String(element.z)],
          ["Neutrons (about)", String(Math.round(Number(mass)) - element.z)],
          ["Group", element.group ? String(element.group) : "None (f-block)"],
          ["Period", String(element.period)],
          ["Block", element.block],
          ["Family", familyName],
          ["At room temperature", element.state],
        ];
        const shellText = shells(element.z);
        if (shellText) facts.push(["Electron shells", shellText]);
        card.replaceChildren(
          el("div", { class: "pg-el-big", style: `--c: ${color}` }, el("div", {}, el("small", {}, String(element.z)), el("b", {}, element.symbol), el("small", {}, mass))),
          el("div", { class: "pg-el-facts" },
            el("h3", {}, element.name),
            el("dl", {}, ...facts.map(([term, value]) => el("div", {}, el("dt", {}, term), el("dd", {}, value))))));
      }

      function filter() {
        const words = query.toLowerCase();
        for (const element of ELEMENTS) {
          const match = (!family || element.family === family) &&
            (!words || element.name.toLowerCase().includes(words) || element.symbol.toLowerCase() === words || String(element.z) === words);
          cells.get(element.z).classList.toggle("dim", !match);
        }
        for (const button of keys.children) button.setAttribute("aria-pressed", String(button.dataset.family === family));
      }

      keys.replaceChildren(...Object.entries(FAMILIES).map(([key, [name, color]]) => {
        const button = el("button", { type: "button", class: "pg-el-key", style: `--c: ${color}`, onclick: () => {
          family = family === key ? null : key;
          filter();
        } }, el("i"), name);
        button.dataset.family = key;
        return button;
      }));
      search.addEventListener("input", () => {
        query = search.value.trim();
        filter();
        // An exact symbol or number picks that element.
        const exact = ELEMENTS.find((e) => e.symbol.toLowerCase() === query.toLowerCase() || String(e.z) === query || e.name.toLowerCase() === query.toLowerCase());
        if (exact) choose(exact);
      });

      card.append(el("p", { class: "pg-el-hello" }, "Click an element to learn about it. Click a family above to light it up."));
      body.append(el("div", { class: "pg-el" },
        el("div", { class: "pg-el-bar" }, search, keys),
        el("div", { class: "pg-el-scroll" }, grid)));
    },
  });
})();
