// Minimalist accounts: a name and a password, nothing else (no email, no
// real names). An account keeps someone's Diamond and their Desktop stuff
// (settings, notes, code) so it follows them to any device.
//
// Where accounts are kept:
//   DATABASE_URL set  -> that Postgres database (the live site needs this)
//   otherwise         -> data/accounts.json next to the code (fine on your
//                        own computer; on Render that file is wiped on every
//                        restart, so accounts stay off there without a database)
import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const NAME_RULE = /^[A-Za-z0-9_]{3,20}$/;
export const DATA_LIMIT = 256 * 1024;

export class AccountError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/* ---------- Storage ---------- */

const TABLE = `CREATE TABLE IF NOT EXISTS minimalist_users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  diamond TEXT,
  data TEXT,
  data_at BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
)`;
const FIELDS = ["password", "version", "diamond", "data", "data_at"];

const fromRow = (row) => (row ? { ...row, id: Number(row.id), data_at: Number(row.data_at), created_at: Number(row.created_at) } : null);

// Accounts in a SQL database. `query(text, params)` returns { rows }, like
// pg's Pool.query.
export async function sqlStore(query) {
  await query(TABLE);
  return {
    kind: "database",
    async byName(key) {
      return fromRow((await query("SELECT * FROM minimalist_users WHERE name_key = $1", [key])).rows[0]);
    },
    async byId(id) {
      return fromRow((await query("SELECT * FROM minimalist_users WHERE id = $1", [id])).rows[0]);
    },
    async create({ name, password }) {
      const { rows } = await query(
        "INSERT INTO minimalist_users (name, name_key, password, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (name_key) DO NOTHING RETURNING *",
        [name, name.toLowerCase(), password, Date.now()],
      );
      return fromRow(rows[0]) ?? null;
    },
    async update(id, changes) {
      const keys = Object.keys(changes).filter((key) => FIELDS.includes(key));
      if (!keys.length) return;
      const sets = keys.map((key, i) => `${key} = $${i + 2}`).join(", ");
      await query(`UPDATE minimalist_users SET ${sets} WHERE id = $1`, [id, ...keys.map((key) => changes[key])]);
    },
    async remove(id) {
      await query("DELETE FROM minimalist_users WHERE id = $1", [id]);
    },
  };
}

// Accounts in a JSON file. Writes go one at a time, through a temporary
// file, so a crash can't leave half a file.
export async function fileStore(folder) {
  const file = join(folder, "accounts.json");
  let saved = { secret: randomBytes(32).toString("hex"), next: 1, users: [] };
  try {
    saved = JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  let writing = Promise.resolve();
  const save = () => {
    writing = writing.then(async () => {
      await mkdir(folder, { recursive: true });
      await writeFile(`${file}.tmp`, JSON.stringify(saved));
      await rename(`${file}.tmp`, file);
    });
    return writing;
  };
  await save();
  const find = (test) => {
    const user = saved.users.find(test);
    return user ? { ...user } : null;
  };
  return {
    kind: "file",
    secret: saved.secret,
    async byName(key) {
      return find((user) => user.name_key === key);
    },
    async byId(id) {
      return find((user) => user.id === id);
    },
    async create({ name, password }) {
      if (saved.users.some((user) => user.name_key === name.toLowerCase())) return null;
      const user = { id: saved.next++, name, name_key: name.toLowerCase(), password, version: 1, diamond: null, data: null, data_at: 0, created_at: Date.now() };
      saved.users.push(user);
      await save();
      return { ...user };
    },
    async update(id, changes) {
      const user = saved.users.find((u) => u.id === id);
      if (!user) return;
      for (const key of Object.keys(changes)) if (FIELDS.includes(key)) user[key] = changes[key];
      await save();
    },
    async remove(id) {
      saved.users = saved.users.filter((user) => user.id !== id);
      await save();
    },
  };
}

let store = null;
let secret = "";

// Picks where accounts live. Returns false if accounts can't be switched on.
export async function startAccounts() {
  const url = process.env.DATABASE_URL;
  try {
    if (url) {
      const { default: pg } = await import("pg");
      const pool = new pg.Pool({ connectionString: url, max: 5 });
      pool.on("error", (err) => console.warn("Account database:", err.message));
      store = await sqlStore((text, params) => pool.query(text, params));
      secret = process.env.SESSION_SECRET || process.env.DIAMOND_SECRET || createHash("sha256").update(`minimalist-session:${url}`).digest("hex");
    } else if (process.env.RENDER && !process.env.DATA_DIR) {
      console.log("Accounts are off: add DATABASE_URL to switch them on.");
      return false;
    } else {
      const folder = process.env.DATA_DIR || fileURLToPath(new URL("../data/", import.meta.url));
      store = await fileStore(folder);
      secret = process.env.SESSION_SECRET || store.secret;
    }
    return true;
  } catch (err) {
    console.warn("Accounts couldn't start:", err.message);
    store = null;
    return false;
  }
}

export const accountsReady = () => store !== null;

/* ---------- Passwords ---------- */

async function hashPassword(password, salt = randomBytes(16)) {
  const hash = await scrypt(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

async function checkPassword(password, saved) {
  const [kind, salt, hash] = String(saved).split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const again = (await hashPassword(password, Buffer.from(salt, "base64"))).split("$")[2];
  const a = Buffer.from(again, "base64");
  const b = Buffer.from(hash, "base64");
  return a.length === b.length && timingSafeEqual(a, b);
}

// Spent on logins for names that don't exist, so they take as long as real ones.
const DECOY = hashPassword("not a real password");

function checkName(name) {
  name = String(name ?? "").trim();
  if (!NAME_RULE.test(name)) throw new AccountError("Names are 3 to 20 letters, numbers or _ (no spaces).");
  return name;
}

function checkNewPassword(password, name) {
  password = String(password ?? "");
  if (password.length < 8) throw new AccountError("Use a password of at least 8 characters.");
  if (password.length > 200) throw new AccountError("That password is too long.");
  if (password.toLowerCase() === name.toLowerCase()) throw new AccountError("Your password can't be your name.");
  return password;
}

/* ---------- Sessions ---------- */

// A session is "id.version.signature" in a cookie. Changing the password
// bumps the version, which signs out every other device.
export function makeSession(user) {
  const body = `${user.id}.${user.version}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

export async function userFromSession(token) {
  if (!store) return null;
  const match = /^(\d{1,10})\.(\d{1,10})\.([\w-]{43})$/.exec(String(token ?? ""));
  if (!match) return null;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${match[1]}.${match[2]}`).digest("base64url"));
  const given = Buffer.from(match[3]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const user = await store.byId(Number(match[1]));
  return user && user.version === Number(match[2]) ? user : null;
}

/* ---------- Accounts ---------- */

export async function signUp(name, password) {
  name = checkName(name);
  password = checkNewPassword(password, name);
  const user = await store.create({ name, password: await hashPassword(password) });
  if (!user) throw new AccountError("That name is taken. Try another one.", 409);
  return user;
}

export async function logIn(name, password) {
  const user = await store.byName(String(name ?? "").trim().toLowerCase());
  if (!user) {
    await checkPassword(String(password ?? ""), await DECOY);
    throw new AccountError("Wrong name or password.", 401);
  }
  if (!(await checkPassword(String(password ?? ""), user.password))) throw new AccountError("Wrong name or password.", 401);
  return user;
}

export async function changePassword(user, current, next) {
  if (!(await checkPassword(String(current ?? ""), user.password))) throw new AccountError("Your current password isn't right.", 401);
  const password = checkNewPassword(next, user.name);
  const version = user.version + 1;
  await store.update(user.id, { password: await hashPassword(password), version });
  return { ...user, version };
}

export async function deleteAccount(user, password) {
  if (!(await checkPassword(String(password ?? ""), user.password))) throw new AccountError("That password isn't right.", 401);
  await store.remove(user.id);
}

export async function setDiamond(user, code) {
  await store.update(user.id, { diamond: code });
}

// The Desktop's saved stuff, as JSON text.
export async function saveData(user, data, at) {
  const text = JSON.stringify(data ?? null);
  if (text.length > DATA_LIMIT) throw new AccountError("That's too much to save to your account (notes and code are limited to about 250 KB).", 413);
  await store.update(user.id, { data: text, data_at: Math.round(Number(at) || Date.now()) });
}

export function readData(user) {
  try {
    return { data: JSON.parse(user.data ?? "null"), at: user.data_at };
  } catch {
    return { data: null, at: 0 };
  }
}

export const publicUser = (user, diamond) => user && { name: user.name, created: user.created_at, diamond };
