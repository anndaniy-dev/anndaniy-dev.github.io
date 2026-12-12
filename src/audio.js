/**
 * INCOMING's soundtrack is synthesised at runtime — zero audio assets.
 * A driving dusk-punk loop sits under punchy catch pops that climb with combo.
 */
import { clamp } from './utils.js';

const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const NOTE = { D2: midi(38), A1: midi(33), F2: midi(41), C2: midi(36) };

export class AudioEngine {
  constructor(settings = {}) {
    this.enabled = settings.sound !== false;
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.noise = null;
    this.intensity = 0;
    this.armed = false;
    this.musicOn = false;
    this.step = 0;
    this.nextTime = 0;
    this.bpm = 124;
  }

  /** Must be called from a user gesture. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.enabled = false; return null; }
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      this.enabled = false;
      return null;
    }
    const ctx = this.ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -15;
    comp.knee.value = 20;
    comp.ratio.value = 9;
    comp.attack.value = 0.003;
    comp.release.value = 0.22;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(comp);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0;
    this.musicBus.connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.85;
    this.sfxBus.connect(this.master);

    const len = Math.floor(ctx.sampleRate * 0.8);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // Continuous desert wind.
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const wf = ctx.createBiquadFilter();
    wf.type = 'lowpass';
    wf.frequency.value = 340;
    const wg = ctx.createGain();
    wg.gain.value = 0.05;
    wind.connect(wf).connect(wg).connect(this.master);
    wind.start();
    this.wind = { wind, wf, wg };

    return ctx;
  }

  unlock() {
    this.armed = true;
    const ctx = this.ensure();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (this.master && this.ctx) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.enabled ? 0.9 : 0, t, 0.05);
    }
    if (this.enabled) this.ensure();
  }

  setIntensity(v) { this.intensity = clamp(v, 0, 1); }

  now() { return this.ctx ? this.ctx.currentTime : 0; }

  /* ------------------------------------------------------------------ utils */

  _gain(dest, value = 0) {
    const g = this.ctx.createGain();
    g.gain.value = value;
    g.connect(dest);
    return g;
  }

  _env(g, t, attack, decay, peak = 1) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  _osc(type, freq, t, dur, dest, peak, attack = 0.004, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.detune.value = detune;
    const g = this._gain(dest, 0);
    this._env(g, t, attack, dur, peak);
    o.connect(g);
    o.start(t);
    o.stop(t + dur + attack + 0.05);
    o.onended = () => { try { o.disconnect(); g.disconnect(); } catch { /* gone */ } };
    return { o, g };
  }

  _noiseHit(t, dur, dest, peak, filterType = 'highpass', freq = 3000, q = 0.7) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this._gain(dest, 0);
    this._env(g, t, 0.002, dur, peak);
    src.connect(f).connect(g);
    src.start(t);
    src.stop(t + dur + 0.02);
    src.onended = () => { try { src.disconnect(); f.disconnect(); g.disconnect(); } catch { /* gone */ } };
  }

  _pan(dest, pan = 0) {
    if (!this.ctx.createStereoPanner) return dest;
    const p = this.ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    p.connect(dest);
    return p;
  }

  /* -------------------------------------------------------------------- sfx */

  /** Air tearing past the player as an object arrives. */
  whoosh(pan = 0, size = 0.3) {
    if (!this.enabled || !this.armed || !this.ensure()) return;
    const t = this.now() + 0.002;
    const out = this._pan(this.sfxBus, pan);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.6;
    f.frequency.setValueAtTime(1400 / (0.5 + size), t);
    f.frequency.exponentialRampToValueAtTime(240 / (0.5 + size), t + 0.4);
    const g = this._gain(out, 0);
    this._env(g, t, 0.09, 0.32, 0.09 + size * 0.10);
    src.connect(f).connect(g);
    src.start(t);
    src.stop(t + 0.5);
    src.onended = () => { try { src.disconnect(); f.disconnect(); g.disconnect(); } catch { /* gone */ } };
  }

  catch(combo = 0, perfect = false, tier = 1, pan = 0) {
    if (!this.enabled || !this.armed || !this.ensure()) return;
    const t = this.now() + 0.001;
    const out = this._pan(this.sfxBus, pan);
    const semi = PENTA[Math.min(PENTA.length - 1, Math.max(0, combo))] + (tier >= 3 ? 12 : 0);
    const f = midi(64 + semi);
    this._osc('triangle', f, t, perfect ? 0.24 : 0.16, out, 0.28, 0.002);
    this._osc('sine', f * 2.01, t, 0.1, out, 0.11, 0.002);
    this._noiseHit(t, 0.04, out, 0.16, 'highpass', 5200);
    if (perfect) {
      this._osc('sine', f * 1.5, t + 0.012, 0.26, out, 0.15, 0.004);
      this._noiseHit(t, 0.13, out, 0.07, 'bandpass', 8200, 3);
    }
    if (tier >= 3) {
      [0, 0.08, 0.16, 0.24].forEach((dt, i) => {
        this._osc('sine', midi(84 + PENTA[(i * 2) % PENTA.length]), t + dt, 0.26, out, 0.12, 0.003);
      });
    }
  }

  dodge() {
    if (!this.enabled || !this.armed || !this.ensure()) return;
    const t = this.now() + 0.001;
    const out = this.sfxBus;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.9;
    f.frequency.setValueAtTime(220, t);
    f.frequency.exponentialRampToValueAtTime(1900, t + 0.22);
    const g = this._gain(out, 0);
    this._env(g, t, 0.03, 0.24, 0.16);
    src.connect(f).connect(g);
    src.start(t);
    src.stop(t + 0.3);
    src.onended = () => { try { src.disconnect(); f.disconnect(); g.disconnect(); } catch { /* gone */ } };
    this._osc('sine', midi(76), t + 0.02, 0.18, out, 0.09, 0.004);
  }

  bonk() {
    if (!this.enabled || !this.armed || !this.ensure()) return;
    const t = this.now() + 0.001;
    const out = this.sfxBus;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.3);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2000, t);
    f.frequency.exponentialRampToValueAtTime(200, t + 0.28);
    const g = this._gain(out, 0);
    this._env(g, t, 0.004, 0.32, 0.42);
    o.connect(f).connect(g);
    o.start(t); o.stop(t + 0.4);
    o.onended = () => { try { o.disconnect(); f.disconnect(); g.disconnect(); } catch { /* gone */ } };
    this._noiseHit(t, 0.2, out, 0.28, 'lowpass', 700);
  }

  warn(pan = 0) {
    if (!this.enabled || !this.armed || !this.ensure()) return;
    const t = this.now();
    const out = this._pan(this.sfxBus, pan);
    this._osc('square', 220, t, 0.09, out, 0.06, 0.003);
    this._osc('square', 165, t + 0.13, 0.09, out, 0.05, 0.003);
  }

  countdown(go = false) {
    if (!this.enabled || !this.armed || !this.ensure()) return;
    const t = this.now();
    this._osc('sine', go ? 880 : 440, t, go ? 0.26 : 0.1, this.sfxBus, 0.18, 0.003);
    if (go) {
      this._osc('sine', 1320, t + 0.02, 0.2, this.sfxBus, 0.1, 0.003);
      this._noiseHit(t, 0.18, this.sfxBus, 0.08, 'highpass', 4000);
    }
  }

  fanfare() {
    if (!this.enabled || !this.armed || !this.ensure()) return;
    const t = this.now();
    [84, 88, 91, 96, 100].forEach((n, i) => {
      this._osc('triangle', midi(n), t + i * 0.1, 0.36, this.sfxBus, 0.12, 0.004);
    });
  }

  uiHover() {
    if (!this.enabled || !this.armed || !this.ensure()) return;
    this._osc('sine', 1180, this.now(), 0.045, this.sfxBus, 0.045, 0.002);
  }

  uiSelect() {
    if (!this.enabled || !this.armed || !this.ensure()) return;
    const t = this.now();
    this._osc('triangle', 560, t, 0.07, this.sfxBus, 0.13, 0.002);
    this._osc('triangle', 900, t + 0.06, 0.1, this.sfxBus, 0.1, 0.002);
  }

  /* ------------------------------------------------------------------ music */

  startMusic(fade = 0.8) {
    if (!this.enabled || !this.armed || !this.ensure()) return;
    this.musicOn = true;
    this.step = 0;
    this.nextTime = this.now() + 0.08;
    const t = this.now();
    this.musicBus.gain.cancelScheduledValues(t);
    this.musicBus.gain.setValueAtTime(this.musicBus.gain.value, t);
    this.musicBus.gain.linearRampToValueAtTime(0.28, t + fade);
  }

  stopMusic(fade = 0.5) {
    if (!this.ctx) return;
    this.musicOn = false;
    const t = this.now();
    this.musicBus.gain.cancelScheduledValues(t);
    this.musicBus.gain.setValueAtTime(this.musicBus.gain.value, t);
    this.musicBus.gain.linearRampToValueAtTime(0.0001, t + fade);
  }

  pause() { if (this.ctx) this.ctx.suspend().catch(() => {}); }
  resume() { if (this.ctx) this.ctx.resume().catch(() => {}); }

  update() {
    if (!this.ctx || !this.musicOn || this.ctx.state !== 'running') return;
    const stepDur = 60 / this.bpm / 4;
    const horizon = this.ctx.currentTime + 0.16;
    let guard = 0;
    while (this.nextTime < horizon && guard++ < 32) {
      this._scheduleStep(this.step, this.nextTime);
      this.step = (this.step + 1) % 64;
      this.nextTime += stepDur;
    }
  }

  _scheduleStep(step, t) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const roots = [NOTE.D2, NOTE.A1, NOTE.F2, NOTE.C2];
    const root = roots[bar];
    const inten = this.intensity;
    const out = this.musicBus;

    // Four-on-the-floor kick.
    if (s % 4 === 0) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(128, t);
      o.frequency.exponentialRampToValueAtTime(44, t + 0.12);
      const g = this._gain(out, 0);
      this._env(g, t, 0.003, 0.22, 0.42);
      o.connect(g);
      o.start(t); o.stop(t + 0.28);
      o.onended = () => { try { o.disconnect(); g.disconnect(); } catch { /* gone */ } };
    }

    // Clap on two and four.
    if (s === 4 || s === 12) {
      this._noiseHit(t, 0.1, out, 0.09 + inten * 0.05, 'bandpass', 1600, 1.2);
    }

    // Hats.
    if (s % 2 === 1) {
      this._noiseHit(t, 0.03, out, 0.022 + inten * 0.02, 'highpass', 9000);
    }

    // Bass line.
    if (s === 0 || s === 3 || s === 6 || s === 8 || s === 11 || (inten > 0.55 && s === 14)) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = root;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 240 + inten * 900;
      f.Q.value = 7;
      const g = this._gain(out, 0);
      this._env(g, t, 0.006, 0.26, 0.15);
      o.connect(f).connect(g);
      o.start(t); o.stop(t + 0.34);
      o.onended = () => { try { o.disconnect(); f.disconnect(); g.disconnect(); } catch { /* gone */ } };
    }

    // Dusk chord.
    if (s === 0) {
      [root * 2, root * 2.378, root * 2.997].forEach((freq, i) => {
        const o = this.ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = freq;
        o.detune.value = (i - 1) * 8;
        const f = this.ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 800 + inten * 1000;
        const g = this._gain(out, 0);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.03, t + 0.5);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
        o.connect(f).connect(g);
        o.start(t); o.stop(t + 3.3);
        o.onended = () => { try { o.disconnect(); f.disconnect(); g.disconnect(); } catch { /* gone */ } };
      });
    }

    // Arp when hot.
    if (inten > 0.3 && (s === 2 || s === 7 || s === 10 || s === 13)) {
      const n = 76 + PENTA[(s + bar * 2) % PENTA.length];
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = midi(n);
      const g = this._gain(out, 0);
      this._env(g, t, 0.004, 0.16, 0.03 + inten * 0.03);
      o.connect(g);
      o.start(t); o.stop(t + 0.22);
      o.onended = () => { try { o.disconnect(); g.disconnect(); } catch { /* gone */ } };
    }
  }
}
