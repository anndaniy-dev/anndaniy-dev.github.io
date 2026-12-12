import * as THREE from 'three';
import { CFG } from './config.js';
import { AudioEngine } from './audio.js';
import { Arena } from './arena.js';
import { Effects } from './effects.js';
import { InputSystem } from './input.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { VRUI } from './vr.js';
import { ShareCard } from './share.js';
import { ClipRecorder } from './clip.js';
import { loadSave, persistSave, clamp, damp, query, prefersReducedMotion } from './utils.js';
import { CATALOG, DUCKABLES } from './objects.js';
import { makeThumbnails, makeGloveThumbnails } from './thumbs.js';
import { Diagnostics } from './diagnostics.js';
import { initIAP, iap, storeOut as iapStoreOut } from './iap.js';
import { HandGlove, makePreviewGlove } from './gloves.js';
import {
  net, initNet, isOnline, scheduleSave, pullSave, submitScore, StreamHub, fetchStore,
} from './net.js';
import { dayNumber } from './rng.js';

const canvas = document.getElementById('scene');
const q = query();
const challengeSeed = Number(q.get('s')) || null;
const forceDaily = q.get('d') || q.get('challenge') ? true : false;

/* ----------------------------------------------------------------- renderer */

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
    preserveDrawingBuffer: true,
  });
} catch (err) {
  document.getElementById('boot').innerHTML =
    '<div style="text-align:center;padding:24px;font-family:sans-serif;color:#a7adbd">'
    + 'INCOMING needs WebGL. Try a modern browser on Quest, Vision Pro, Pico or desktop.</div>';
  throw err;
}

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
if (renderer.xr.setFoveation) renderer.xr.setFoveation(0.6);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x08050e);
scene.fog = new THREE.FogExp2(0x120814, 0.012);

const camera = new THREE.PerspectiveCamera(CFG.camera.fov, window.innerWidth / window.innerHeight, CFG.camera.near, CFG.camera.far);
camera.position.set(0, CFG.arena.playerY, CFG.arena.playerZ);
camera.lookAt(0, 1.28, -2);
scene.add(camera);

/* ------------------------------------------------------------------ lights */

const hemi = new THREE.HemisphereLight(0x6a4a9a, 0x140a14, 0.8);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffb070, 1.55);
sun.position.set(-14, 12, -18);
scene.add(sun);
const fill = new THREE.DirectionalLight(0x5a6aff, 0.5);
fill.position.set(12, 6, 8);
scene.add(fill);
const front = new THREE.DirectionalLight(0xffe0c0, 1.7);
front.position.set(3, 5, 12);
scene.add(front);
scene.add(new THREE.AmbientLight(0x241826, 0.6));

/* -------------------------------------------------------------------- core */

const save = loadSave();
const audio = new AudioEngine(save.settings);
const stream = new StreamHub();
const arena = new Arena(scene, renderer);
const fx = new Effects(scene);
const input = new InputSystem(renderer, camera, scene);
const shareCard = new ShareCard({
  url: /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(location.host) ? CFG.links.home : location.host,
});

let inXR = false;
let appState = 'boot';
let mouseNDC = new THREE.Vector2(0, 0);
let flatPressed = false;
let flatX = 0;
let flatY = 0;

const diag = new Diagnostics(renderer);

const clip = new ClipRecorder(canvas, {
  enabled: save.settings.clips !== false,
  onUpdate: (best) => ui?.onClip(best),
});

function persistLive(s) {
  s.updatedAt = Date.now();
  const out = persistSave(s);
  scheduleSave(s);
  return out;
}

const game = new Game({
  scene, camera, renderer, audio, fx, arena, input,
  save, persist: persistLive,
  ui: null, vr: null, clip,
});

const ui = new UI({
  save,
  persist: persistLive,
  audio,
  shareCard,
  clip,
  stream,
  onGoLive: (code) => { if (stream.connect(code)) ui.setStreamConnected(code); },
  onStopLive: () => { stream.disconnect(); ui.setStreamConnected(null); },
  onCosmetics: (store) => applyInventory(store),
  onDeviceCheck: () => diag.snapshot({ game, input, inXR }),
  onDeviceReport: (s) => diag.report(s),
  onStart: (mode) => startMode(mode),
  onRestart: () => game.restart(),
  onQuit: () => quitToMenu(),
  onPause: () => game.pause(),
  onResume: () => game.resume(),
  onEnterVR: () => enterVR(),
  onDuck: (s) => game.duck(s),
});

const vr = new VRUI({
  renderer, camera, scene, audio, save,
  onStart: (mode) => startMode(mode),
  onRestart: () => { vr.hide(); game.restart(); },
  onQuit: () => quitToMenu(),
  onResume: () => game.resume(),
  onPause: () => game.pause(),
});

game.ui = ui;
game.vr = vr;

game.onEvent = (name, payload) => {
  if (name === 'end') {
    document.body.classList.remove('frenzy');
    ui.updateMenu();
  }
  if (name === 'quit') {
    document.body.classList.remove('frenzy');
  }
  if (name === 'legendary' && payload) {
    ui.toast(`GOLDEN TOILET — ${payload.label}`);
  }
  if (name === 'discover' && payload) {
    audio.uiSelect();
    ui.toast(`NEW IN THE COLLECTION: ${payload.label}`);
    ui.updateMenu();
  }
  if (name === 'chatthrow' && payload) {
    ui.showChatBanner(payload);
    if (game.state !== 'playing') ui.toast(`${payload.user} threw a ${payload.label}`);
  }
  if (stream.connected && payload && payload.chatUser) {
    if (name === 'catch') {
      stream.send({ type: 'catch', label: payload.label, user: payload.chatUser, points: payload.gain });
    } else if (name === 'dodge') {
      stream.send({ type: 'dodge', label: payload.label, user: payload.chatUser, points: payload.gain });
    } else if (name === 'bonk') {
      stream.send({ type: 'bonk', label: payload.label, user: payload.chatUser, points: 0 });
    }
  }
  if (name === 'end' && payload) {
    if (net.online && payload.mode === 'daily' && payload.dailyNumber) {
      submitScore({ mode: 'daily', day: payload.dailyNumber, score: payload.score })
        .then((res) => { if (res) ui.showDailyRank(res); })
        .catch(() => {});
    }
  }
};

/* ------------------------------------------------------- streamer mode */

let chatQueue = [];
let lastChatSpawn = 0;

stream.onEvent = (ev) => {
  ui.onStreamEvent?.(ev);
  if (ev.type === 'throw') {
    if (!(game.state === 'playing' && game.chatThrow(ev.object, ev.user))) {
      chatQueue.push(ev);
      if (chatQueue.length > 6) chatQueue.shift();
    }
  }
};
stream.onStatus = ({ connected, code }) => {
  ui.setStreamConnected(connected ? code : null);
};

function flushChatQueue(now) {
  if (!stream.connected || game.state !== 'playing' || !chatQueue.length) return;
  if (now - lastChatSpawn < 950) return;
  if (game.orbs.length > 6) return;
  const ev = chatQueue.shift();
  if (game.chatThrow(ev.object, ev.user)) lastChatSpawn = now;
}

/* --------------------------------------------------------------------- flow */

function startMode(mode) {
  diag.resetWorst();
  audio.unlock();
  audio.uiSelect();
  document.body.classList.remove('frenzy');
  if (forceDaily && mode === 'sprint') mode = 'daily';
  if (challengeSeed) game.start(mode, { seed: challengeSeed });
  else game.start(mode);
  appState = 'playing';
}

function quitToMenu() {
  game.quit();
  appState = 'menu';
  if (inXR) {
    vr.showMenu();
    game.start('demo', { demo: true });
  } else {
    ui.exitGame();
    startDemo();
  }
}

let demoTimer = 0;
function startDemo() {
  if (inXR) vr.showMenu();
  if (game.state === 'playing' || game.state === 'countdown' || game.state === 'paused' || game.state === 'results') return;
  clearTimeout(demoTimer);
  game.start('demo', { demo: true });
}

/* --------------------------------------------------------------- XR entry */

async function enterVR({ silent = false } = {}) {
  audio.unlock();
  if (!navigator.xr) {
    if (!silent) ui.toast('WebXR is not available in this browser');
    return;
  }
  try {
    const supported = await navigator.xr.isSessionSupported('immersive-vr');
    if (!supported) {
      if (!silent) ui.toast('This device does not support immersive VR');
      return;
    }
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
    });
    await renderer.xr.setSession(session);
  } catch (err) {
    console.warn('[INCOMING] XR session failed', err);
    if (!silent) ui.toast('Could not start VR — check permissions');
  }
}

renderer.xr.addEventListener('sessionstart', (event) => {
  const session = event.session || renderer.xr.getSession();
  inXR = true;
  document.body.classList.add('xr-presenting', 'playing');
  document.body.classList.remove('frenzy');
  camera.position.set(0, CFG.arena.playerY, CFG.arena.playerZ);
  input.attach(session);
  ui.closeSheet('results');
  ui.closeSheet('share');
  ui.closeSheet('clipStudio');
  ui.closeSheet('how');
  ui.closeSheet('pause');
  ui.hidePause();
  game.isXR = true;
  game.state = 'menu';
  game._clearOrbs();
  game.start('demo', { demo: true });
  vr.showMenu();

  session.addEventListener('visibilitychange', () => {
    if (session.visibilityState === 'hidden') {
      if (game.state === 'playing' || game.state === 'countdown') game.pause();
      audio.pause();
    }
  });
});

renderer.xr.addEventListener('sessionend', () => {
  inXR = false;
  document.body.classList.remove('xr-presenting', 'playing', 'frenzy');
  input.detach();
  vr.hide();
  vr.exitGame();
  const wasRunning = game.state === 'playing' || game.state === 'countdown' || game.state === 'paused';
  appState = 'menu';
  if (wasRunning) {
    game.isXR = false;
    game.state = 'playing';
    game.end('xr-end');
  } else {
    ui.exitGame();
  }
  setTimeout(() => startDemo(), 400);
  audio.resume();
});

/* ---------------------------------------------------------------- flat input */

function updateNDC(e) {
  flatX = e.clientX;
  flatY = e.clientY;
  mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
}

window.addEventListener('pointermove', (e) => {
  updateNDC(e);
  if (e.pointerType === 'mouse') {
    canvas.style.cursor = game.state === 'playing' ? 'crosshair' : 'default';
  }
}, { passive: true });

window.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (e.target !== canvas || inXR) return;
  updateNDC(e);
  flatPressed = true;
  if (e.pointerType !== 'mouse') {
    // Prevent the synthetic click / scroll on touch.
    e.preventDefault();
  }
}, { passive: false });

window.addEventListener('pointerup', () => {});

/* ----------------------------------------------------------------- keyboard */

window.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (e.code === 'Space') {
    if (document.body.classList.contains('playing')) {
      if (game.state === 'playing') {
        game.duck(0.95);
        document.body.classList.add('ducked');
      }
      e.preventDefault();
    } else if (!document.getElementById('results')?.classList.contains('open')) {
      startMode(forceDaily ? 'daily' : 'sprint');
      e.preventDefault();
    }
  }
  if (e.key === 'Enter' && !document.body.classList.contains('playing')) {
    startMode(forceDaily ? 'daily' : 'sprint');
  }
  if (e.key === 'Escape') {
    if (game.state === 'paused') game.resume();
    else if (game.state === 'playing' || game.state === 'countdown') game.pause();
  }
  if ((e.key === 'r' || e.key === 'R') && (game.state === 'playing' || game.state === 'results')) {
    game.restart();
  }
  if (e.key === 'm' || e.key === 'M') ui.toggleSound();
  if (e.key === 'h' || e.key === 'H') ui.openHow();
});

/* ------------------------------------------------------------------- resize */

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();

/* ---------------------------------------------------------------- main loop */

let last = performance.now();
let elapsed = 0;
let camY = CFG.arena.playerY;
const lookTarget = new THREE.Vector3(0, 1.3, -2);

function frame(time) {
  const now = time || performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  elapsed += dt;

  const xr = renderer.xr.isPresenting;
  input.update(dt, { xr });

  const pointers = xr ? input.pointers : [];
  const head = xr ? input.head : camera.position;

  const flat = xr ? null : {
    screenX: flatX,
    screenY: flatY,
    justPressed: flatPressed,
    ndc: mouseNDC,
  };
  flatPressed = false;

  const duckHeld = xr ? detectDuckHeld(pointers, input.head) : false;
  game.update(dt, {
    pointers,
    head,
    flat,
    duckHeld,
    camera: xr ? renderer.xr.getCamera() : camera,
  });

  flushChatQueue(now);
  vr.update(dt, pointers, input.gaze, { xr, state: game.state });

  audio.update();
  fx.update(dt, xr ? renderer.xr.getCamera() : camera);
  arena.update(dt, elapsed, game.progress);

  // Camera: fixed catching stance, dip for ducking, drift behind the menu.
  if (!xr) {
    const lock = api._cameraLock;
    if (lock) {
      camera.position.set(lock.x, lock.y, lock.z);
      camera.lookAt(lock.tx, lock.ty, lock.tz);
    } else {
      const ducked = flatDucked();
      const targetY = ducked ? 1.06 : CFG.arena.playerY;
      camY = damp(camY, targetY, 14, dt);
      const demo = game.state === 'demo' || game.state === 'menu' || game.state === 'results';
      if (demo) {
        camera.position.x = Math.sin(elapsed * 0.11) * 0.55;
        camera.position.z = CFG.arena.playerZ + Math.sin(elapsed * 0.07) * 0.2;
        camera.position.y = damp(camY, 1.66, 3, dt);
        lookTarget.set(Math.sin(elapsed * 0.08) * 0.4, 1.5, -2);
      } else if (game.state === 'paused') {
        // keep still
      } else {
        camera.position.x = damp(camera.position.x, mouseNDC.x * 0.16, 4, dt);
        camera.position.z = CFG.arena.playerZ;
        camera.position.y = camY;
        lookTarget.set(mouseNDC.x * 0.35, 1.42, -2);
      }
      camera.lookAt(lookTarget);
    }
  }

  input.setReticleVisible(xr && (vr.group.visible || game.state === 'playing'));

  renderer.render(scene, camera);

  // Draw the clip composite after render so it samples the fresh frame.
  clip.tick(dt, game.clipState());
  diag.tick(dt);
  if (ui._perfOn && now - (api._perfAt || 0) > 500) {
    api._perfAt = now;
    ui.updatePerf(diag.snapshot({ game, input, inXR }));
  }

  // Keep the pointer "press" true for exactly one frame.
  if (flat) flat.justPressed = false;
}

renderer.setAnimationLoop(frame);

function flatDucked() {
  if (inXR) return false;
  return document.body.classList.contains('ducked');
}

/**
 * Quest ducking has three ways in:
 *  1. physically duck (head height drop, handled in Game)
 *  2. hold a controller grip (seated / limited mobility)
 *  3. hand tracking: raise both palms toward the face like you're bracing
 */
function detectDuckHeld(pointers, head) {
  let hands = 0;
  let palmsUp = 0;
  for (const p of pointers) {
    if (!p) continue;
    if (p.kind === 'controller') {
      const buttons = p.source && p.source.gamepad && p.source.gamepad.buttons;
      if (buttons && buttons[1] && buttons[1].pressed) return true;
    } else if (p.kind === 'hand' && p.origin) {
      hands++;
      const d = p.origin.distanceTo(head);
      if (d < 0.55 && p.origin.y > head.y - 0.34 && p.origin.y < head.y + 0.3) palmsUp++;
    }
  }
  return hands >= 2 && palmsUp >= 2;
}

/* -------------------------------------------------------------- cosmetics */

function applyInventory(store) {
  if (!store || !store.equippedDetail) return;
  const gloves = store.equippedDetail.gloves;
  if (gloves?.colors) {
    input.setSkin({ ...gloves.colors, style: gloves.style });
  }
  const theme = store.equippedDetail.clip;
  if (theme && theme.id !== 'clip-default') {
    clip.setTheme({ accent: theme.accent, hazard: theme.hazard, paper: theme.paper, name: theme.name });
  } else {
    clip.setTheme({ accent: '#ffe14d', hazard: '#ff5a1f', paper: '#fff6e0', name: 'Hazard' });
  }
  const fx = store.equippedDetail.fx;
  game.fxSkin = fx && fx.id !== 'fx-default'
    ? { colors: fx.colors, count: fx.count, speed: fx.speed }
    : null;
  ui.setStore(store);
}

/* ---------------------------------------------------------------- store/iap */

async function bootStoreOrNet() {
  try {
    const meta = await initIAP();
    if (meta.available) {
      ui.setStoreMode(true);
      const store = iapStoreOut();
      ui.setStore(store);
      applyInventory(store);
      return;
    }
  } catch (err) {
    console.warn('[INCOMING] Meta IAP unavailable', err);
  }
  bootNet();
}

/* ------------------------------------------------------------------ cloud */

async function bootNet() {
  const state = await initNet();
  ui.setNetState(state);
  if (!state.online) return;
  try {
    const store = await fetchStore();
    if (store) applyInventory(store);
    const remote = await pullSave();
    if (remote?.save && (remote.updatedAt || 0) > (save.updatedAt || 0)) {
      Object.assign(save, remote.save);
      persistSave(save);
      game.setBest(save.best?.sprint || 0);
      ui.updateMenu();
      ui.toast('Cloud save restored');
    } else {
      persistLive(save);
    }
    ui.setNetState(state);
  } catch { /* keep local */ }
}

/* --------------------------------------------------------------------- boot */

setTimeout(() => {
  const boot = document.getElementById('boot');
  boot?.classList.add('done');
  ui.init();
  startDemo();
  bootStoreOrNet();
  const billingReturn = q.get('billing');
  if (billingReturn) {
    setTimeout(() => {
      if (billingReturn === 'success') ui.toast('Streamer Pass active');
      else ui.toast('Checkout cancelled');
    }, 900);
    try { history.replaceState({}, '', location.pathname); } catch { /* ignore */ }
  }
  const purchaseReturn = q.get('purchase');
  if (purchaseReturn) {
    setTimeout(() => {
      if (purchaseReturn === 'success') ui.toast('Cosmetic unlocked');
      else ui.toast('Purchase cancelled');
    }, 900);
    try { history.replaceState({}, '', location.pathname); } catch { /* ignore */ }
  }
  if (challengeSeed || forceDaily) ui.setChallenge({ daily: forceDaily, seed: challengeSeed });
  if (q.get('perf') === '1') ui.showPerf(true);
  ui.onNeedThumbs = () => {
    try { ui.setThumbnails(makeThumbnails()); } catch (err) { console.warn('[INCOMING] thumbnails failed', err); }
  };
  ui.onNeedGloveThumbs = (items) => {
    try { ui.setGloveThumbs(makeGloveThumbnails(items)); } catch (err) { console.warn('[INCOMING] glove thumbs failed', err); }
  };
  ui.setVrAvailable(false);

  const installedPwa = 'getDigitalGoodsService' in window;
  const wantsAutoXR = installedPwa || q.get('xr') === '1';
  let autoEnterTried = false;
  const tryAutoEnter = () => {
    if (autoEnterTried || inXR) return;
    autoEnterTried = true;
    enterVR({ silent: true });
  };
  if (wantsAutoXR) {
    setTimeout(tryAutoEnter, 500);
    window.addEventListener('pointerdown', tryAutoEnter, { once: true });
  }

  if (navigator.xr && navigator.xr.isSessionSupported) {
    navigator.xr.isSessionSupported('immersive-vr')
      .then((ok) => ui.setVrAvailable(!!ok))
      .catch(() => ui.setVrAvailable(false));
  }
}, 380);

window.addEventListener('beforeunload', () => {
  persistSave(save);
});

/* -------------------------------------------------------------- debug hooks */

const RANK_TITLES = { S: 'Untouchable', A: 'Hands of steel', B: 'Solid run', C: 'Warming up', D: 'The storm won' };

function fakeRun(score = 24850, modeId = 'sprint') {
  const mode = CFG.modes[modeId];
  const best = Math.max(9000, score - 2100);
  const rank = score >= mode.ranks.S ? 'S' : score >= mode.ranks.A ? 'A' : score >= mode.ranks.B ? 'B' : score >= mode.ranks.C ? 'C' : 'D';
  return {
    mode: modeId,
    modeLabel: mode.label,
    score,
    prevBest: best,
    best: Math.max(best, score),
    newBest: score > best,
    delta: score - best,
    rank,
    title: RANK_TITLES[rank],
    catches: 31, perfects: 18, dodges: 6, bonks: 1, misses: 4,
    bestCombo: 19, accuracy: 0.84,
    topCatch: { label: 'GOLDEN TOILET', points: 3200, tier: 3 },
    duration: 60,
    dailyNumber: modeId === 'daily' ? 344 : null,
    seed: 1234567,
    reason: 'time',
  };
}

const GLOVE_JOINTS = {
  wrist: [0, 0, 0],
  palm: [0, 0.045, -0.008],
  'thumb-metacarpal': [-0.05, 0.028, 0],
  'thumb-phalanx-proximal': [-0.074, 0.055, 0.004],
  'thumb-phalanx-distal': [-0.088, 0.083, 0.012],
  'thumb-tip': [-0.094, 0.1, 0.014],
  'index-finger-metacarpal': [-0.035, 0.082, 0],
  'index-finger-phalanx-proximal': [-0.04, 0.122, 0],
  'index-finger-phalanx-intermediate': [-0.042, 0.154, 0],
  'index-finger-phalanx-distal': [-0.043, 0.18, 0],
  'index-finger-tip': [-0.044, 0.198, 0],
  'middle-finger-metacarpal': [0, 0.088, 0],
  'middle-finger-phalanx-proximal': [0, 0.13, 0],
  'middle-finger-phalanx-intermediate': [0, 0.164, 0],
  'middle-finger-phalanx-distal': [0, 0.192, 0],
  'middle-finger-tip': [0, 0.212, 0],
  'ring-finger-metacarpal': [0.033, 0.082, 0],
  'ring-finger-phalanx-proximal': [0.036, 0.12, 0],
  'ring-finger-phalanx-intermediate': [0.038, 0.15, 0],
  'ring-finger-phalanx-distal': [0.039, 0.176, 0],
  'ring-finger-tip': [0.04, 0.194, 0],
  'little-finger-metacarpal': [0.06, 0.074, 0],
  'little-finger-phalanx-proximal': [0.064, 0.108, 0],
  'little-finger-phalanx-intermediate': [0.066, 0.134, 0],
  'little-finger-phalanx-distal': [0.067, 0.158, 0],
  'little-finger-tip': [0.068, 0.174, 0],
};

function makeFakeHand() {
  const hand = new THREE.Group();
  hand.joints = {};
  for (const [name, pos] of Object.entries(GLOVE_JOINTS)) {
    const joint = new THREE.Object3D();
    joint.position.set(pos[0], pos[1], pos[2]);
    hand.add(joint);
    hand.joints[name] = joint;
  }
  hand.position.set(-0.12, 1.32, 3.35);
  hand.rotation.set(-0.15, Math.PI, 0.1);
  scene.add(hand);
  hand.updateWorldMatrix(true, true);
  return hand;
}

function equippedGlovePalette(side = 'right') {
  const g = net.store?.equippedDetail?.gloves;
  return {
    base: g?.colors?.[side] || (side === 'left' ? '#2aa88f' : '#c9a400'),
    ...(g?.style || {}),
  };
}

const api = {
  game, ui, vr, renderer, scene, camera, save, audio, shareCard, clip,
  stream, net, diagnostics: diag, startMode, enterVR, quitToMenu, fakeRun,
};
window.INCOMING = api;

api.debug = {
  skipCountdown() { game.countdown = 0.001; },
  start(mode = 'sprint', { skip = true } = {}) {
    startMode(mode);
    if (skip) game.countdown = 0.001;
  },
  duck(seconds = 2) {
    game.duck(seconds);
    document.body.classList.add('ducked');
  },
  spawn(id, progress = 0.7) {
    const def = CATALOG.concat(DUCKABLES).find((d) => d.id === id);
    if (!def) return null;
    const orb = game._spawn(def, { progress: 0.6 });
    orb.t = orb.flightTime * clamp(progress, 0.1, 0.99);
    orb.update(0.001, elapsed);
    return { id: orb.id, label: orb.label, progress: orb.progress };
  },
  populate() {
    game._clearOrbs();
    const picks = ['melon', 'ducky', 'tv', 'guitar', 'fridge'];
    picks.forEach((id, i) => {
      const orb = api.debug.spawn(id, 0.42 + i * 0.1);
      if (orb) game.orbs[game.orbs.length - 1].t = game.orbs[game.orbs.length - 1].flightTime * (0.4 + i * 0.1);
    });
    game._updateHud(true);
  },
  catchFirst() {
    if (!game.orbs.length) return null;
    const orb = game.orbs[0];
    game._catch(orb, 0, null);
    return { label: orb.label };
  },
  bonkFirst() {
    const orb = game.orbs.find((o) => o.isDuck) || game.orbs[0];
    if (!orb) return null;
    if (orb.isDuck) game._resolveDuck(orb, game.orbs.indexOf(orb));
    else game._bonk(orb), game.orbs.splice(game.orbs.indexOf(orb), 1), orb.dispose();
    return { label: orb.label };
  },
  end() {
    game.timeLeft = 0.01;
    game.end('time');
  },
  results(score = 24850, mode = 'sprint') {
    const run = fakeRun(score, mode);
    game.state = 'results';
    ui.currentRun = run;
    ui.showResults(run);
    if (inXR) vr.showResults(run);
  },
  share(score = 24850) {
    const run = fakeRun(score);
    ui.currentRun = run;
    ui.openShare();
  },
  clipStudio() {
    ui.currentRun = ui.currentRun || fakeRun();
    ui.openClipStudio();
  },
  album() { ui.openAlbum(); },
  ranks() { ui.openRanks(); },
  today() { return dayNumber(); },
  device() { ui.openDevice(); },
  iap() { return iap; },
  storePreview() {
    // Screenshot/debug helper: simulate a store build with a few owned items.
    iap.available = true;
    iap.owned.add('gloves-neon');
    iap.owned.add('fx-confetti');
    iap.owned.add('clip-gold');
    iap.equipped = { gloves: 'gloves-neon', fx: 'fx-confetti', clip: 'clip-gold' };
    ui.setStoreMode(true);
    const store = iapStoreOut();
    ui.setStore(store);
    applyInventory(store);
    return true;
  },
  store() { ui.openLocker(); },
  inventory() { return net.store; },
  streamSheet() { ui.openStream(); },
  connectStream(code) { stream.connect(code); ui.setStreamConnected(code); },
  clipTest() {
    return {
      supported: clip.supported,
      enabled: clip.enabled,
      mime: clip.mime,
      state: { recording: clip.recording, t: clip.t, best: !!clip.best },
    };
  },
  armClip() {
    return clip.arm({
      id: 'test', label: 'FRIDGE', value: 400, tier: 4, mode: 'SPRINT', daily: 344,
    });
  },
  markClip() {
    clip.mark({ caption: 'CAUGHT A GOLDEN TOILET', points: 3400, hit: true, tier: 3 });
  },
  setScore(n) { game.stats.score = n; game._updateHud(true); },
  stats() {
    return {
      catches: game.stats.catches, perfects: game.stats.perfects,
      dodges: game.stats.dodges, bonks: game.stats.bonks, misses: game.stats.misses,
      combo: game.stats.combo, bestCombo: game.stats.bestCombo,
      score: Math.round(game.stats.score),
    };
  },
  clear() { game._clearOrbs(); },
  spawnPaused(v) { game._spawnPaused = !!v; },
  screenOrbs() {
    const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
    return game.orbs.map((o) => {
      const s = o.screenInfo(cam, window.innerWidth, window.innerHeight);
      return { id: o.id, label: o.label, duck: o.isDuck, x: s.x, y: s.y, r: s.radius, progress: o.progress };
    });
  },
  state() {
    return {
      state: game.state, orbs: game.orbs.length, xr: inXR,
      score: Math.round(game.stats.score), best: game.best, clip: clip.recording,
    };
  },
  lockCamera(x, y, z, tx = 0, ty = 1.3, tz = -2) {
    api._cameraLock = { x, y, z, tx, ty, tz };
  },
  vrMenu() {
    vr.showMenu();
    if (!inXR) {
      const p = vr.panel.mesh.position;
      camera.position.set(p.x, p.y + 0.02, p.z + 1.05);
      camera.lookAt(p.x, p.y, p.z);
      api._cameraLock = { x: camera.position.x, y: camera.position.y, z: camera.position.z, tx: p.x, ty: p.y, tz: p.z };
    }
  },
  vrHud(score = 12480) {
    vr.enterGame();
    vr.hud({
      score, best: 21300, combo: 12, multiplier: 3.5, timeLeft: 38.4, duration: 60,
      frenzy: false, mode: CFG.modes.sprint, danger: 0.55, ducked: false, daily: null,
    }, true);
    if (!inXR) {
      const p = vr.hudPanel.mesh.position;
      api._cameraLock = { x: p.x, y: p.y, z: p.z + 0.56, tx: p.x, ty: p.y, tz: p.z };
    }
  },
  vrResults(score = 24850) {
    const run = fakeRun(score);
    vr.showResults(run);
    if (!inXR) {
      const p = vr.resultsPanel.mesh.position;
      api._cameraLock = { x: p.x, y: p.y, z: p.z + 1.0, tx: p.x, ty: p.y, tz: p.z };
    }
  },
  vrPause() {
    vr.showPause();
    if (!inXR) {
      const p = vr.pausePanel.mesh.position;
      api._cameraLock = { x: p.x, y: p.y, z: p.z + 0.8, tx: p.x, ty: p.y, tz: p.z };
    }
  },
  unlock() { api._cameraLock = null; },
  glovePreview() {
    vr.hide();
    game._clearOrbs();
    if (api._glovePreview) {
      scene.remove(api._glovePreview);
      api._glovePreview = null;
    }
    const group = new THREE.Group();
    const hand = makeFakeHand();
    const right = new HandGlove(hand, 'right', equippedGlovePalette('right'));
    right.update();
    group.add(hand);

    const fist = makePreviewGlove(equippedGlovePalette('left'), 1.15);
    fist.position.set(0.16, 1.3, 3.35);
    fist.rotation.set(0, Math.PI, 0.12);
    group.add(fist);
    scene.add(group);

    api._glovePreview = group;
    api._cameraLock = { x: 0, y: 1.38, z: 4.12, tx: 0, ty: 1.35, tz: 3.35 };
    return true;
  },
  hideGlovePreview() {
    if (api._glovePreview) scene.remove(api._glovePreview);
    api._glovePreview = null;
    api._cameraLock = null;
  },
};

if (q.get('autostart')) {
  setTimeout(() => api.debug.start(q.get('autostart') === 'daily' ? 'daily' : 'sprint'), 900);
}
if (q.get('results')) {
  setTimeout(() => api.debug.results(Number(q.get('results')) || 24850, q.get('mode') || 'sprint'), 1200);
}
