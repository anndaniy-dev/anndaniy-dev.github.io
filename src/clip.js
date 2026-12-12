import { CFG } from './config.js';
import { clamp, makeCanvas, roundRect, drawText, measure, formatScore, DISPLAY, MONO } from './utils.js';

function hexA(hex, a) {
  const c = String(hex || '#ffe14d').replace('#', '');
  const n = parseInt(c.length === 3 ? c.split('').map((x) => x + x).join('') : c, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const m of MIME_CANDIDATES) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch { /* ignore */ }
  }
  return '';
}

/**
 * Records a vertical 9:16 highlight clip from the game canvas with burned-in
 * captions. Arms itself before a big object arrives, so the clip includes the
 * wind-up AND the catch. Everything stays in the browser — no upload.
 */
export class ClipRecorder {
  constructor(source, { enabled = true, onUpdate = null } = {}) {
    this.source = source;
    this.onUpdate = onUpdate;
    this.mime = pickMime();
    this.supported = enabled && !!this.mime && typeof source.captureStream === 'function';
    this.enabled = this.supported;

    const mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)
      || (navigator.hardwareConcurrency || 8) <= 4;
    this.W = mobile ? 720 : 1080;
    this.H = mobile ? 1280 : 1920;
    this.canvas = makeCanvas(this.W, this.H);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.textRendering = 'geometricPrecision';

    this.recording = false;
    this.t = 0;
    this.duration = 0;
    this.frames = 0;
    this.chunks = [];
    this.meta = null;
    this.best = null;
    this.state = {};
    this.stream = null;
    this.rec = null;
    this._drawAcc = 0;
    this.lastError = null;
    this.theme = { accent: '#ffe14d', hazard: '#ff5a1f', paper: '#fff6e0', name: 'Hazard' };
  }

  setTheme(theme = {}) {
    this.theme = {
      accent: theme.accent || '#ffe14d',
      hazard: theme.hazard || '#ff5a1f',
      paper: theme.paper || '#fff6e0',
      name: theme.name || 'Custom',
    };
  }

  _stream() {
    // A fresh capture stream per recording keeps the codec description stable.
    try {
      this.stream = this.canvas.captureStream(CFG.clip.fps);
    } catch (err) {
      this.lastError = err;
      this.enabled = false;
      this.supported = false;
      this.stream = null;
    }
    return this.stream;
  }

  _closeStream() {
    try { this.stream?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    this.stream = null;
  }

  arm(meta) {
    if (!this.enabled) return false;
    if (this.recording) {
      if ((meta?.value || 0) > (this.meta?.value || 0)) {
        this.meta = { ...this.meta, ...meta, caption: this.meta.caption, points: this.meta.points, hit: this.meta.hit };
      }
      return true;
    }
    return this.start(meta);
  }

  start(meta) {
    if (!this.enabled) return false;
    const stream = this._stream();
    if (!stream) return false;

    this.meta = {
      ...meta,
      caption: null,
      points: 0,
      hit: false,
      markedAt: 0,
      startedAt: performance.now(),
    };
    this.t = 0;
    this.frames = 0;
    this.duration = CFG.clip.duration;
    this.chunks = [];
    this.recording = true;

    try {
      const options = { videoBitsPerSecond: CFG.clip.bitrate };
      if (this.mime) options.mimeType = this.mime;
      this.rec = new MediaRecorder(stream, options);
      this.rec.ondataavailable = (e) => {
        if (e.data && e.data.size) this.chunks.push(e.data);
      };
      this.rec.onstop = () => this._finalize();
      this.rec.onerror = (e) => {
        this.lastError = e?.error || e;
        this.recording = false;
      };
      this.rec.start(200);
    } catch (err) {
      this.lastError = err;
      this.recording = false;
      return false;
    }
    this.paint(this.state, 0);
    return true;
  }

  mark(patch = {}) {
    if (!this.recording || !this.meta) return;
    Object.assign(this.meta, patch);
    if (patch.hit) this.meta.markedAt = performance.now();
    this.duration = Math.max(this.duration, Math.min(CFG.clip.duration + 2.2, this.t + CFG.clip.extend));
  }

  tick(dt, state) {
    this.state = state || this.state;
    if (!this.recording) return;
    this.t += dt;
    this.frames++;
    this._drawAcc += dt;
    if (this._drawAcc >= 1 / CFG.clip.fps) {
      this._drawAcc = 0;
      this.paint(this.state, dt);
    }
    if (this.t >= this.duration) this.stop();
  }

  stop() {
    if (!this.recording) return;
    this.recording = false;
    try { this.rec && this.rec.state !== 'inactive' && this.rec.stop(); } catch { /* already gone */ }
  }

  finish() {
    this.stop();
    return this.best;
  }

  cancel() {
    if (this.rec) {
      try { this.rec.onstop = null; this.rec.stop(); } catch { /* ignore */ }
    }
    this.recording = false;
    this.chunks = [];
    this.meta = null;
    this._closeStream();
  }

  _finalize() {
    if (!this.chunks.length || !this.meta) {
      this.recording = false;
      this._closeStream();
      return;
    }
    const type = this.mime || 'video/webm';
    const blob = new Blob(this.chunks, { type });
    this.chunks = [];
    const meta = this.meta;
    const score = (meta.hit ? 1000 : 0) + (meta.value || 0) + (meta.points || 0) / 20;
    this._closeStream();

    if (!meta.hit) return;
    if (this.best && this.best.score >= score) return;

    if (this.best?.url) { try { URL.revokeObjectURL(this.best.url); } catch { /* ignore */ } }
    const url = URL.createObjectURL(blob);
    this.best = { url, blob, meta, score, type };
    this.onUpdate?.(this.best);
  }

  /** Draw one vertical frame. Safe to call when idle for posters. */
  paint(state, dt) {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const src = this.source;
    const sw = src.width || 1280;
    const sh = src.height || 720;
    const meta = this.meta || {};
    const T = this.theme;
    const now = performance.now();

    ctx.save();
    ctx.clearRect(0, 0, W, H);

    // Blurred cover background.
    const cover = Math.max(W / sw, H / sh);
    const cw = sw * cover;
    const ch = sh * cover;
    ctx.drawImage(src, (W - cw) / 2, (H - ch) / 2, cw, ch);
    ctx.fillStyle = 'rgba(7,10,18,0.68)';
    ctx.fillRect(0, 0, W, H);

    // Full landscape frame, fit to width.
    const fh = Math.round((W * sh) / sw);
    const fy = Math.round((H - fh) / 2);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 18;
    ctx.drawImage(src, 0, 0, sw, sh, 0, fy, W, fh);
    ctx.restore();

    // Frame border.
    ctx.strokeStyle = hexA(T.accent, 0.55);
    ctx.lineWidth = 4;
    ctx.strokeRect(1, fy - 1, W - 2, fh + 2);

    // Top and bottom vignette.
    const gTop = ctx.createLinearGradient(0, 0, 0, 360);
    gTop.addColorStop(0, 'rgba(7,10,18,0.96)');
    gTop.addColorStop(1, 'rgba(7,10,18,0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, W, 360);
    const gBot = ctx.createLinearGradient(0, H - 560, 0, H);
    gBot.addColorStop(0, 'rgba(7,10,18,0)');
    gBot.addColorStop(0.45, 'rgba(7,10,18,0.9)');
    gBot.addColorStop(1, 'rgba(7,10,18,0.98)');
    ctx.fillStyle = gBot;
    ctx.fillRect(0, H - 560, W, 560);

    // Hazard strip at the very top.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, 18);
    ctx.clip();
    for (let x = -40; x < W + 40; x += 44) {
      ctx.fillStyle = T.hazard;
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.lineTo(x + 22, 0); ctx.lineTo(x + 22 - 18, 18); ctx.lineTo(x - 18, 18);
      ctx.fill();
    }
    ctx.restore();

    // Brand.
    drawText(ctx, 'INCOMING', 54, 104, {
      size: 82, family: DISPLAY, color: T.accent, spacing: 2,
      glow: T.hazard, glowBlur: 18, stroke: '#160a10', strokeWidth: 8,
    });
    drawText(ctx, '↘ EVERYTHING IS COMING AT YOU', 56, 168, {
      size: 21, family: DISPLAY, color: hexA(T.paper, 0.7), spacing: 2,
    });

    // Mode + live score.
    const modeLabel = meta.daily ? `DAILY #${meta.daily}` : (state?.mode || meta.mode || 'SPRINT');
    drawText(ctx, modeLabel, W - 56, 96, {
      size: 30, family: MONO, color: T.paper, align: 'right', baseline: 'middle', spacing: 2,
    });
    const scoreVal = state?.score ?? 0;
    drawText(ctx, formatScore(scoreVal), W - 56, 150, {
      size: 54, family: DISPLAY, color: T.paper, align: 'right', baseline: 'middle',
      glow: T.hazard, glowBlur: 16,
    });
    drawText(ctx, 'PTS', W - 56, 188, {
      size: 15, family: MONO, color: hexA(T.paper, 0.55), align: 'right', spacing: 3,
    });

    // Caption.
    if (meta.caption) {
      const age = (now - (meta.markedAt || now)) / 1000;
      const pop = 1 + Math.max(0, 0.18 - age * 0.25);
      const cap = meta.caption.toUpperCase();
      const maxW = W - 96;
      let capSize = Math.round(clamp(W * 0.088, 46, 96) * pop);
      while (capSize > 34 && measure(ctx, cap, capSize, 900, DISPLAY, 1) > maxW) capSize -= 3;
      ctx.save();
      ctx.translate(W / 2, H - 360);
      drawText(ctx, cap, 0, 0, {
        size: capSize, family: DISPLAY, color: T.paper, align: 'center', baseline: 'middle',
        stroke: '#160a10', strokeWidth: 14, spacing: 1,
      });
      if (meta.points > 0) {
        drawText(ctx, `+${formatScore(meta.points)}`, 0, capSize * 0.78, {
          size: Math.round(capSize * 0.68), family: DISPLAY, color: T.accent, align: 'center',
          baseline: 'middle', stroke: '#160a10', strokeWidth: 10,
        });
      }
      ctx.restore();
    } else {
      drawText(ctx, 'WATCH THIS', W / 2, H - 360, {
        size: 44, family: DISPLAY, color: hexA(T.paper, 0.4), align: 'center', spacing: 6,
      });
    }

    // Duck warning.
    if ((state?.danger || 0) > 0.15) {
      const a = clamp(state.danger * 1.4, 0, 1);
      drawText(ctx, 'DUCK!', W / 2, fy + fh * 0.26, {
        size: 88, family: DISPLAY, color: `rgba(255,59,48,${a})`, align: 'center',
        glow: '#ff0000', glowBlur: 32, stroke: '#160a10', strokeWidth: 10,
      });
    }

    // Bottom stats + challenge line.
    const combo = state?.combo || 0;
    const mult = state?.mult || 1;
    if (combo > 0) {
      drawText(ctx, `${combo} CATCH STREAK  ×${(mult).toFixed(1)}`, 56, H - 208, {
        size: 26, family: MONO, color: '#3cf0c0', spacing: 1,
      });
    }
    drawText(ctx, 'BEAT THIS RUN →  INCOMING.GAME', 56, H - 150, {
      size: 25, family: DISPLAY, color: hexA(T.paper, 0.78), spacing: 2,
    });
    drawText(ctx, meta.daily ? `DAILY #${meta.daily} · SAME STORM FOR EVERYONE` : 'NO HEADSET NEEDED · PLAY IN YOUR BROWSER', 56, H - 108, {
      size: 19, family: MONO, color: hexA(T.paper, 0.42), spacing: 1,
    });

    ctx.restore();
  }
}
