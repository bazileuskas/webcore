// Typing Test, a Shop program: type the words as fast as you can for 15, 30
// or 60 seconds, then see your words per minute and accuracy. It lives only
// in the page, so your best score goes when you refresh.
(() => {
  const WORDS = `the of and to in is you that it he was for on are as with his they at be this have from or one had by word but not what all were we when your can said there use an each which she do how their if will up other about out many then them these so some her would make like him into time has look two more write go see number no way could people my than first water been call who oil its now find long down day did get come made may part over new sound take only little work know place year live me back give most very after thing our just name good sentence man think say great where help through much before line right too mean old any same tell boy follow came want show also around form three small set put end does another well large must big even such because turn here why ask went men read need land different home us move try kind hand picture again change off play spell air away animal house point page letter mother answer found study still learn should world high every near add food between own below country plant last school father keep tree never start city earth eye light thought head under story saw left few while along might close something seem next hard open example begin life always those both paper together got group often run important until children side feet car mile night walk white sea began grow took river four carry state once book hear stop without second later miss idea enough eat face watch far really almost let above girl sometimes mountain cut young talk soon list song being leave family`.split(/\s+/);
  const LENGTHS = [15, 30, 60];

  const css = `
.pg-type { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; gap: 18px; padding: 26px 28px; overflow-y: auto; }
.pg-type-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 12px 18px; }
.pg-type-best { color: var(--muted); font-size: 13px; }
.pg-type-clock { font-size: 40px; font-weight: 300; font-variant-numeric: tabular-nums; color: var(--accent-2); line-height: 1; }
.pg-type-words { position: relative; width: min(100%, 760px); height: calc(3 * 2.2em); overflow: hidden; font-size: 23px; line-height: 2.2em; color: var(--faint); }
.pg-type-inner { display: flex; flex-wrap: wrap; column-gap: 0.55em; transition: transform 0.2s; }
.pg-type-word { border-radius: 6px; }
.pg-type-word.now { color: var(--fg); background: color-mix(in srgb, var(--fg) 9%, transparent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--fg) 9%, transparent); }
.pg-type-word.now.wrong { background: color-mix(in srgb, #ef4444 22%, transparent); box-shadow: 0 0 0 4px color-mix(in srgb, #ef4444 22%, transparent); }
.pg-type-word.right { color: color-mix(in srgb, #22c55e 80%, var(--fg)); }
.pg-type-word.missed { color: #ef4444; text-decoration: line-through; text-decoration-thickness: 1.5px; }
.pg-type-input { width: min(100%, 420px); height: 52px; padding: 0 18px; border: 1px solid var(--glass-line); border-radius: 14px; background: color-mix(in srgb, var(--bg) 55%, transparent); color: var(--fg); font: inherit; font-size: 20px; text-align: center; }
.pg-type-input:focus { border-color: var(--accent); outline: none; box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 20%, transparent); }
.pg-type-hint { margin: 0; color: var(--faint); font-size: 13px; }
.pg-type-result { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; }
.pg-type-wpm { font-size: 64px; font-weight: 650; line-height: 1; letter-spacing: -0.03em; }
.pg-type-wpm small { margin-left: 6px; color: var(--muted); font-size: 18px; font-weight: 400; letter-spacing: 0; }
.pg-type-stats { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 22px; margin: 6px 0 14px; color: var(--muted); font-size: 14px; }
.pg-type-stats b { color: var(--fg); }
.pg-type-new { color: #22c55e; font-weight: 600; }
`;

  // A fair random pick (crypto, so no patterns).
  const pick = (list) => list[crypto.getRandomValues(new Uint32Array(1))[0] % list.length];

  Programs.add({
    id: "typing",
    css,
    build(body, win, kit) {
      const { el } = kit;
      let seconds = 30;
      let best = 0;
      let words = [];
      let index = 0;
      let results = [];
      let startedAt = 0;
      let timer = 0;

      const root = el("div", { class: "pg-type" });
      body.append(root);

      const lengthPick = el("div", { class: "seg", role: "radiogroup", "aria-label": "How long" });
      const bestNote = el("span", { class: "pg-type-best" });
      const clock = el("div", { class: "pg-type-clock", "aria-live": "off" });
      const inner = el("div", { class: "pg-type-inner" });
      const box = el("div", { class: "pg-type-words", "aria-hidden": "true" }, inner);
      const input = el("input", { class: "pg-type-input", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-label": "Type the words here" });
      const hint = el("p", { class: "pg-type-hint" }, "Start typing to start the clock. Press Space after each word. Esc starts again.");

      function drawLengths() {
        lengthPick.replaceChildren(...LENGTHS.map((s) => el("button", {
          type: "button", role: "radio", "aria-checked": String(seconds === s),
          onclick: () => { seconds = s; drawLengths(); reset(); },
        }, `${s} seconds`)));
      }

      function reset() {
        clearInterval(timer);
        timer = 0;
        startedAt = 0;
        index = 0;
        results = [];
        words = Array.from({ length: 320 }, () => pick(WORDS));
        inner.replaceChildren(...words.map((word) => el("span", { class: "pg-type-word" }, word)));
        inner.style.transform = "";
        clock.textContent = String(seconds);
        bestNote.textContent = best ? `Best this visit: ${best} wpm` : "";
        input.value = "";
        input.disabled = false;
        root.replaceChildren(el("div", { class: "pg-type-bar" }, lengthPick, bestNote), clock, box, input, hint);
        mark();
        input.focus();
      }

      // Highlights the word being typed, and keeps its line in view.
      function mark() {
        const current = inner.children[index];
        if (!current) return;
        current.classList.add("now");
        current.classList.toggle("wrong", !words[index].startsWith(input.value.trim()));
        const lineHeight = current.offsetHeight ? parseFloat(getComputedStyle(box).lineHeight) : 0;
        const top = current.offsetTop;
        if (lineHeight) inner.style.transform = `translateY(-${Math.max(0, top - lineHeight)}px)`;
      }

      function tick() {
        const left = Math.max(0, seconds - (performance.now() - startedAt) / 1000);
        clock.textContent = String(Math.ceil(left));
        if (left <= 0) finish();
      }

      function finish() {
        clearInterval(timer);
        timer = 0;
        input.disabled = true;
        const right = results.filter((r) => r.ok);
        // Words per minute: correct characters (and the spaces after them) ÷ 5.
        const chars = right.reduce((sum, r) => sum + r.word.length + 1, 0);
        const wpm = Math.round(chars / 5 / (seconds / 60));
        const accuracy = results.length ? Math.round((right.length / results.length) * 100) : 0;
        const record = wpm > best;
        if (record) best = wpm;
        root.replaceChildren(
          el("div", { class: "pg-type-bar" }, lengthPick),
          el("div", { class: "pg-type-result", role: "status" },
            el("div", { class: "pg-type-wpm" }, String(wpm), el("small", {}, "words per minute")),
            record && wpm ? el("span", { class: "pg-type-new" }, "Your best this visit!") : el("span", { class: "pg-type-best" }, best ? `Best this visit: ${best} wpm` : ""),
            el("div", { class: "pg-type-stats" },
              el("span", {}, "Accuracy ", el("b", {}, `${accuracy}%`)),
              el("span", {}, "Right ", el("b", {}, String(right.length))),
              el("span", {}, "Wrong ", el("b", {}, String(results.length - right.length)))),
            el("button", { type: "button", class: "btn", onclick: reset }, "Try again")));
        root.querySelector(".btn").focus();
      }

      input.addEventListener("input", () => {
        if (!startedAt && input.value.trim()) {
          startedAt = performance.now();
          timer = setInterval(tick, 100);
        }
        // Space (or pasting several words) moves on to the next word.
        if (/\s/.test(input.value)) {
          const typed = input.value.split(/\s+/).filter(Boolean);
          input.value = "";
          for (const word of typed) {
            if (index >= words.length) break;
            const ok = word === words[index];
            results.push({ word: words[index], ok });
            inner.children[index].classList.remove("now", "wrong");
            inner.children[index].classList.add(ok ? "right" : "missed");
            index++;
          }
        }
        mark();
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          reset();
        }
      });

      drawLengths();
      reset();
      win.cleanup.push(() => clearInterval(timer));
    },
  });
})();
