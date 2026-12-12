import * as THREE from 'three';
import { clamp, glowTexture, makeCanvas, canvasTexture, drawText, DISPLAY } from './utils.js';

const _v = new THREE.Vector3();

/** Cheap pooled-ish sprite FX. Everything is world-space so it reads in VR. */
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.rings = [];
    this.texts = [];
    this.queue = [];
  }

  burst(position, color = '#ffe14d', { count = 18, speed = 3.2, size = 0.09, life = 0.6 } = {}) {
    const tex = glowTexture(color, 1);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex, color: 0xffffff, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 1,
      });
      const s = new THREE.Sprite(mat);
      s.position.copy(position);
      const scale = size * (0.5 + Math.random());
      s.scale.setScalar(scale);
      this.scene.add(s);
      const dir = new THREE.Vector3(
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
      ).normalize().multiplyScalar(speed * (0.35 + Math.random() * 0.9));
      this.particles.push({
        sprite: s, vel: dir, life, maxLife: life, scale,
        gravity: -2.4, drag: 2.2,
      });
    }
  }

  ring(position, color = '#ffe14d', { size = 0.6, life = 0.45, speed = 3.2 } = {}) {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture(color, 0.5), color: 0xffffff, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9,
    });
    const s = new THREE.Sprite(mat);
    s.position.copy(position);
    s.scale.setScalar(size);
    this.scene.add(s);
    this.rings.push({ sprite: s, life, maxLife: life, size, speed });
  }

  text(position, str, color = '#ffe14d', { size = 0.5, life = 0.8, rise = 0.5 } = {}) {
    const key = `${str}|${color}`;
    if (!this._textCache) this._textCache = new Map();
    let tex = this._textCache.get(key);
    if (!tex) {
      const W = 512;
      const H = 128;
      const c = makeCanvas(W, H);
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, W, H);
      drawText(ctx, str, W / 2, H / 2, {
        size: 68, family: DISPLAY, color, align: 'center', baseline: 'middle',
        glow: '#12060a', glowBlur: 20, stroke: '#160a10', strokeWidth: 10, spacing: 1,
      });
      tex = canvasTexture(c);
      if (this._textCache.size > 60) {
        const first = this._textCache.keys().next().value;
        this._textCache.get(first)?.dispose();
        this._textCache.delete(first);
      }
      this._textCache.set(key, tex);
    }
    const mat = new THREE.SpriteMaterial({
      map: tex, transparent: true, depthWrite: false, depthTest: false, opacity: 1,
    });
    const s = new THREE.Sprite(mat);
    s.position.copy(position);
    s.scale.set(size, size * 0.25, 1);
    s.renderOrder = 40;
    this.scene.add(s);
    this.texts.push({ sprite: s, life, maxLife: life, rise, size });
  }

  update(dt, camera) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.sprite);
        p.sprite.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.vel.multiplyScalar(1 - clamp(p.drag * dt, 0, 0.9));
      p.sprite.position.addScaledVector(p.vel, dt);
      const k = p.life / p.maxLife;
      p.sprite.material.opacity = k;
      p.sprite.scale.setScalar(p.scale * (0.5 + k * 0.8));
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.sprite);
        r.sprite.material.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const u = 1 - r.life / r.maxLife;
      r.sprite.scale.setScalar(r.size * (0.3 + u * 1.9));
      r.sprite.material.opacity = (1 - u) * 0.9;
      if (camera) r.sprite.quaternion.copy(camera.quaternion);
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.sprite);
        t.sprite.material.dispose();
        this.texts.splice(i, 1);
        continue;
      }
      const u = 1 - t.life / t.maxLife;
      t.sprite.position.y += t.rise * dt * (1 - u);
      t.sprite.material.opacity = u < 0.15 ? u / 0.15 : (1 - u) * 1.4;
      const pop = 0.85 + Math.sin(Math.min(1, u * 4) * Math.PI * 0.5) * 0.35;
      t.sprite.scale.set(t.size * pop, t.size * 0.25 * pop, 1);
      if (camera) t.sprite.quaternion.copy(camera.quaternion);
    }
  }

  clear() {
    for (const p of this.particles) { this.scene.remove(p.sprite); p.sprite.material.dispose(); }
    for (const r of this.rings) { this.scene.remove(r.sprite); r.sprite.material.dispose(); }
    for (const t of this.texts) { this.scene.remove(t.sprite); t.sprite.material.dispose(); }
    this.particles = []; this.rings = []; this.texts = [];
  }
}
