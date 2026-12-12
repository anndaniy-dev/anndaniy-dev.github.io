import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInQuad = (t) => t * t;
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);

export const DISPLAY = '"Arial Black", "Helvetica Neue", Impact, Arial, sans-serif';
export const UI = '"Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif';
export const MONO = '"SF Mono", ui-monospace, Menlo, Consolas, "Roboto Mono", monospace';

export const PALETTE = {
  bg: '#070a12',
  ink: '#fff6e0',
  dim: '#9aa3b5',
  orange: '#ff5a1f',
  yellow: '#ffe14d',
  mint: '#3cf0c0',
  red: '#ff3b30',
  navy: '#0d1220',
};

export function formatScore(n) {
  return Math.round(n).toLocaleString('en-US');
}

export function formatCompact(n) {
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace('.0', '') + 'M';
  if (n >= 10000) return (n / 1000).toFixed(1).replace('.0', '') + 'k';
  return formatScore(n);
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/* ------------------------------------------------------------------ canvas */

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x, y, rr);
  ctx.closePath();
}

export function drawText(ctx, str, x, y, opt = {}) {
  const {
    size = 48, weight = 900, family = DISPLAY, color = '#ffffff',
    align = 'left', baseline = 'middle', spacing = 0, glow = null,
    glowBlur = 18, alpha = 1, italic = false, stroke = null, strokeWidth = 0,
  } = opt;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${family}`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  try { ctx.letterSpacing = `${spacing}px`; } catch { /* older Safari */ }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    try { ctx.lineJoin = 'round'; } catch { /* ignore */ }
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = color;
  if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = glowBlur; }
  ctx.fillText(str, x, y);
  ctx.restore();
}

export function measure(ctx, str, size = 48, weight = 900, family = DISPLAY, spacing = 0) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${family}`;
  try { ctx.letterSpacing = `${spacing}px`; } catch { /* ignore */ }
  const w = ctx.measureText(str).width;
  ctx.restore();
  return w;
}

/** Wraps a canvas in a GPU texture with sensible defaults. */
export function canvasTexture(canvas, { anisotropy = 4, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/* -------------------------------------------------------------------- glow */

const glowCache = new Map();

/** Soft radial sprite texture used for halos, dust and UI bloom. */
export function glowTexture(hex, inner = 0.95) {
  const key = `${hex}-${inner}`;
  if (glowCache.has(key)) return glowCache.get(key);
  const size = 128;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const col = new THREE.Color(hex);
  const rgb = `${(col.r * 255) | 0},${(col.g * 255) | 0},${(col.b * 255) | 0}`;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, `rgba(${rgb},${inner})`);
  g.addColorStop(0.22, `rgba(${rgb},${inner * 0.55})`);
  g.addColorStop(0.55, `rgba(${rgb},${inner * 0.14})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = canvasTexture(c, { srgb: true });
  glowCache.set(key, t);
  return t;
}

/* ---------------------------------------------------------------- storage */

const SAVE_KEY = 'incoming.v1';

export function defaultSave() {
  return {
    version: 1,
    best: { sprint: 0, daily: 0 },
    runs: 0,
    daily: { day: 0, streak: 0, best: 0 },
    settings: { sound: true, motion: false, clips: true },
    album: {},
    seenHow: false,
  };
}

export function loadSave() {
  const base = defaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    return {
      ...base, ...parsed,
      best: { ...base.best, ...(parsed.best || {}) },
      daily: { ...base.daily, ...(parsed.daily || {}) },
      settings: { ...base.settings, ...(parsed.settings || {}) },
      album: { ...base.album, ...(parsed.album || {}) },
    };
  } catch {
    return base;
  }
}

export function persistSave(save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ }
  return save;
}

export function prefersReducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

export function isProbablyTouch() {
  return window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(pointer: fine)').matches;
}

/** QA hooks: ?d=344&autostart=sprint&shot=results */
export function query() {
  return new URLSearchParams(location.search);
}
