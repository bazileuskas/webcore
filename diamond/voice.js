"use strict";

// Voice typing for Diamond apps: a microphone button next to a text box.
// Press it and talk; what you say is typed into the box. It uses the
// browser's own speech recognition, which is free (Chrome, Edge and Safari
// have it; Firefox doesn't, so no button is shown there). Chrome and Edge
// send the sound to Google or Microsoft to turn it into text.
//
// Voice.attach(box, { lang, onMessage, onSpoken, label }) returns the button,
// or null if this browser can't listen.

window.Voice = (() => {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/></svg>';
  const PROBLEMS = {
    "not-allowed": "To speak, let this site use the microphone (click the icon in the address bar).",
    "service-not-allowed": "Voice typing is switched off in this browser.",
    "audio-capture": "No microphone was found.",
    network: "Voice typing needs the internet, and it may be blocked here. Type instead.",
    "no-speech": "Didn't hear anything. Try again, a bit closer to the microphone.",
    "language-not-supported": "This browser can't listen in that language.",
  };
  let listening = null; // only one box listens at a time

  function attach(box, { lang, onMessage = () => {}, onSpoken = () => {}, label = "Speak instead of typing" } = {}) {
    if (!Recognition) return null;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "voice-btn";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", "false");
    button.innerHTML = ICON;

    let recognition = null;
    let before = "";
    let heard = "";

    const show = (interim = "") => {
      box.value = before + heard + interim;
      box.dispatchEvent(new Event("input", { bubbles: true }));
    };

    function stop() {
      recognition?.stop();
    }

    function start() {
      listening?.();
      recognition = new Recognition();
      recognition.lang = (typeof lang === "function" ? lang() : lang) || navigator.language || "en-GB";
      recognition.interimResults = true;
      recognition.continuous = true;
      before = box.value && !/\s$/.test(box.value) ? `${box.value} ` : box.value;
      heard = "";
      recognition.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const text = e.results[i][0].transcript;
          if (e.results[i].isFinal) heard += text;
          else interim += text;
        }
        show(interim);
      };
      recognition.onerror = (e) => {
        if (e.error !== "aborted") onMessage(PROBLEMS[e.error] || "Voice typing stopped working. Type instead.");
      };
      recognition.onend = () => {
        show();
        if (heard.trim()) onSpoken(heard.trim());
        recognition = null;
        listening = null;
        button.classList.remove("on");
        button.setAttribute("aria-pressed", "false");
      };
      try {
        recognition.start();
      } catch {
        recognition = null;
        return onMessage("Voice typing couldn't start. Try again.");
      }
      listening = stop;
      button.classList.add("on");
      button.setAttribute("aria-pressed", "true");
    }

    button.addEventListener("click", () => (recognition ? stop() : start()));
    // Typing takes over from listening.
    box.addEventListener("keydown", () => recognition && stop());
    return button;
  }

  // A language code for a school subject, for voice typing.
  const SUBJECT_LANG = { French: "fr-FR", Spanish: "es-ES", German: "de-DE", Italian: "it-IT", Portuguese: "pt-PT", Chinese: "zh-CN", Japanese: "ja-JP" };

  return {
    supported: Boolean(Recognition),
    attach,
    langFor: (subject) => SUBJECT_LANG[subject] || navigator.language || "en-GB",
    stopAll: () => listening?.(),
  };
})();
