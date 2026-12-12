import * as THREE from 'three';
import { CFG, COMBO_RAMP } from './config.js';
import { Incoming, pickDefinition, CATALOG, DUCKABLES } from './objects.js';
import { Rng, dailySeed, dayNumber } from './rng.js';
import { clamp, lerp, formatScore } from './utils.js';

const RANK_TITLES = {
  S: 'CATCH GOD',
  A: 'HANDS OF STEEL',
  B: 'SOLID HANDS',
  C: 'STILL WARMING UP',
  D: 'BUTTERFINGERS',
};

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export class Game {
  constructor(deps) {
    Object.assign(this, deps);
    this.state = 'menu';
    this.mode = null;
    this.orbs = [];
    this.elapsed = 0;
    this.timeLeft = 0;
    this.spawnTimer = 0;
    this.countdown = 0;
    this.countdownStep = 0;
    this.rng = new Rng();
    this.demo = false;
    this.isXR = false;
    this.anchor = new THREE.Object3D();
    this.anchor.position.set(0, 0, CFG.arena.playerZ);
    this.head = new THREE.Vector3(0, CFG.arena.playerY, CFG.arena.playerZ);
    this.headBaseY = CFG.arena.playerY;
    this.duckUntil = 0;
    this.lastDuckAt = -10;
    this.duckTimer = 0;
    this.slowmoUntil = 0;
    this.frenzyUntil = 0;
    this.frenzy = false;
    this.stats = this._emptyStats();
    this.lastRun = null;
    this.best = 0;
    this._hudTick = 0;
    this._warned = new Set();
    this._swatCooldown = 0;
    this._lastId = null;
    this._clipArmed = new Set();
    this._tickReal = 0;
    this._spawnPaused = false;
    this.fxSkin = null;
  }

  _emptyStats() {
    return {
      score: 0, combo: 0, bestCombo: 0, catches: 0, perfects: 0,
      dodges: 0, bonks: 0, misses: 0, topCatch: null,
      startedAt: 0, duration: 0,
    };
  }

  get multiplier() { return COMBO_RAMP(this.stats.combo); }
  get progress() {
    if (!this.mode) return 0;
    return clamp(this.elapsed / this.mode.rampSeconds, 0, 1);
  }
  get isPlaying() { return this.state === 'playing' || this.state === 'countdown'; }
  get isDuckedNow() {
    const now = performance.now() / 1000;
    if (now < this.duckUntil) return true;
    if (this.isXR) return (this.headBaseY - this.head.y) > 0.17;
    return false;
  }

  /** Flat/mobile duck button, and an accessibility fallback in VR. */
  duck(seconds = 0.75) {
    this.duckUntil = performance.now() / 1000 + seconds;
    this.lastDuckAt = performance.now() / 1000;
  }

  setBest(v) { this.best = v || 0; }

  /* ------------------------------------------------------------------ start */

  start(modeId, { demo = false, seed = null } = {}) {
    const mode = CFG.modes[modeId] || CFG.modes.sprint;
    this._clearOrbs();
    this.mode = mode;
    this.demo = demo;
    this.state = demo ? 'demo' : 'countdown';
    this.isXR = this.renderer.xr.isPresenting;
    this.rng = new Rng(seed || (mode.seeded ? dailySeed() : undefined));
    this.stats = this._emptyStats();
    this.stats.startedAt = performance.now();
    this.best = (this.save && this.save.best[mode.id]) || 0;
    this.elapsed = 0;
    this.timeLeft = mode.duration || 0;
    this.spawnTimer = demo ? 0.5 : 0.02;
    this.countdown = 3.2;
    this.countdownStep = 0;
    this.duckTimer = mode.duckGuarantee ? lerp(mode.duckGuarantee[0], mode.duckGuarantee[1], 0) : 99;
    this.slowmoUntil = 0;
    this.frenzyUntil = 0;
    this.frenzy = false;
    this.duckUntil = 0;
    this.lastDuckAt = -10;
    this._warned.clear();
    this._swatCooldown = 0;
    this._lastId = null;
    this._clipArmed.clear();
    this._hudTick = 0;
    this.anchor = this._makeAnchor();
    this.headBaseY = this.head.y || CFG.arena.playerY;
    this.fx?.clear();
    this.clip?.cancel();

    if (demo) {
      this.audio?.stopMusic(0.3);
      return;
    }

    this.audio?.stopMusic(0.15);
    this.audio?.ensure();
    this.ui?.enterGame();
    if (this.isXR) this.vr?.enterGame();
    this._updateHud(true);
    this.emit('start', this.mode);
  }

  _makeAnchor() {
    const anchor = new THREE.Object3D();
    if (this.renderer.xr.isPresenting) {
      const cam = this.renderer.xr.getCamera();
      const pos = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
      pos.y = 0;
      const quat = cam.getWorldQuaternion(_q);
      _e.setFromQuaternion(quat, 'YXZ');
      _e.x = 0; _e.z = 0;
      anchor.position.copy(pos);
      anchor.quaternion.setFromEuler(_e);
    } else {
      anchor.position.set(0, 0, CFG.arena.playerZ);
      anchor.quaternion.identity();
    }
    return anchor;
  }

  /* ----------------------------------------------------------------- update */

  update(dt, ctx = {}) {
    dt = Math.min(dt, 0.05);
    this._tickReal += dt;

    // Accessibility / seated fallback: controller grip or both palms up.
    if (ctx.duckHeld) {
      this.duckUntil = Math.max(this.duckUntil, performance.now() / 1000 + 0.14);
    }

    if (ctx.head) {
      this.head.copy(ctx.head);
      if (this.state === 'playing' && this.isDuckedNow) this.lastDuckAt = performance.now() / 1000;
    }

    if (this.state === 'menu' || this.state === 'paused' || this.state === 'results') return;

    if (this.state === 'countdown') {
      const before = this.countdown;
      this.countdown -= dt;
      const step = Math.ceil(this.countdown);
      if (step !== this.countdownStep && step >= 0 && step <= 3) {
        this.countdownStep = step;
        this.audio?.countdown(step === 0);
        this.ui?.countdown(step === 0 ? 'GO' : String(step));
        if (this.isXR) this.vr?.countdown(step === 0 ? 'GO' : String(step));
      }
      if (before > 0 && this.countdown <= 0) {
        this.state = 'playing';
        this.stats.startedAt = performance.now();
        this.elapsed = 0;
        this.anchor = this._makeAnchor();
        this.headBaseY = this.head.y || CFG.arena.playerY;
        this.spawnTimer = 0.02;
        this.audio?.startMusic(0.45);
        this.ui?.countdown(null);
        if (this.isXR) this.vr?.countdown(null);
        this._updateHud(true);
        this.emit('go', this.mode);
      }
      return;
    }

    const now = performance.now() / 1000;
    const slow = now < this.slowmoUntil;
    const simDt = slow ? dt * CFG.scoring.slowmoScale : dt;

    this._tickFrenzy();

    if (this.state === 'playing') {
      this.elapsed += dt;
      if (this.mode.duration > 0) {
        this.timeLeft = Math.max(0, this.timeLeft - dt);
        if (this.timeLeft <= 0) { this.end('time'); return; }
      }
      this.duckTimer -= dt;
      this._spawnLoop(simDt);
      this._updateHud();
      this.audio?.setIntensity(clamp(this.progress * 0.6 + this.stats.combo / 70, 0, 1));
    } else if (this.state === 'demo') {
      this.elapsed += dt;
      this._spawnLoop(simDt);
    }

    this._updateOrbs(simDt, ctx);
  }

  _tickFrenzy() {
    const now = performance.now() / 1000;
    const was = this.frenzy;
    this.frenzy = now < this.frenzyUntil;
    if (was && !this.frenzy) {
      this.ui?.setFrenzy(false);
      this.vr?.setFrenzy(false);
    }
  }

  /* ------------------------------------------------------------------ spawn */

  _spawnLoop(dt) {
    const mode = this.mode;
    if (!mode || this._spawnPaused) return;
    const p = this.progress;
    this.spawnTimer -= dt;
    if (this.orbs.length >= Math.round(lerp(mode.maxConcurrent[0], mode.maxConcurrent[1], p)) + (this.frenzy ? 1 : 0)) return;
    if (this.spawnTimer > 0) return;

    this.spawnTimer = lerp(mode.spawnInterval[0], mode.spawnInterval[1], p) * this.rng.float(0.9, 1.12);

    const ducksOnScreen = this.orbs.filter((o) => o.isDuck).length;
    const wantDuck = this.elapsed > mode.duckAfter && ducksOnScreen < 2
      && (this.duckTimer <= 0 || this.rng.chance(lerp(mode.duckChance[0], mode.duckChance[1], p)));

    if (wantDuck) {
      this.duckTimer = lerp(mode.duckGuarantee[0], mode.duckGuarantee[1], p) * this.rng.float(0.9, 1.15);
    }

    this._spawn(undefined, { duck: wantDuck });
  }

  _spawn(def, { duck = false, progress = null } = {}) {
    const mode = this.mode;
    const p = progress ?? this.progress;
    const rng = this.rng;
    const flat = !this.renderer.xr.isPresenting;
    const profile = flat ? CFG.spawn.profiles.flat : CFG.spawn.profiles.xr;

    const definition = def || pickDefinition(rng, {
      duck,
      duckChance: 0,
      rareChance: lerp(mode.rareChance[0], mode.rareChance[1], p),
      legendaryChance: this.demo ? 0.1 : mode.legendaryChance,
      avoidId: this._lastId,
    });

    const isDuck = !!definition.duck;
    this._lastId = definition.id;

    let azLimit = profile.azimuth;
    if (flat) {
      const vHalf = (this.camera.fov * Math.PI) / 360;
      const hHalf = Math.atan(Math.tan(vHalf) * Math.max(0.4, this.camera.aspect));
      azLimit = Math.min(azLimit, hHalf * 0.86);
    }
    let az = rng.float(-azLimit, azLimit) * (isDuck ? 0.8 : 1);
    // Keep attract-mode objects off the menu copy (left half of the screen).
    if (this.demo && flat) az = rng.float(0.18, Math.max(0.22, azLimit * 0.95));
    const el = isDuck
      ? rng.float(profile.elevation[0], profile.elevation[1] * 0.5)
      : rng.float(profile.elevation[0], profile.elevation[1]);
    const dist = isDuck ? rng.float(CFG.spawn.distance[0], CFG.spawn.distance[1] * 0.85) : rng.float(CFG.spawn.distance[0], CFG.spawn.distance[1]);

    const startLocal = new THREE.Vector3(
      Math.sin(az) * Math.cos(el) * dist,
      1.35 + Math.sin(el) * dist,
      -Math.cos(az) * Math.cos(el) * dist,
    );

    const target = new THREE.Vector3();
    if (isDuck) {
      if (flat) {
        target.set(0, CFG.arena.playerY, CFG.arena.playerZ - 0.05);
      } else {
        target.copy(this.head);
      }
    } else if (flat) {
      target.set(
        rng.float(-0.55, 0.55),
        rng.float(1.05, 1.65),
        CFG.arena.playerZ - 3.3,
      );
    } else {
      target.copy(this.anchor.position).add(new THREE.Vector3(
        rng.float(CFG.spawn.target.x[0], CFG.spawn.target.x[1]),
        rng.float(CFG.spawn.target.y[0], CFG.spawn.target.y[1]),
        CFG.spawn.target.z,
      ));
    }

    const start = startLocal.applyQuaternion(this.anchor.quaternion).add(this.anchor.position);
    const flightTime = lerp(mode.flightTime[0], mode.flightTime[1], p) * rng.float(0.94, 1.06);
    const arc = rng.float(CFG.spawn.arc[0], CFG.spawn.arc[1]) * (flat ? 0.75 : 1) * (isDuck ? 0.75 : 1);

    const orb = new Incoming(this.scene, definition, {
      start, target, flightTime, arc,
      spin: rng.float(0.4, 1.4),
    });
    if (isDuck) orb.warnAt = 1.0;
    this.orbs.push(orb);
    return orb;
  }

  /* --------------------------------------------------------------- orbs/input */

  _updateOrbs(dt, ctx) {
    const pointers = ctx.pointers || [];
    const flat = ctx.flat || null;
    const now = performance.now() / 1000;
    const cam = this.renderer.xr.isPresenting ? this.renderer.xr.getCamera() : this.camera;

    if (flat && this.state === 'playing' && flat.justPressed && now > this._swatCooldown) {
      this._handleFlatTap(flat, cam);
    }

    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const orb = this.orbs[i];
      orb.update(dt, this._tickReal);

      // Duck warning.
      if (orb.isDuck && !orb.resolved) {
        const until = orb.flightTime - orb.t;
        if (until <= 1.0 && !this._warned.has(orb)) {
          this._warned.add(orb);
          this.audio?.warn(clamp(orb.group.position.x / 6, -1, 1));
        }
      }

      // Clip pre-roll: start rolling before the big stuff arrives.
      if (this.clip && !orb.clipArmed && (orb.def.tier >= 2 || orb.isDuck)) {
        const remaining = orb.flightTime - orb.t;
        if (remaining <= CFG.clip.preRoll && remaining > 0.15) {
          orb.clipArmed = true;
          this.clip.arm({
            id: orb.id, label: orb.label, tier: orb.def.tier,
            value: orb.isDuck ? 400 : orb.def.points,
            mode: this.mode.label,
            daily: this.mode.seeded ? dayNumber() : null,
          });
        }
      }

      if (!orb.alive) {
        this._miss(orb, i);
        continue;
      }

      if (this.state === 'demo') {
        if (!orb.isDuck && orb.progress > 0.78 && !orb.demoCaught) {
          orb.demoCaught = true;
          this._catch(orb, i, null);
        } else if (orb.isDuck) {
          this.orbs.splice(i, 1);
          orb.dispose();
        }
        continue;
      }

      if (this.state !== 'playing') continue;

      // Duckable objects resolve at arrival.
      if (orb.isDuck && orb.t >= orb.flightTime && !orb.resolved) {
        this._resolveDuck(orb, i);
        continue;
      }

      // Catch by hand / controller proximity.
      if (!orb.isDuck && !orb.resolved && orb.progress >= CFG.scoring.catchWindow && orb.t <= orb.flightTime + 0.12) {
        let caught = false;
        for (const ptr of pointers) {
          if (ptr.kind !== 'hand' && ptr.kind !== 'controller') continue;
          const d = ptr.tips?.length ? InputDist(ptr, orb.group.position) : Infinity;
          if (d <= orb.radius + 0.17) {
            this._catch(orb, i, ptr);
            caught = true;
            break;
          }
        }
        if (caught) continue;

        // Gaze + pinch fallback (Vision Pro / transient pointers).
        if (!caught) {
          for (const ptr of pointers) {
            if (ptr.kind === 'gaze' && ptr.justSelected && this._rayHits(ptr, orb)) {
              this._catch(orb, i, ptr);
              caught = true;
              break;
            }
          }
          if (caught) continue;
        }
      }

      // Passed the player without a catch.
      if (!orb.isDuck && orb.t > orb.flightTime + 0.32) {
        this._miss(orb, i);
        continue;
      }
    }
  }

  _rayHits(ptr, orb) {
    const oc = _v1.copy(orb.group.position).sub(ptr.origin);
    const t = oc.dot(ptr.direction);
    if (t < 0 || t > 14) return false;
    const closest = _v2.copy(ptr.origin).addScaledVector(ptr.direction, t);
    return closest.distanceToSquared(orb.group.position) < Math.pow(orb.radius + 0.25, 2);
  }

  _handleFlatTap(flat, cam) {
    let best = null;
    let bestD = Infinity;
    for (const orb of this.orbs) {
      if (orb.resolved || orb.isDuck) continue;
      const s = orb.screenInfo(cam, window.innerWidth, window.innerHeight);
      if (s.z > 1) continue;
      const dx = flat.screenX - s.x;
      const dy = flat.screenY - s.y;
      const d = Math.hypot(dx, dy);
      if (d < s.radius * 1.25 + 16 && d < bestD) { best = orb; bestD = d; }
    }
    if (!best) return;
    if (best.progress < CFG.scoring.catchWindow) {
      this._swatCooldown = performance.now() / 1000 + 0.25;
      this.audio?.whoosh(0, 0.2);
      this.ui?.callout('TOO EARLY', 'bad');
      this.emit('early');
      return;
    }
    this._swatCooldown = performance.now() / 1000 + 0.12;
    this._catch(best, this.orbs.indexOf(best), { kind: 'flat', tips: [best.group.position] });
  }

  /** Spawn a specific object requested by chat. */
  chatThrow(objectId, user = 'CHAT') {
    if (this.state !== 'playing') return false;
    const id = String(objectId || '').toLowerCase();
    const def = CATALOG.find((d) => d.id === id) || DUCKABLES.find((d) => d.id === id);
    if (!def) return false;
    const orb = this._spawn(def, {});
    if (!orb) return false;
    orb.chatUser = String(user || 'CHAT').slice(0, 16);
    orb.flightTime = Math.min(orb.flightTime, 1.65);
    orb.setTag?.(orb.chatUser);
    this.emit('chatthrow', { label: orb.label, user: orb.chatUser });
    return true;
  }

  /* ------------------------------------------------------------------- hits */

  _catch(orb, index, pointer) {
    if (!orb || orb.resolved) return;
    orb.resolved = true;
    this.orbs.splice(index, 1);

    const p = orb.progress;
    const perfect = p >= 1 - CFG.scoring.perfectWindow;
    const mult = this.multiplier * (this.frenzy ? CFG.scoring.frenzyMul : 1);
    let gain = orb.def.points * mult;
    if (perfect) gain *= CFG.scoring.perfectMul;
    gain = Math.round(gain);

    // Collection book (lifetime, kept in localStorage).
    if (this.save?.album && !this.demo && this.state === 'playing') {
      const first = !this.save.album[orb.def.id];
      this.save.album[orb.def.id] = (this.save.album[orb.def.id] || 0) + 1;
      if (first) {
        this.emit('discover', { id: orb.def.id, label: orb.label, tier: orb.def.tier });
        this.persist(this.save);
      }
    }

    this.stats.score += gain;
    this.stats.combo++;
    this.stats.catches++;
    if (perfect) this.stats.perfects++;
    this.stats.bestCombo = Math.max(this.stats.bestCombo, this.stats.combo);
    if (!this.stats.topCatch || gain > this.stats.topCatch.points) {
      this.stats.topCatch = { label: orb.label, points: gain, tier: orb.def.tier };
    }

    const pan = clamp(orb.group.position.x / 5, -1, 1);
    this.audio?.catch(this.stats.combo, perfect, orb.def.tier, pan);
    this.input?.haptic(pointer, perfect ? 0.7 : 0.4, 40);
    const skin = this.fxSkin;
    const colors = skin?.colors?.length ? skin.colors : [perfect ? '#fff6e0' : orb.color];
    const total = skin?.count || (perfect ? 26 : 16);
    const speed = skin?.speed || (perfect ? 4.2 : 2.8);
    const per = Math.max(6, Math.round(total / colors.length));
    for (const c of colors.slice(0, 4)) {
      this.fx?.burst(orb.group.position, c, {
        count: per, speed, size: 0.09 + orb.def.tier * 0.012,
      });
    }
    this.fx?.ring(orb.group.position, colors[0], {
      size: orb.radius * 2.2, speed: 3,
    });
    if (!this.demo) {
      this.fx?.text(orb.group.position, perfect ? 'PERFECT' : `+${formatScore(gain)}`, perfect ? '#fff6e0' : '#ffe14d', {
        size: 0.62, life: 0.85, rise: 0.55,
      });
      this.ui?.callout(
        perfect ? 'PERFECT CATCH' : orb.label,
        perfect ? 'perfect' : (orb.def.tier >= 3 ? 'gold' : ''),
        `+${formatScore(gain)}${perfect ? '  ×2' : ''}`,
      );
    }

    if (orb.def.tier >= 3) {
      this.slowmoUntil = performance.now() / 1000 + CFG.scoring.legendarySlowmo;
      this.audio?.fanfare();
      this.emit('legendary', { label: orb.label });
    } else if (perfect) {
      this.slowmoUntil = performance.now() / 1000 + CFG.scoring.slowmoTime;
    }

    if (this.stats.combo > 0 && this.stats.combo % CFG.scoring.frenzyCombo === 0) {
      this.frenzyUntil = performance.now() / 1000 + CFG.scoring.frenzySeconds;
      this.frenzy = true;
      this.ui?.setFrenzy(true);
      this.vr?.setFrenzy(true);
      this.audio?.fanfare();
      this.ui?.callout('FRENZY', 'gold', 'DOUBLE POINTS');
      this.emit('frenzy');
    }

    if (this.clip) {
      this.clip.mark({
        caption: `CAUGHT A ${orb.label}`, points: gain, hit: true, tier: orb.def.tier,
      });
    }

    this._updateHud(true);
    this.emit('catch', {
      gain, perfect, label: orb.label, combo: this.stats.combo,
      tier: orb.def.tier, chatUser: orb.chatUser || null,
    });
    orb.dispose();
  }

  _resolveDuck(orb, index) {
    orb.resolved = true;
    this.orbs.splice(index, 1);
    const now = performance.now() / 1000;
    const ducked = this.isDuckedNow || (now - this.lastDuckAt) < 0.4;
    const pan = clamp(orb.group.position.x / 5, -1, 1);

    if (ducked) {
      const gain = Math.round(CFG.scoring.dodge * this.multiplier * (this.frenzy ? CFG.scoring.frenzyMul : 1));
      this.stats.score += gain;
      this.stats.combo++;
      this.stats.dodges++;
      this.stats.bestCombo = Math.max(this.stats.bestCombo, this.stats.combo);
      this.audio?.dodge();
      this.audio?.whoosh(pan, 1.2);
      this.fx?.ring(orb.group.position, '#3cf0c0', { size: orb.radius * 1.8, speed: 4 });
      this.fx?.text(orb.group.position, 'DODGED', '#3cf0c0', { size: 0.72, life: 0.9, rise: 0.5 });
      this.ui?.callout('DODGED', 'lime', `+${formatScore(gain)}`);
      this.clip?.mark({ caption: `DODGED A ${orb.label}`, points: gain, hit: true, tier: 4 });
      this.emit('dodge', { gain, label: orb.label, chatUser: orb.chatUser || null });
      this._updateHud(true);
    } else {
      this._bonk(orb);
    }
    orb.dispose();
  }

  _bonk(orb) {
    this.stats.bonks++;
    this.stats.combo = 0;
    const loss = Math.min(this.stats.score, Math.abs(CFG.scoring.bonk));
    this.stats.score = Math.max(0, this.stats.score - loss);
    this.audio?.bonk();
    this.fx?.burst(orb.group.position, '#ff3b30', { count: 30, speed: 5, size: 0.13 });
    this.fx?.ring(orb.group.position, '#ff3b30', { size: 1.6, speed: 5 });
    this.ui?.callout('BONK', 'bad', loss ? `−${formatScore(loss)}` : null);
    this.ui?.shake();
    this.ui?.flash();
    this.clip?.mark({ caption: `BONKED BY A ${orb.label}`, points: 0, hit: true, tier: 4 });
    this._updateHud(true);
    this.emit('bonk', { label: orb.label, loss, chatUser: orb.chatUser || null });
  }

  _miss(orb, index) {
    this.orbs.splice(index, 1);
    orb.dispose();
    if (this.demo || this.state !== 'playing') return;
    this.stats.misses++;
    this.stats.combo = 0;
    this.audio?.whoosh(0, 0.1);
    this.ui?.callout('MISSED', 'bad');
    this._updateHud(true);
    this.emit('miss');
  }

  /* -------------------------------------------------------------------- end */

  end(reason = 'time') {
    if (this.state === 'results' || this.state === 'menu') return;
    const wasDemo = this.state === 'demo';
    this.state = 'results';
    this.stats.duration = this.mode.duration ? this.mode.duration - this.timeLeft : this.elapsed;
    this.frenzy = false;
    this.ui?.setFrenzy(false);
    this.vr?.setFrenzy(false);

    for (const o of this.orbs) o.dispose();
    this.orbs = [];

    if (wasDemo) { this.state = 'menu'; return; }

    this.audio?.stopMusic(0.7);
    this.clip?.finish();

    const modeId = this.mode.id;
    const prevBest = this.save.best[modeId] || 0;
    const score = Math.round(this.stats.score);
    const newBest = score > prevBest;
    if (newBest) this.save.best[modeId] = score;
    this.best = this.save.best[modeId];
    this.save.runs = (this.save.runs || 0) + 1;

    let dailyNumber = null;
    if (modeId === 'daily') {
      dailyNumber = dayNumber();
      const d = this.save.daily || { day: 0, streak: 0, best: 0 };
      if (d.day !== dailyNumber) {
        d.streak = d.day === dailyNumber - 1 ? (d.streak || 0) + 1 : 1;
        d.day = dailyNumber;
      }
      d.best = Math.max(d.best || 0, score);
      this.save.daily = d;
    }

    const attempts = this.stats.catches + this.stats.misses + this.stats.bonks;
    const accuracy = attempts > 0 ? this.stats.catches / attempts : 0;
    const rank = this.rankFor(score);

    const run = {
      mode: modeId,
      modeLabel: this.mode.label,
      score,
      prevBest,
      best: this.best,
      newBest,
      delta: score - prevBest,
      rank,
      title: RANK_TITLES[rank],
      catches: this.stats.catches,
      perfects: this.stats.perfects,
      dodges: this.stats.dodges,
      bonks: this.stats.bonks,
      misses: this.stats.misses,
      bestCombo: this.stats.bestCombo,
      accuracy,
      topCatch: this.stats.topCatch,
      duration: this.stats.duration,
      dailyNumber,
      seed: this.rng.seed,
      reason,
    };
    this.lastRun = run;
    this.persist(this.save);

    if (newBest) this.audio?.fanfare();
    this.ui?.showResults(run);
    if (this.isXR) this.vr?.showResults(run);
    this.emit('end', run);
  }

  rankFor(score) {
    const t = this.mode.ranks;
    if (score >= t.S) return 'S';
    if (score >= t.A) return 'A';
    if (score >= t.B) return 'B';
    if (score >= t.C) return 'C';
    return 'D';
  }

  /* -------------------------------------------------------------- lifecycle */

  pause() {
    if (this.state !== 'playing' && this.state !== 'countdown') return;
    this._pausedFrom = this.state;
    this.state = 'paused';
    this.audio?.pause();
    this.ui?.showPause();
    if (this.isXR) this.vr?.showPause();
    this.emit('pause');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = this._pausedFrom || 'playing';
    this.audio?.resume();
    this.ui?.hidePause();
    if (this.isXR) this.vr?.hidePause();
    this.emit('resume');
  }

  restart() {
    if (!this.mode) return;
    const id = this.mode.id;
    this.ui?.hidePause();
    if (this.isXR) this.vr?.hidePause();
    this.start(id);
  }

  quit() {
    this.state = 'menu';
    this._clearOrbs();
    this.audio?.stopMusic(0.3);
    this.clip?.cancel();
    this.ui?.exitGame();
    this.vr?.exitGame();
    this.emit('quit');
  }

  _clearOrbs() {
    for (const o of this.orbs) o.dispose();
    this.orbs = [];
  }

  /* -------------------------------------------------------------------- hud */

  clipState() {
    return {
      score: Math.round(this.stats.score),
      combo: this.stats.combo,
      mult: this.multiplier,
      mode: this.mode?.label || 'SPRINT',
      daily: this.mode?.seeded ? dayNumber() : null,
      timeLeft: this.timeLeft,
      state: this.state,
    };
  }

  get danger() {
    let d = 0;
    for (const o of this.orbs) {
      if (!o.isDuck) continue;
      const until = o.flightTime - o.t;
      if (until > 0 && until < 1.0) d = Math.max(d, 1 - until);
    }
    return d;
  }

  _updateHud(force = false) {
    const now = performance.now();
    if (!force && now - this._hudTick < 80) return;
    this._hudTick = now;
    const payload = {
      score: Math.round(this.stats.score),
      best: this.best,
      combo: this.stats.combo,
      multiplier: this.multiplier,
      timeLeft: this.timeLeft,
      duration: this.mode?.duration || 0,
      frenzy: this.frenzy,
      mode: this.mode,
      danger: this.danger,
      ducked: this.isDuckedNow,
      daily: this.mode?.seeded ? dayNumber() : null,
    };
    this.ui?.hud(payload);
    this.vr?.hud(payload, this.isXR);
  }

  emit(name, payload) {
    if (typeof this.onEvent === 'function') this.onEvent(name, payload);
  }
}

function InputDist(ptr, point) {
  let best = Infinity;
  for (const t of ptr.tips) {
    const d = t.distanceToSquared(point);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
