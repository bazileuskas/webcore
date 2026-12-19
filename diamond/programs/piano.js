// Piano, a Shop program: two octaves you play with the mouse, a touch screen
// or the computer keyboard, four sounds, and recording. Sound is made in the
// browser (Web Audio). It lives only in the page.
(() => {
  const NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
  const WHITE = [0, 2, 4, 5, 7, 9, 11];
  // Keyboard keys (by position, so it works on any layout): the bottom row is
  // the lower octave, the top row the higher one, like a music tracker.
  const KEY_TO_STEP = {
    KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11, Comma: 12,
    KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24,
  };
  const STEP_LABEL = {};
  for (const [code, step] of Object.entries(KEY_TO_STEP)) {
    if (step === 12 && code === "Comma") continue;
    STEP_LABEL[step] = code.replace(/^Key|^Digit/, "");
  }
  const SOUNDS = [["piano", "Piano"], ["organ", "Organ"], ["chip", "8-bit"], ["bell", "Bell"]];

  const css = `
.pg-piano { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 14px; padding: 16px 18px 18px; }
.pg-piano-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }
.pg-piano-label { color: var(--muted); font-size: 12.5px; }
.pg-piano-octave { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 13px; }
.pg-piano-octave button, .pg-piano-rec { min-width: 30px; height: 30px; padding: 0 10px; border: 1px solid var(--glass-line); border-radius: 9px; background: color-mix(in srgb, var(--fg) 5%, transparent); color: var(--fg); font: inherit; font-size: 13px; cursor: var(--cursor-click, pointer); }
.pg-piano-octave button:hover, .pg-piano-rec:hover:not(:disabled) { background: color-mix(in srgb, var(--fg) 11%, transparent); }
.pg-piano-rec:disabled { opacity: 0.4; cursor: default; }
.pg-piano-rec.on { border-color: transparent; background: #ef4444; color: #fff; }
.pg-piano-vol { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 12.5px; }
.pg-piano-vol input { width: 90px; accent-color: var(--accent); }
.pg-piano-check { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 12.5px; }
.pg-piano-check input { accent-color: var(--accent); }
.pg-piano-now { min-height: 22px; font-size: 15px; font-weight: 600; letter-spacing: 0.02em; }
.pg-piano-now span { color: var(--muted); font-weight: 400; }
.pg-piano-keys { position: relative; display: flex; flex: 1; min-height: 120px; max-height: 300px; user-select: none; touch-action: none; }
.pg-piano-white { position: relative; flex: 1; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 2px; padding-bottom: 10px; border: 1px solid #c9ccd3; border-top: 0; border-radius: 0 0 9px 9px; background: linear-gradient(#fff, #f1f2f5); color: #6b7280; font-size: 11px; cursor: var(--cursor-click, pointer); transition: background 0.06s; }
.pg-piano-white + .pg-piano-white { margin-left: -1px; }
.pg-piano-white.down { background: linear-gradient(#e0e7ff, color-mix(in srgb, var(--accent) 45%, #fff)); }
.pg-piano-white b { color: #374151; font-size: 12px; }
.pg-piano-black { position: absolute; top: 0; z-index: 1; display: flex; align-items: flex-end; justify-content: center; height: 60%; padding-bottom: 7px; border-radius: 0 0 6px 6px; background: linear-gradient(#374151, #111827); box-shadow: 0 3px 6px rgb(0 0 0 / 0.4); color: #9ca3af; font-size: 10px; cursor: var(--cursor-click, pointer); }
.pg-piano-black.down { background: linear-gradient(#4b5563, var(--accent)); }
.pg-piano-tip { margin: 0; color: var(--faint); font-size: 12px; }
@container (max-width: 560px) { .pg-piano-white b, .pg-piano-white span, .pg-piano-black { font-size: 0; } }
`;

  const nameOf = (midi) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
  const freqOf = (midi) => 440 * 2 ** ((midi - 69) / 12);

  Programs.add({
    id: "piano",
    css,
    build(body, win, kit) {
      const { el } = kit;
      let audio = null;
      let master = null;
      let sound = "piano";
      let volume = 0.7;
      let sustain = false;
      let base = 60; // C4
      const playing = new Map(); // midi → voice
      const keyEls = new Map(); // step → element
      const held = new Set(); // keyboard codes held down

      function startAudio() {
        if (!audio) {
          audio = new AudioContext();
          const squash = audio.createDynamicsCompressor();
          master = audio.createGain();
          master.gain.value = volume;
          master.connect(squash).connect(audio.destination);
        }
        if (audio.state === "suspended") audio.resume();
      }

      function voice(midi) {
        const now = audio.currentTime;
        const f = freqOf(midi);
        const out = audio.createGain();
        out.connect(master);
        const oscs = [];
        const osc = (type, freq, level) => {
          const o = audio.createOscillator();
          const g = audio.createGain();
          o.type = type;
          o.frequency.value = freq;
          g.gain.value = level;
          o.connect(g).connect(out);
          o.start(now);
          oscs.push(o);
        };
        let release = 0.3;
        out.gain.setValueAtTime(0.0001, now);
        if (sound === "piano") {
          osc("triangle", f, 0.6);
          osc("sine", f * 2, 0.18);
          osc("sine", f * 3, 0.05);
          out.gain.exponentialRampToValueAtTime(0.5, now + 0.008);
          out.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
          release = 0.25;
        } else if (sound === "organ") {
          osc("sine", f, 0.5);
          osc("sine", f * 2, 0.25);
          osc("sine", f * 3, 0.12);
          osc("sine", f * 4, 0.06);
          out.gain.exponentialRampToValueAtTime(0.35, now + 0.03);
          release = 0.08;
        } else if (sound === "chip") {
          osc("square", f, 0.18);
          out.gain.exponentialRampToValueAtTime(0.4, now + 0.005);
          release = 0.04;
        } else {
          osc("sine", f, 0.5);
          osc("sine", f * 2.76, 0.18);
          osc("sine", f * 5.4, 0.07);
          out.gain.exponentialRampToValueAtTime(0.5, now + 0.004);
          out.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);
          release = 1.2;
        }
        return {
          stop() {
            const t = audio.currentTime;
            out.gain.cancelScheduledValues(t);
            out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), t);
            out.gain.exponentialRampToValueAtTime(0.0001, t + release);
            for (const o of oscs) o.stop(t + release + 0.05);
          },
        };
      }

      /* Playing */

      let recording = null; // { start, notes: [{ midi, at, len }] }
      let tune = [];
      const open = new Map(); // midi → recorded note still held

      function noteOn(step, fromTune = false) {
        const midi = base + step;
        startAudio();
        if (playing.has(midi)) playing.get(midi).stop();
        playing.set(midi, voice(midi));
        keyEls.get(step)?.classList.add("down");
        if (recording && !fromTune) {
          const note = { midi, at: performance.now() - recording.start, len: 0.25 };
          recording.notes.push(note);
          open.set(midi, note);
        }
        showNow();
      }

      function noteOff(step) {
        const midi = base + step;
        keyEls.get(step)?.classList.remove("down");
        const note = open.get(midi);
        if (note) {
          note.len = Math.max(60, performance.now() - recording.start - note.at);
          open.delete(midi);
        }
        if (!sustain && playing.has(midi)) {
          playing.get(midi).stop();
          playing.delete(midi);
        }
        showNow();
      }

      function stopAll() {
        for (const v of playing.values()) v.stop();
        playing.clear();
        for (const key of keyEls.values()) key.classList.remove("down");
        showNow();
      }

      const now = el("div", { class: "pg-piano-now", "aria-live": "polite" });
      function showNow() {
        const notes = [...keyEls.entries()].filter(([, key]) => key.classList.contains("down")).map(([step]) => nameOf(base + step));
        now.replaceChildren(notes.length ? notes.join("  ") : el("span", {}, "Play a key…"));
      }

      /* Recording and playing back */

      const recButton = el("button", { type: "button", class: "pg-piano-rec" }, "● Record");
      const playButton = el("button", { type: "button", class: "pg-piano-rec", disabled: true }, "▶ Play");
      let playTimers = [];

      function stopTune() {
        for (const t of playTimers) clearTimeout(t);
        playTimers = [];
        stopAll();
        playButton.textContent = "▶ Play";
      }

      recButton.addEventListener("click", () => {
        if (recording) {
          tune = recording.notes.map((note) => ({ ...note, step: note.midi - base }));
          recording = null;
          open.clear();
          recButton.classList.remove("on");
          recButton.textContent = "● Record";
          playButton.disabled = !tune.length;
          kit.showMessage(tune.length ? `Recorded ${tune.length} notes. Press Play to hear it.` : "Nothing was played, so nothing was recorded.");
        } else {
          stopTune();
          recording = { start: performance.now(), notes: [] };
          recButton.classList.add("on");
          recButton.textContent = "■ Stop";
          playButton.disabled = true;
        }
      });

      playButton.addEventListener("click", () => {
        if (playTimers.length) return stopTune();
        startAudio();
        playButton.textContent = "■ Stop";
        const first = tune[0]?.at ?? 0;
        for (const note of tune) {
          const step = note.midi - base;
          playTimers.push(setTimeout(() => noteOn(step, true), note.at - first));
          playTimers.push(setTimeout(() => noteOff(step), note.at - first + note.len));
        }
        const end = Math.max(...tune.map((n) => n.at - first + n.len)) + 400;
        playTimers.push(setTimeout(stopTune, end));
      });

      /* The keys */

      const keys = el("div", { class: "pg-piano-keys", role: "group", "aria-label": "Piano keys" });
      function drawKeys() {
        keyEls.clear();
        keys.replaceChildren();
        const whites = [];
        for (let step = 0; step <= 24; step++) if (WHITE.includes(step % 12)) whites.push(step);
        const width = 100 / whites.length;
        for (const step of whites) {
          const key = el("div", { class: "pg-piano-white", "data-step": step },
            el("b", {}, STEP_LABEL[step] ?? ""), el("span", {}, nameOf(base + step)));
          keys.append(key);
          keyEls.set(step, key);
        }
        for (let step = 0; step < 24; step++) {
          if (WHITE.includes(step % 12)) continue;
          const left = whites.indexOf(step - 1) + 1;
          const key = el("div", { class: "pg-piano-black", "data-step": step, style: `left: calc(${left * width}% - ${width * 0.32}%); width: ${width * 0.64}%` }, STEP_LABEL[step] ?? "");
          keys.append(key);
          keyEls.set(step, key);
        }
      }

      // Mouse and touch: slide across keys to play them.
      const pointers = new Map(); // pointerId → step
      const stepAt = (e) => {
        const target = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-step]");
        return target && keys.contains(target) ? Number(target.dataset.step) : null;
      };
      keys.addEventListener("pointerdown", (e) => {
        const step = stepAt(e);
        if (step === null) return;
        e.preventDefault();
        try { keys.setPointerCapture(e.pointerId); } catch {}
        pointers.set(e.pointerId, step);
        noteOn(step);
      });
      keys.addEventListener("pointermove", (e) => {
        if (!pointers.has(e.pointerId)) return;
        const step = stepAt(e);
        const old = pointers.get(e.pointerId);
        if (step === old) return;
        if (old !== null) noteOff(old);
        pointers.set(e.pointerId, step);
        if (step !== null) noteOn(step);
      });
      const lift = (e) => {
        if (!pointers.has(e.pointerId)) return;
        const step = pointers.get(e.pointerId);
        pointers.delete(e.pointerId);
        if (step !== null) noteOff(step);
      };
      keys.addEventListener("pointerup", lift);
      keys.addEventListener("pointercancel", lift);

      // The computer keyboard, when this window is in front.
      const onDown = (e) => {
        if (!win.el.classList.contains("active") || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
        const step = KEY_TO_STEP[e.code];
        if (step === undefined) return;
        e.preventDefault();
        if (held.has(e.code)) return;
        held.add(e.code);
        noteOn(step);
      };
      const onUp = (e) => {
        if (!held.has(e.code)) return;
        held.delete(e.code);
        noteOff(KEY_TO_STEP[e.code]);
      };
      const onBlur = () => {
        held.clear();
        stopAll();
      };
      document.addEventListener("keydown", onDown);
      document.addEventListener("keyup", onUp);
      addEventListener("blur", onBlur);

      /* Settings */

      const soundPick = el("div", { class: "seg", role: "radiogroup", "aria-label": "Sound" });
      const drawSounds = () => soundPick.replaceChildren(...SOUNDS.map(([key, name]) => el("button", {
        type: "button", role: "radio", "aria-checked": String(sound === key),
        onclick: () => { sound = key; drawSounds(); },
      }, name)));
      drawSounds();

      const octaveName = el("span");
      const showOctave = () => { octaveName.textContent = `${nameOf(base)} – ${nameOf(base + 24)}`; };
      const shift = (by) => {
        const next = base + by;
        if (next < 24 || next > 84) return;
        stopTune();
        base = next;
        drawKeys();
        showOctave();
        showNow();
      };
      const vol = el("input", { type: "range", min: "0", max: "100", value: String(volume * 100), "aria-label": "Volume" });
      vol.addEventListener("input", () => {
        volume = Number(vol.value) / 100;
        if (master) master.gain.value = volume;
      });
      const pedal = el("input", { type: "checkbox" });
      pedal.addEventListener("change", () => {
        sustain = pedal.checked;
        if (!sustain) {
          for (const [midi, v] of playing) {
            if (!keyEls.get(midi - base)?.classList.contains("down")) {
              v.stop();
              playing.delete(midi);
            }
          }
        }
      });

      body.append(el("div", { class: "pg-piano" },
        el("div", { class: "pg-piano-bar" },
          soundPick,
          el("div", { class: "pg-piano-octave" },
            el("button", { type: "button", "aria-label": "Lower", title: "Lower", onclick: () => shift(-12) }, "−"),
            octaveName,
            el("button", { type: "button", "aria-label": "Higher", title: "Higher", onclick: () => shift(12) }, "+")),
          el("label", { class: "pg-piano-vol" }, "Volume", vol),
          el("label", { class: "pg-piano-check", title: "Notes ring on after you let go" }, pedal, "Sustain"),
          recButton, playButton),
        now,
        keys,
        el("p", { class: "pg-piano-tip" }, "Play with the keyboard too: Z to M (with S, D, G, H, J for the black keys) and Q to I (with 2, 3, 5, 6, 7).")));
      drawKeys();
      showOctave();
      showNow();

      win.cleanup.push(() => {
        stopTune();
        document.removeEventListener("keydown", onDown);
        document.removeEventListener("keyup", onUp);
        removeEventListener("blur", onBlur);
        audio?.close();
      });
    },
  });
})();
