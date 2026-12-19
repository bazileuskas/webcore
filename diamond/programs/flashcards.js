// Flashcards, a Shop program: make a deck (or paste a list), then study it:
// flip each card and say whether you knew it, and go over the ones you
// didn't. The cards live only in the page, so "Copy as text" keeps them.
(() => {
  const EXAMPLE = [
    ["France", "Paris"], ["Spain", "Madrid"], ["Japan", "Tokyo"], ["Italy", "Rome"], ["Germany", "Berlin"],
    ["Egypt", "Cairo"], ["Brazil", "Brasília"], ["Canada", "Ottawa"], ["Australia", "Canberra"], ["India", "New Delhi"],
  ];

  const css = `
.pg-cards { position: absolute; inset: 0; display: flex; flex-direction: column; min-height: 0; }
.pg-cards-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 16px 20px 12px; border-bottom: 1px solid var(--glass-line); }
.pg-cards-title { flex: 1 1 200px; min-width: 0; padding: 4px 0; border: 0; background: none; color: var(--fg); font: inherit; font-size: 19px; font-weight: 650; }
.pg-cards-title:focus { outline: none; box-shadow: 0 2px 0 var(--accent); }
.pg-cards-body { flex: 1; min-height: 0; padding: 14px 20px 20px; overflow-y: auto; }
.pg-cards-note { margin: 0 0 12px; color: var(--faint); font-size: 12.5px; }
.pg-cards-list { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; counter-reset: card; }
.pg-cards-row { display: grid; grid-template-columns: 28px 1fr 1fr 32px; align-items: center; gap: 8px; counter-increment: card; }
.pg-cards-row::before { content: counter(card); color: var(--faint); font-size: 12px; text-align: right; }
.pg-cards-row input, .pg-cards-paste textarea { width: 100%; min-width: 0; padding: 9px 11px; border: 1px solid var(--glass-line); border-radius: 10px; background: color-mix(in srgb, var(--bg) 55%, transparent); color: var(--fg); font: inherit; font-size: 14px; }
.pg-cards-row input:focus, .pg-cards-paste textarea:focus { border-color: var(--accent); outline: none; }
.pg-cards-del { display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 8px; background: none; color: var(--muted); font-size: 18px; cursor: var(--cursor-click, pointer); }
.pg-cards-del:hover { background: color-mix(in srgb, #ef4444 15%, transparent); color: #ef4444; }
.pg-cards-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.pg-cards-paste { margin-top: 16px; font-size: 13.5px; }
.pg-cards-paste summary { color: var(--muted); cursor: var(--cursor-click, pointer); }
.pg-cards-paste p { margin: 8px 0; color: var(--faint); font-size: 12.5px; }
.pg-cards-paste textarea { min-height: 110px; resize: vertical; }
.pg-cards-study { display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 10px 0; }
.pg-cards-progress { width: min(100%, 520px); height: 6px; border-radius: 9px; background: color-mix(in srgb, var(--fg) 10%, transparent); overflow: hidden; }
.pg-cards-progress span { display: block; height: 100%; background: var(--accent); transition: width 0.3s; }
.pg-cards-count { color: var(--muted); font-size: 13px; }
.pg-cards-mix { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 13px; }
.pg-cards-mix input { accent-color: var(--accent); }
.pg-cards-card { position: relative; width: min(100%, 520px); aspect-ratio: 5 / 3; perspective: 1200px; cursor: var(--cursor-click, pointer); }
.pg-cards-flip { position: absolute; inset: 0; transform-style: preserve-3d; transition: transform 0.45s cubic-bezier(.2,.8,.2,1); }
.pg-cards-card.flipped .pg-cards-flip { transform: rotateY(180deg); }
.pg-cards-face { position: absolute; inset: 0; display: grid; place-items: center; padding: 24px; border-radius: 22px; backface-visibility: hidden; background: var(--glass-strong, var(--bg)); box-shadow: 0 0 0 1px var(--glass-line), 0 22px 50px -24px rgb(0 0 0 / 0.7); font-size: clamp(20px, 4.5cqi, 34px); font-weight: 600; text-align: center; overflow-wrap: anywhere; }
.pg-cards-face.back { transform: rotateY(180deg); background: color-mix(in srgb, var(--accent) 16%, var(--glass-strong, var(--bg))); }
.pg-cards-face small { position: absolute; top: 14px; left: 18px; color: var(--faint); font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
.pg-cards-answer { display: flex; gap: 10px; }
.pg-cards-answer .btn { min-width: 130px; }
.pg-cards-again { background: #ef4444 !important; box-shadow: 0 8px 22px -10px #ef4444 !important; }
.pg-cards-got { background: #16a34a !important; box-shadow: 0 8px 22px -10px #16a34a !important; }
.pg-cards-tip { margin: 0; color: var(--faint); font-size: 12px; }
.pg-cards-done { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 30px 0; text-align: center; }
.pg-cards-done h3 { margin: 0; font-size: 26px; }
.pg-cards-done p { margin: 0 0 12px; color: var(--muted); }
.pg-cards-done div { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
`;

  // Reads "front - back" lines (also with a tab, colon, comma or equals sign).
  function readList(text) {
    return text.split(/\r?\n/).map((line) => {
      const match = line.match(/^(.+?)\s*(?:\t|\s[-–—]\s|:\s|=|,\s)\s*(.+)$/);
      return match ? [match[1].trim(), match[2].trim()] : null;
    }).filter(Boolean);
  }

  const shuffled = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  Programs.add({
    id: "flashcards",
    css,
    build(body, win, kit) {
      const { el } = kit;
      let title = "Capital cities";
      let cards = EXAMPLE.map(([front, back]) => ({ front, back }));
      let mix = true;
      let backFirst = false;
      let study = null; // { queue, index, known, missed }

      const root = el("div", { class: "pg-cards" });
      body.append(root);
      const usable = () => cards.filter((card) => card.front.trim() && card.back.trim());

      /* Making the deck */

      function editScreen() {
        study = null;
        const titleInput = el("input", { class: "pg-cards-title", value: title, maxlength: "80", "aria-label": "Deck name" });
        titleInput.addEventListener("input", () => { title = titleInput.value; });
        const studyButton = el("button", { type: "button", class: "btn small", onclick: startStudy }, "Study");
        const list = el("ol", { class: "pg-cards-list" });
        const updateStudy = () => { studyButton.disabled = !usable().length; };

        function row(card) {
          const front = el("input", { value: card.front, placeholder: "Front (the question)", maxlength: "300", "aria-label": "Front" });
          const back = el("input", { value: card.back, placeholder: "Back (the answer)", maxlength: "300", "aria-label": "Back" });
          front.addEventListener("input", () => { card.front = front.value; updateStudy(); });
          back.addEventListener("input", () => { card.back = back.value; updateStudy(); });
          back.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && card === cards.at(-1)) addCard();
          });
          const item = el("li", { class: "pg-cards-row" }, front, back,
            el("button", { type: "button", class: "pg-cards-del", title: "Delete card", "aria-label": "Delete card", onclick: () => {
              cards = cards.filter((other) => other !== card);
              item.remove();
              updateStudy();
            } }, "×"));
          return item;
        }

        function addCard() {
          const card = { front: "", back: "" };
          cards.push(card);
          const item = row(card);
          list.append(item);
          item.querySelector("input").focus();
          updateStudy();
        }

        const paste = el("textarea", { placeholder: "photosynthesis - how plants make food from light\nmitochondria - where the cell makes energy" });
        list.replaceChildren(...cards.map(row));
        root.replaceChildren(
          el("header", { class: "pg-cards-head" }, titleInput, studyButton),
          el("div", { class: "pg-cards-body" },
            el("p", { class: "pg-cards-note" }, "Cards go when you refresh the page. To keep them, use Copy as text, and paste them back in later."),
            list,
            el("div", { class: "pg-cards-actions" },
              el("button", { type: "button", class: "btn ghost small", onclick: addCard }, "+ Add card"),
              el("button", { type: "button", class: "btn ghost small", onclick: async () => {
                const text = usable().map((card) => `${card.front} - ${card.back}`).join("\n");
                try {
                  await navigator.clipboard.writeText(text);
                  kit.showMessage("Copied! Paste it into a note to keep your cards.");
                } catch {
                  kit.showMessage("This browser won't copy. Select the cards and copy them yourself.");
                }
              } }, "Copy as text"),
              el("button", { type: "button", class: "btn ghost small", onclick: () => {
                if (cards.length && !confirm("Delete all the cards?")) return;
                cards = [];
                title = "My cards";
                editScreen();
                addCard();
              } }, "New deck")),
            el("details", { class: "pg-cards-paste" },
              el("summary", {}, "Paste a list"),
              el("p", {}, "One card per line: the front, a dash, then the back. Tabs (from a spreadsheet), colons and equals signs work too."),
              paste,
              el("div", { class: "pg-cards-actions" },
                el("button", { type: "button", class: "btn small", onclick: () => {
                  const found = readList(paste.value);
                  if (!found.length) return kit.showMessage("No cards found. Put a dash between the front and the back.");
                  cards = [...usable(), ...found.map(([front, back]) => ({ front, back }))];
                  kit.showMessage(`Added ${found.length} ${found.length === 1 ? "card" : "cards"}.`);
                  editScreen();
                } }, "Add these")))));
        updateStudy();
      }

      /* Studying */

      function startStudy(only) {
        const deck = Array.isArray(only) ? only : usable();
        if (!deck.length) return;
        study = { queue: mix ? shuffled(deck) : [...deck], index: 0, known: [], missed: [] };
        studyScreen();
      }

      function studyScreen() {
        const { queue, index } = study;
        if (index >= queue.length) return doneScreen();
        const card = queue[index];
        const [front, back] = backFirst ? [card.back, card.front] : [card.front, card.back];
        const box = el("div", { class: "pg-cards-card", role: "button", tabindex: "0", "aria-label": "Flip the card" },
          el("div", { class: "pg-cards-flip" },
            el("div", { class: "pg-cards-face" }, el("small", {}, "Question"), front),
            el("div", { class: "pg-cards-face back" }, el("small", {}, "Answer"), back)));
        const answer = el("div", { class: "pg-cards-answer", hidden: true },
          el("button", { type: "button", class: "btn pg-cards-again", onclick: () => next(false) }, "Again"),
          el("button", { type: "button", class: "btn pg-cards-got", onclick: () => next(true) }, "Got it"));
        const flip = () => {
          box.classList.toggle("flipped");
          answer.hidden = false;
        };
        box.addEventListener("click", flip);
        box.addEventListener("keydown", (e) => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            flip();
          }
        });

        const order = el("div", { class: "seg", role: "radiogroup", "aria-label": "Show first" },
          ...[[false, "Front first"], [true, "Back first"]].map(([value, text]) => el("button", {
            type: "button", role: "radio", "aria-checked": String(backFirst === value),
            onclick: () => { backFirst = value; studyScreen(); },
          }, text)));
        const mixBox = el("input", { type: "checkbox" });
        mixBox.checked = mix;
        mixBox.addEventListener("change", () => { mix = mixBox.checked; });

        root.replaceChildren(
          el("header", { class: "pg-cards-head" },
            el("strong", { class: "pg-cards-title" }, title || "Flashcards"),
            order,
            el("label", { class: "pg-cards-mix", title: "Shuffle the next time you start" }, mixBox, "Shuffle"),
            el("button", { type: "button", class: "btn ghost small", onclick: editScreen }, "Edit cards")),
          el("div", { class: "pg-cards-body" },
            el("div", { class: "pg-cards-study" },
              el("div", { class: "pg-cards-progress" }, el("span", { style: `width: ${(index / queue.length) * 100}%` })),
              el("span", { class: "pg-cards-count" }, `Card ${index + 1} of ${queue.length}`),
              box,
              answer,
              el("p", { class: "pg-cards-tip" }, "Click the card (or press Space) to flip it. Then press 1 for Again, 2 for Got it."))));
        box.focus();
      }

      function next(knew) {
        const card = study.queue[study.index];
        (knew ? study.known : study.missed).push(card);
        study.index++;
        studyScreen();
      }

      function doneScreen() {
        const { known, missed } = study;
        const total = known.length + missed.length;
        root.replaceChildren(
          el("header", { class: "pg-cards-head" }, el("strong", { class: "pg-cards-title" }, title || "Flashcards")),
          el("div", { class: "pg-cards-body" },
            el("div", { class: "pg-cards-done", role: "status" },
              el("h3", {}, missed.length ? "Nice work!" : "All of them!"),
              el("p", {}, `You knew ${known.length} of ${total}.`),
              el("div", {},
                missed.length ? el("button", { type: "button", class: "btn", onclick: () => startStudy(missed) }, `Study the ${missed.length} I missed`) : "",
                el("button", { type: "button", class: missed.length ? "btn ghost" : "btn", onclick: () => startStudy() }, "Start over"),
                el("button", { type: "button", class: "btn ghost", onclick: editScreen }, "Edit cards")))));
        study = null;
      }

      // 1 and 2 answer, when this window is in front.
      const onKey = (e) => {
        if (!study || !win.el.classList.contains("active") || e.target.closest?.("input, textarea")) return;
        const answer = root.querySelector(".pg-cards-answer");
        if (!answer || answer.hidden) return;
        if (e.key === "1") next(false);
        if (e.key === "2") next(true);
      };
      document.addEventListener("keydown", onKey);
      win.cleanup.push(() => document.removeEventListener("keydown", onKey));

      editScreen();
    },
  });
})();
