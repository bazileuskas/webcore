// Daily and monthly limits for things that cost money (like Bananapad's
// pictures). The counts live in the account database when there is one, so
// they survive Render putting the server to sleep; otherwise in memory.

import { accountStore } from "./accounts.js";

const memory = new Map();

async function add(key, amount) {
  const store = accountStore();
  if (store) {
    try {
      return await store.addUse(key, amount);
    } catch (err) {
      console.warn("Usage count failed:", err.message);
    }
  }
  const count = (memory.get(key) ?? 0) + amount;
  memory.set(key, count);
  return count;
}

const keys = (kind) => {
  const now = new Date().toISOString(); // days and months in UTC
  return { day: `${kind}:${now.slice(0, 10)}`, month: `${kind}:${now.slice(0, 7)}` };
};

// Takes one from today's and this month's allowance. Returns { over: "day" }
// or { over: "month" } if one is used up, or else { giveBack } to undo it
// (for when the thing didn't happen after all).
export async function takeOne(kind, limits) {
  const taken = [];
  const undo = async () => {
    for (const key of taken.splice(0)) await add(key, -1);
  };
  for (const [period, key] of Object.entries(keys(kind))) {
    const count = await add(key, 1);
    taken.push(key);
    if (count > limits[period]) {
      await undo();
      return { over: period };
    }
  }
  return { giveBack: undo };
}

// How many are left today (the smaller of what's left today and this month).
export async function leftToday(kind, limits) {
  const { day, month } = keys(kind);
  const [usedDay, usedMonth] = await Promise.all([add(day, 0), add(month, 0)]);
  return Math.max(0, Math.min(limits.day - usedDay, limits.month - usedMonth));
}
