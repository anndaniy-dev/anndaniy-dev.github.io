import * as THREE from 'three';
import {
  makeCanvas, roundRect, drawText, formatScore, clamp, canvasTexture, DISPLAY, MONO,
} from './utils.js';
import { CFG } from './config.js';

const ORANGE = '#ff5a1f';
const YELLOW = '#ffe14d';
const CREAM = '#fff6e0';
const MINT = '#3cf0c0';
const RED = '#ff3b30';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _hit = new THREE.Vector3();

function hazard(ctx, x, y, w, h, color = ORANGE) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  for (let i = -h; i < w + h; i += 34) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + i, y);
    ctx.lineTo(x + i + 17, y);
    ctx.lineTo(x + i + 17 - h, y + h);
    ctx.lineTo(x + i - h, y + h);
    ctx.fill();
  }
  ctx.restore();
}

class Panel {
  constructor(scene, w, h, { canvasW = 1024, canvasH = 640, doubleSided = false } = {}) {
    this.canvas = makeCanvas(canvasW, canvasH);
    this.ctx = this.canvas.getContext('2d');
    this.texture = canvasTexture(this.canvas);
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture, transparent: true, depthTest: false, depthWrite: false,
      toneMapped: false, side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.material);
    this.mesh.renderOrder = 60;
    this.mesh.visible = false;
    this.buttons = [];
    this.w = canvasW;
    this.h = canvasH;
    this.worldW = w;
    this.worldH = h;
    scene.add(this.mesh);
  }

  show() { this.mesh.visible = true; }
  hide() { this.mesh.visible = false; }
  get visible() { return this.mesh.visible; }

  draw(fn) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    this.buttons = [];
    fn(ctx, this.w, this.h, this);
    this.texture.needsUpdate = true;
  }

  button(ctx, x, y, w, h, label, action, { primary = false, color = YELLOW } = {}) {
    roundRect(ctx, x, y, w, h, 22);
    if (primary) {
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, '#ffe14d');
      g.addColorStop(1, '#ff9d1f');
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = 'rgba(255,246,224,0.07)';
    }
    ctx.fill();
    ctx.strokeStyle = primary ? 'rgba(255,255,255,0.6)' : 'rgba(255,246,224,0.24)';
    ctx.lineWidth = 3;
    ctx.stroke();
    drawText(ctx, label, x + w / 2, y + h / 2, {
      size: 34, family: DISPLAY, align: 'center',
      color: primary ? '#1a0c08' : color, spacing: 1,
    });
    this.buttons.push({ x, y, w, h, action });
  }

  /** Convert a UV hit into a button action. */
  actionAt(uv) {
    const x = uv.x * this.w;
    const y = (1 - uv.y) * this.h;
    for (const b of this.buttons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.action;
    }
    return null;
  }
}

export class VRUI {
  constructor({ renderer, camera, scene, audio, save, onStart, onRestart, onQuit, onResume, onPause }) {
    this.renderer = renderer;
    this.camera = camera;
    this.scene = scene;
    this.audio = audio;
    this.save = save;
    this.onStart = onStart;
    this.onRestart = onRestart;
    this.onQuit = onQuit;
    this.onResume = onResume;
    this.onPause = onPause;

    this.panel = new Panel(scene, 1.18, 0.74, { canvasW: 1024, canvasH: 640 });
    this.hudPanel = new Panel(scene, 0.52, 0.26, { canvasW: 1024, canvasH: 512 });
    this.bigPanel = new Panel(scene, 1.0, 0.5, { canvasW: 1024, canvasH: 512 });
    this.resultsPanel = new Panel(scene, 1.25, 0.82, { canvasW: 1024, canvasH: 672 });
    this.pausePanel = new Panel(scene, 1.0, 0.62, { canvasW: 1024, canvasH: 640 });

    this.mode = 'menu';
    this.hudState = null;
    this.countdownText = null;
    this._hudTick = 0;
    this._lastCountdown = null;
    this._pressed = new Map();
    this.pausePanel.hide();
    this.bigPanel.hide();
    this.resultsPanel.hide();
    this.hudPanel.hide();
  }

  get group() { return { visible: this.panel.visible || this.hudPanel.visible }; }

  _head() {
    const cam = this.renderer.xr.isPresenting ? this.renderer.xr.getCamera() : this.camera;
    cam.getWorldPosition(_v);
    cam.getWorldQuaternion(_q);
    return { pos: _v.clone(), quat: _q.clone() };
  }

  _place(panel, dist, dy = 0, follow = false) {
    const { pos, quat } = this._head();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
    forward.y = 0;
    if (forward.lengthSq() < 0.001) forward.set(0, 0, -1);
    forward.normalize();
    panel.mesh.position.copy(pos).addScaledVector(forward, dist);
    panel.mesh.position.y = pos.y + dy;
    // Face the panel back toward the player (PlaneGeometry's front is +Z).
    const yaw = new THREE.Euler(0, Math.atan2(-forward.x, -forward.z), 0, 'YXZ');
    panel.mesh.quaternion.setFromEuler(yaw);
    panel.follow = follow;
  }

  showMenu() {
    this.mode = 'menu';
    this.panel.show();
    this.hudPanel.hide();
    this.resultsPanel.hide();
    this.pausePanel.hide();
    this._place(this.panel, 1.75, -0.04);
    this._drawMenu();
  }

  hide() {
    this.panel.hide();
    this.hudPanel.hide();
    this.bigPanel.hide();
    this.resultsPanel.hide();
    this.pausePanel.hide();
  }

  enterGame() {
    this.mode = 'game';
    this.panel.hide();
    this.resultsPanel.hide();
    this.pausePanel.hide();
    this.bigPanel.hide();
    this.hudPanel.show();
    this.countdownText = null;
    this._placeHud();
    this._drawHud();
  }

  exitGame() {
    this.mode = 'menu';
    this.hudPanel.hide();
    this.bigPanel.hide();
    this.resultsPanel.hide();
    this.pausePanel.hide();
  }

  _placeHud() {
    const { pos, quat } = this._head();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
    this.hudPanel.mesh.position.copy(pos).addScaledVector(forward, 1.15);
    this.hudPanel.mesh.position.y += 0.24;
    this.hudPanel.mesh.quaternion.copy(quat);
  }

  /* ------------------------------------------------------------------ menu */

  _drawMenu() {
    const best = this.save?.best?.sprint || 0;
    const daily = this.save?.daily || {};
    this.panel.draw((ctx, w, h, p) => {
      ctx.fillStyle = '#0a0b13';
      roundRect(ctx, 0, 0, w, h, 28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,225,77,0.35)';
      ctx.lineWidth = 4;
      ctx.stroke();
      hazard(ctx, 0, 0, w, 18);
      hazard(ctx, 0, h - 18, w, 18);

      drawText(ctx, 'INCOMING', 54, 112, {
        size: 96, family: DISPLAY, color: YELLOW, spacing: 2,
        glow: ORANGE, glowBlur: 24, stroke: '#150a10', strokeWidth: 8,
      });
      drawText(ctx, 'EVERYTHING IS COMING AT YOU.', 56, 176, {
        size: 26, family: DISPLAY, color: 'rgba(255,246,224,0.72)', spacing: 2,
      });
      drawText(ctx, `BEST ${formatScore(best)}`, 56, 232, {
        size: 24, family: MONO, color: MINT, spacing: 2,
      });
      drawText(ctx, daily.streak ? `DAILY STREAK ${daily.streak}` : 'DAILY STREAK 0', 56 + 330, 232, {
        size: 24, family: MONO, color: 'rgba(255,246,224,0.5)', spacing: 2,
      });

      p.button(ctx, 54, 300, 420, 128, 'PLAY 60s', 'sprint', { primary: true });
      p.button(ctx, 500, 300, 470, 128, 'DAILY STORM', 'daily');

      drawText(ctx, 'CATCH WITH YOUR HANDS  ·  DUCK: CROUCH, GRIP OR PALMS UP', w / 2, 500, {
        size: 22, family: MONO, color: 'rgba(255,246,224,0.45)', align: 'center', spacing: 1,
      });
      drawText(ctx, 'PINCH A BUTTON TO START', w / 2, 566, {
        size: 20, family: MONO, color: 'rgba(255,225,77,0.6)', align: 'center', spacing: 2,
      });
    });
  }

  /* ------------------------------------------------------------------- hud */

  hud(payload, isXR = true) {
    if (!isXR) return;
    this.hudState = payload;
    const now = performance.now();
    if (now - this._hudTick < 90) return;
    this._hudTick = now;
    this._drawHud();
  }

  countdown(text) {
    this.countdownText = text;
    this._drawHud(true);
  }

  _drawHud(force = false) {
    const s = this.hudState;
    if (!s) return;
    const danger = clamp(s.danger || 0, 0, 1);
    this.hudPanel.draw((ctx, w, h, p) => {
      ctx.fillStyle = 'rgba(8,10,17,0.62)';
      roundRect(ctx, 0, 0, w, h, 26);
      ctx.fill();
      ctx.strokeStyle = danger > 0.1 ? `rgba(255,59,48,${0.3 + danger * 0.6})` : 'rgba(255,225,77,0.24)';
      ctx.lineWidth = 3;
      ctx.stroke();

      drawText(ctx, formatScore(s.score), 36, 96, {
        size: 88, family: DISPLAY, color: CREAM, spacing: -1,
      });
      drawText(ctx, 'PTS', 38, 150, {
        size: 20, family: MONO, color: 'rgba(255,246,224,0.45)', spacing: 3,
      });

      const mult = s.multiplier || 1;
      drawText(ctx, `×${mult.toFixed(1)}`, w - 36, 84, {
        size: 54, family: DISPLAY, color: s.frenzy ? YELLOW : MINT, align: 'right',
      });
      drawText(ctx, `${s.combo || 0} STREAK`, w - 36, 132, {
        size: 20, family: MONO, color: 'rgba(255,246,224,0.5)', align: 'right', spacing: 2,
      });

      // Timer bar.
      const frac = s.duration ? clamp(s.timeLeft / s.duration, 0, 1) : 0;
      ctx.fillStyle = 'rgba(255,246,224,0.12)';
      roundRect(ctx, 36, 200, w - 72, 14, 7);
      ctx.fill();
      const g = ctx.createLinearGradient(36, 0, w - 36, 0);
      g.addColorStop(0, MINT);
      g.addColorStop(0.7, YELLOW);
      g.addColorStop(1, ORANGE);
      ctx.fillStyle = g;
      roundRect(ctx, 36, 200, Math.max(8, (w - 72) * frac), 14, 7);
      ctx.fill();

      drawText(ctx, `${Math.ceil(s.timeLeft || 0)}s`, 36, 262, {
        size: 26, family: MONO, color: 'rgba(255,246,224,0.6)', spacing: 1,
      });
      if (s.best) {
        drawText(ctx, `BEST ${formatScore(s.best)}`, w - 36, 262, {
          size: 24, family: MONO, color: 'rgba(255,246,224,0.4)', align: 'right', spacing: 1,
        });
      }

      if (this.countdownText) {
        drawText(ctx, this.countdownText, w / 2, 400, {
          size: 150, family: DISPLAY, color: '#ffffff', align: 'center',
          glow: ORANGE, glowBlur: 40, stroke: '#150a10', strokeWidth: 10,
        });
      } else if (danger > 0.1) {
        drawText(ctx, 'DUCK!', w / 2, 400, {
          size: 110, family: DISPLAY, color: RED, align: 'center',
          glow: RED, glowBlur: 36, stroke: '#150a10', strokeWidth: 10,
        });
      } else if (s.ducked) {
        drawText(ctx, 'DUCKED', w / 2, 400, {
          size: 64, family: DISPLAY, color: MINT, align: 'center', spacing: 3,
        });
      } else if (s.frenzy) {
        drawText(ctx, 'FRENZY', w / 2, 400, {
          size: 76, family: DISPLAY, color: YELLOW, align: 'center', spacing: 4, glow: ORANGE, glowBlur: 30,
        });
      }
    });
  }

  /* --------------------------------------------------------------- results */

  showResults(run) {
    this.mode = 'results';
    this.hudPanel.hide();
    this.bigPanel.hide();
    this.resultsPanel.show();
    this._place(this.resultsPanel, 1.7, 0);
    this.resultsPanel.draw((ctx, w, h, p) => {
      ctx.fillStyle = '#0a0b13';
      roundRect(ctx, 0, 0, w, h, 28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,225,77,0.35)';
      ctx.lineWidth = 4;
      ctx.stroke();
      hazard(ctx, 0, 0, w, 16);
      hazard(ctx, 0, h - 16, w, 16);

      drawText(ctx, run.newBest ? 'NEW PERSONAL BEST' : 'RUN COMPLETE', 54, 84, {
        size: 26, family: MONO, color: run.newBest ? YELLOW : 'rgba(255,246,224,0.5)', spacing: 3,
      });
      drawText(ctx, formatScore(run.score), 52, 190, {
        size: 128, family: DISPLAY, color: CREAM, spacing: -2, glow: ORANGE, glowBlur: 30,
      });
      drawText(ctx, `RANK ${run.rank}  ·  ${run.title}`, 54, 262, {
        size: 28, family: DISPLAY, color: YELLOW, spacing: 2,
      });

      const stats = [
        ['CAUGHT', run.catches], ['PERFECT', run.perfects], ['DODGED', run.dodges], ['BONKS', run.bonks],
      ];
      const cw = (w - 108) / 4;
      stats.forEach(([k, v], i) => {
        const x = 54 + cw * i;
        drawText(ctx, String(v), x + cw / 2, 372, {
          size: 58, family: DISPLAY, color: CREAM, align: 'center',
        });
        drawText(ctx, k, x + cw / 2, 420, {
          size: 18, family: MONO, color: 'rgba(255,246,224,0.45)', align: 'center', spacing: 2,
        });
      });

      if (run.topCatch) {
        drawText(ctx, `BEST CATCH: ${run.topCatch.label}  +${formatScore(run.topCatch.points)}`, 54, 486, {
          size: 24, family: MONO, color: MINT, spacing: 1,
        });
      }

      p.button(ctx, 54, 540, 430, 96, 'PLAY AGAIN', 'again', { primary: true });
      p.button(ctx, 504, 540, 486, 96, 'MENU', 'menu');
    });
  }

  showPause() {
    this.mode = 'paused';
    this.pausePanel.show();
    this._place(this.pausePanel, 1.35, 0);
    this.pausePanel.draw((ctx, w, h, p) => {
      ctx.fillStyle = '#0a0b13';
      roundRect(ctx, 0, 0, w, h, 28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,225,77,0.3)';
      ctx.lineWidth = 4;
      ctx.stroke();
      hazard(ctx, 0, 0, w, 16);
      hazard(ctx, 0, h - 16, w, 16);

      drawText(ctx, 'PAUSED', 54, 110, {
        size: 74, family: DISPLAY, color: YELLOW, spacing: 4,
      });
      drawText(ctx, 'TAKE A BREATH. THE STORM WILL WAIT.', 56, 172, {
        size: 22, family: MONO, color: 'rgba(255,246,224,0.5)', spacing: 1,
      });
      p.button(ctx, 54, 240, 900, 104, 'RESUME', 'resume', { primary: true });
      p.button(ctx, 54, 372, 430, 96, 'RESTART', 'restart');
      p.button(ctx, 524, 372, 430, 96, 'QUIT', 'quit');
    });
  }

  hidePause() {
    this.pausePanel.hide();
    this.mode = 'game';
  }

  setFrenzy() { /* HUD reads state.frenzy */ }
  setLives() { /* not used */ }

  /* ---------------------------------------------------------------- input */

  update(dt, pointers = [], gaze = null, ctx = {}) {
    if (!this.renderer.xr.isPresenting) return;
    if (this.mode === 'game') {
      this._placeHud();
    } else if (this.mode === 'paused') {
      this._place(this.pausePanel, 1.35, 0);
    }

    const active = [this.panel, this.resultsPanel, this.pausePanel].filter((p) => p.visible);
    if (!active.length) return;

    for (const ptr of pointers) {
      if (!ptr) continue;
      const pressed = !!(ptr.pressed || ptr.justSelected);
      const was = this._pressed.get(ptr.id) || false;
      this._pressed.set(ptr.id, pressed);
      if (!pressed || was) continue;
      const origin = ptr.origin;
      const dir = ptr.direction;
      if (!origin || !dir) continue;
      const ray = new THREE.Raycaster(origin, dir, 0.05, 30);
      for (const panel of active) {
        const hit = ray.intersectObject(panel.mesh, false)[0];
        if (!hit || !hit.uv) continue;
        const action = panel.actionAt(hit.uv);
        if (!action) continue;
        this._do(action, ptr);
        break;
      }
    }
  }

  _do(action, ptr) {
    this.audio?.uiSelect();
    switch (action) {
      case 'sprint': this.onStart?.('sprint'); break;
      case 'daily': this.onStart?.('daily'); break;
      case 'again': this.onRestart?.(); break;
      case 'menu': this.onQuit?.(); break;
      case 'share': this.onShare?.(); break;
      case 'resume': this.onResume?.(); break;
      case 'restart': this.onRestart?.(); break;
      case 'quit': this.onQuit?.(); break;
      default: break;
    }
  }
}
