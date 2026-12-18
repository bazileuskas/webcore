"use strict";

// Minimalist accounts in the browser: the calls to /api/account, and a
// sign-in form that the Diamond page and the Diamond Desktop both use.
window.MinimalistAccount = (() => {
  let current = null;
  const listeners = new Set();

  async function call(path, body, method = "POST") {
    const res = await fetch(path, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Something went wrong. Try again in a moment.");
    return data;
  }

  // { ready, user }: whether accounts are switched on, and who's signed in.
  function get(fresh = false) {
    if (fresh || !current) {
      current = fetch("/api/account", { cache: "no-store" })
        .then((res) => res.json())
        .catch(() => ({ ready: false, user: null }));
    }
    return current;
  }

  function changed(user) {
    current = Promise.resolve({ ready: true, user });
    for (const listener of listeners) listener(user);
  }

  async function signUp(name, password) {
    const { user } = await call("/api/account/signup", { name, password });
    changed(user);
    return user;
  }

  async function logIn(name, password) {
    const { user } = await call("/api/account/login", { name, password });
    changed(user);
    return user;
  }

  async function logOut() {
    await call("/api/account/logout");
    changed(null);
  }

  async function remove(password) {
    await call("/api/account/delete", { password });
    changed(null);
  }

  // The sign-in / create-account form. onDone(user, mode) runs after it works.
  function form({ mode = "signup", onDone = () => {} } = {}) {
    const root = document.createElement("form");
    root.className = "acct-form";
    root.noValidate = true;
    root.innerHTML = `
      <div class="acct-tabs" role="tablist">
        <button type="button" role="tab" data-mode="signup">Create account</button>
        <button type="button" role="tab" data-mode="login">Sign in</button>
      </div>
      <label class="acct-field"><span>Name</span><input name="username" autocomplete="username" spellcheck="false" autocapitalize="off" maxlength="20" placeholder="e.g. pixel_fox"></label>
      <label class="acct-field"><span>Password</span><input name="password" type="password" maxlength="200" placeholder="8 characters or more"></label>
      <p class="acct-hint"></p>
      <p class="acct-error" role="alert" hidden></p>
      <button class="acct-submit" type="submit"></button>`;
    const [name, password] = root.querySelectorAll("input");
    const hint = root.querySelector(".acct-hint");
    const error = root.querySelector(".acct-error");
    const submit = root.querySelector(".acct-submit");

    function setMode(next) {
      mode = next;
      for (const tab of root.querySelectorAll("[role=tab]")) tab.setAttribute("aria-selected", String(tab.dataset.mode === mode));
      password.autocomplete = mode === "signup" ? "new-password" : "current-password";
      hint.textContent = mode === "signup"
        ? "No email needed. Pick a password you don't use anywhere else."
        : "";
      hint.hidden = mode !== "signup";
      submit.textContent = mode === "signup" ? "Create account" : "Sign in";
      error.hidden = true;
    }

    root.addEventListener("click", (e) => {
      const tab = e.target.closest("[role=tab]");
      if (tab) setMode(tab.dataset.mode);
    });

    root.addEventListener("submit", async (e) => {
      e.preventDefault();
      error.hidden = true;
      submit.disabled = true;
      root.classList.add("busy");
      try {
        const user = await (mode === "signup" ? signUp : logIn)(name.value.trim(), password.value);
        password.value = "";
        onDone(user, mode);
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      } finally {
        submit.disabled = false;
        root.classList.remove("busy");
      }
    });

    setMode(mode);
    return root;
  }

  // The form in a pop-up over the page.
  function openModal({ mode = "signup", onDone = () => {} } = {}) {
    const overlay = document.createElement("div");
    overlay.className = "acct-modal";
    const card = document.createElement("div");
    card.className = "acct-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Account");
    card.innerHTML = `
      <button type="button" class="acct-close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button>
      <div class="acct-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg></div>
      <h2>Your Minimalist account</h2>
      <p class="acct-lead">Keep Diamond, your notes and your settings on every device.</p>`;
    const close = () => {
      overlay.classList.add("closing");
      setTimeout(() => overlay.remove(), 180);
      removeEventListener("keydown", onKey);
    };
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    card.append(form({ mode, onDone: (user, how) => {
      close();
      onDone(user, how);
    } }));
    card.querySelector(".acct-close").addEventListener("click", close);
    overlay.addEventListener("pointerdown", (e) => {
      if (e.target === overlay) close();
    });
    addEventListener("keydown", onKey);
    overlay.append(card);
    document.body.append(overlay);
    card.querySelector("input").focus();
    return close;
  }

  return {
    get,
    onChange: (listener) => listeners.add(listener),
    signUp,
    logIn,
    logOut,
    remove,
    changePassword: (currentPassword, password) => call("/api/account/password", { current: currentPassword, password }),
    load: () => call("/api/account/data", null, "GET"),
    save: (data, at) => call("/api/account/data", { data, at }, "PUT"),
    form,
    openModal,
  };
})();
