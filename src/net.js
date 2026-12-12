/**
 * Tiny client for the local live server (accounts, cloud save, daily ranks,
 * streamer rooms, mock subscription). Everything degrades to offline local play
 * when the API is not present.
 */

const PLAYER_KEY = 'incoming.player.v1';

export const net = {
  online: false,
  profile: null,
  token: '',
  store: null,
  error: '',
};

let saveTimer = 0;

/* ------------------------------------------------------------------ helpers */

async function req(path, { method = 'GET', body, timeout = 4000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (net.token) headers.authorization = `Bearer ${net.token}`;
    const res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, data: null, error: err };
  } finally {
    clearTimeout(timer);
  }
}

function loadPlayer() {
  try {
    const raw = localStorage.getItem(PLAYER_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || !p.token) return null;
    return p;
  } catch {
    return null;
  }
}

function storePlayer(p) {
  try { localStorage.setItem(PLAYER_KEY, JSON.stringify(p)); } catch { /* private */ }
}

async function createProfile(name) {
  const r = await req('/api/profile', { method: 'POST', body: { name } });
  if (!r.ok || !r.data?.token) return null;
  net.token = r.data.token;
  net.profile = r.data;
  storePlayer({ id: r.data.id, name: r.data.name, token: r.data.token });
  return r.data;
}

/* --------------------------------------------------------------------- init */

export async function initNet() {
  const health = await req('/api/health', { timeout: 1500 });
  if (!health.ok || !health.data?.ok) {
    net.online = false;
    return net;
  }
  net.online = true;

  const local = loadPlayer();
  if (local) {
    net.token = local.token;
    const me = await req('/api/profile');
    if (me.ok && me.data?.id) {
      net.profile = me.data;
      storePlayer({ id: me.data.id, name: me.data.name, token: net.token });
    } else {
      await createProfile(local.name);
    }
  } else {
    const generated = `PILOT ${1000 + ((Math.random() * 9000) | 0)}`;
    await createProfile(generated);
  }
  return net;
}

export function isOnline() { return net.online && !!net.profile; }

/* ------------------------------------------------------------------ profile */

export async function setName(name) {
  if (!isOnline()) return null;
  const r = await req('/api/profile', { method: 'PUT', body: { name } });
  if (r.ok && r.data) {
    net.profile = r.data;
    const local = loadPlayer() || {};
    storePlayer({ ...local, id: r.data.id, name: r.data.name, token: net.token });
    return r.data;
  }
  return null;
}

/* -------------------------------------------------------------------- save */

export function scheduleSave(save) {
  if (!isOnline()) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    req('/api/save', { method: 'PUT', body: { save, updatedAt: save.updatedAt || Date.now() } });
  }, 800);
}

export async function pullSave() {
  if (!isOnline()) return null;
  const r = await req('/api/save');
  if (!r.ok || !r.data) return null;
  return r.data;
}

/* -------------------------------------------------------------- leaderboard */

export async function submitScore({ mode, day, score }) {
  if (!isOnline()) return null;
  const r = await req('/api/score', { method: 'POST', body: { mode, day, score } });
  return r.ok ? r.data : null;
}

export async function fetchLeaderboard(day, mode = 'daily', limit = 20) {
  if (!isOnline()) return null;
  const q = new URLSearchParams({ mode, day: String(day), limit: String(limit) });
  const r = await req(`/api/leaderboard?${q}`);
  return r.ok ? r.data : null;
}

/* --------------------------------------------------------------- mock plan */

/* --------------------------------------------------------------- cosmetics */

export async function fetchStore() {
  if (!isOnline()) return null;
  const r = await req('/api/store');
  if (!r.ok || !r.data) return null;
  net.store = r.data;
  return r.data;
}

export async function buyCosmetic(sku) {
  if (!isOnline()) return { error: 'offline' };
  const r = await req('/api/store/checkout', { method: 'POST', body: { sku } });
  if (!r.ok) return { error: r.data?.error || 'checkout-failed', status: r.status };
  return r.data;
}

export async function completeStoreCheckout(session) {
  if (!isOnline()) return null;
  const r = await req('/api/store/mock/complete', { method: 'POST', body: { session } });
  return r.ok ? r.data : { error: r.data?.error || 'complete-failed' };
}

export async function equipCosmetic(sku) {
  if (!isOnline()) return null;
  const r = await req('/api/store/equip', { method: 'POST', body: { sku } });
  if (!r.ok) return { error: r.data?.error || 'equip-failed' };
  net.store = r.data;
  return r.data;
}

/* ----------------------------------------------------------------- billing */

export async function billingStatus() {
  if (!isOnline()) return null;
  const r = await req('/api/billing/status');
  return r.ok ? r.data : null;
}

export async function startCheckout({ trial = false } = {}) {
  if (!isOnline()) return { error: 'offline' };
  const r = await req('/api/billing/checkout', { method: 'POST', body: { trial } });
  if (!r.ok) return { error: r.data?.error || 'checkout-failed', status: r.status };
  return r.data;
}

export async function openPortal() {
  if (!isOnline()) return { error: 'offline' };
  const r = await req('/api/billing/portal', { method: 'POST', body: {} });
  if (!r.ok) return { error: r.data?.error || 'portal-failed', status: r.status };
  return r.data;
}

export async function completeMockCheckout(session) {
  if (!isOnline()) return null;
  const r = await req('/api/billing/mock/complete', { method: 'POST', body: { session } });
  return r.ok ? r.data : { error: r.data?.error || 'complete-failed' };
}

export async function mockCancel(immediate = false) {
  if (!isOnline()) return null;
  const r = await req('/api/billing/mock/cancel', { method: 'POST', body: { immediate } });
  return r.ok ? r.data : null;
}

export async function mockResume() {
  if (!isOnline()) return null;
  const r = await req('/api/billing/mock/resume', { method: 'POST', body: {} });
  return r.ok ? r.data : null;
}

export async function fetchEntitlements() {
  if (!isOnline()) return null;
  const r = await req('/api/entitlements');
  return r.ok ? r.data : null;
}

export async function startTrial() {
  if (!isOnline()) return null;
  const r = await req('/api/plan', { method: 'POST', body: { plan: 'trial' } });
  if (r.ok && r.data) net.profile = { ...net.profile, ...r.data };
  return r.ok ? r.data : { error: r.data?.error || 'failed' };
}

export async function subscribe() {
  if (!isOnline()) return null;
  const r = await req('/api/plan', { method: 'POST', body: { plan: 'pro' } });
  if (r.ok && r.data) net.profile = { ...net.profile, ...r.data };
  return r.ok ? r.data : null;
}

export async function cancelPlan() {
  if (!isOnline()) return null;
  const r = await req('/api/plan', { method: 'POST', body: { plan: 'free' } });
  if (r.ok && r.data) net.profile = { ...net.profile, ...r.data };
  return r.ok ? r.data : null;
}

export function planLabel() {
  const p = net.profile;
  if (!p) return 'offline';
  if (p.plan === 'trial') return 'trial';
  if (p.plan === 'pro') return 'pro';
  return 'free';
}

export function planRenewsAt() {
  return net.profile?.planUntil || 0;
}

/* ------------------------------------------------------------------- rooms */

export async function createRoom(accent) {
  if (!isOnline()) return null;
  const r = await req('/api/rooms', { method: 'POST', body: { accent } });
  if (r.ok) return r.data.room;
  return { error: r.data?.error || 'room-failed', upgrade: !!r.data?.upgrade, limit: r.data?.limit };
}

export async function roomInfo(code) {
  const r = await req(`/api/rooms/${String(code).toUpperCase()}`);
  return r.ok ? r.data : null;
}

/* ------------------------------------------------------------------ stream */

export function streamUrl(code) {
  return `/api/stream/${String(code).toUpperCase()}`;
}

export function viewerUrl() {
  return `${location.origin}/incoming/`;
}

export function overlayUrl(code) {
  return `${location.origin}/incoming/overlay.html?room=${String(code).toUpperCase()}`;
}

/* -------------------------------------------------------------------- live */

export class StreamHub {
  constructor() {
    this.code = '';
    this.es = null;
    this.connected = false;
    this.onEvent = null;
    this.onStatus = null;
    this.recent = [];
    this.lastThrowAt = 0;
    this.lastError = '';
  }

  connect(code) {
    const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (!clean) return false;
    this.disconnect();
    this.code = clean;
    try {
      this.es = new EventSource(streamUrl(clean));
    } catch (err) {
      this.lastError = String(err);
      return false;
    }
    this.es.onopen = () => {
      this.connected = true;
      this.onStatus?.({ connected: true, code: clean });
    };
    this.es.onerror = () => {
      this.connected = false;
      this.onStatus?.({ connected: false, code: clean });
    };
    this.es.onmessage = (msg) => {
      let ev = null;
      try { ev = JSON.parse(msg.data); } catch { return; }
      if (!ev || !ev.type) return;
      if (ev.type === 'hello') return;
      this.recent.unshift(ev);
      if (this.recent.length > 20) this.recent.pop();
      this.onEvent?.(ev);
    };
    return true;
  }

  disconnect() {
    if (this.es) {
      try { this.es.close(); } catch { /* ignore */ }
    }
    this.es = null;
    this.connected = false;
    this.code = '';
    this.onStatus?.({ connected: false, code: '' });
  }

  send(ev) {
    if (!this.code) return;
    fetch(`/api/stream/${this.code}/event`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(ev),
      keepalive: true,
    }).catch(() => {});
  }
}
