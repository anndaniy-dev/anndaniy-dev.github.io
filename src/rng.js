/** Deterministic PRNG so the Daily storm is identical for every player. */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** UTC day key, e.g. 2026-12-11. */
export function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

const EPOCH = Date.UTC(2026, 0, 1);

export function dayNumber(date = new Date()) {
  const today = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor((today - EPOCH) / 86400000) + 1;
}

export function dailySeed(date = new Date()) {
  return hashString(`incoming-daily-${todayKey(date)}`);
}

/** Seeded RNG bundle used by the spawner. */
export class Rng {
  constructor(seed = (Math.random() * 4294967296) >>> 0) {
    this.next = mulberry32(seed >>> 0);
    this.seed = seed >>> 0;
  }
  float(min = 0, max = 1) { return min + this.next() * (max - min); }
  int(min, max) { return Math.floor(this.float(min, max + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
}
