import * as THREE from 'three';

/**
 * Lightweight device diagnostics for the Quest pass.
 * Reads renderer.info (draw calls / triangles / memory), tracks FPS, and
 * reports hand-tracking + glove state. No external profiling dependency.
 */
export class Diagnostics {
  constructor(renderer) {
    this.renderer = renderer;
    this.fps = 0;
    this.ms = 0;
    this.frames = 0;
    this.acc = 0;
    this.worstMs = 0;
    this.samples = 0;
    this._size = new THREE.Vector2();
  }

  tick(dt) {
    this.frames++;
    this.acc += dt;
    this.samples++;
    this.worstMs = Math.max(this.worstMs, dt * 1000);
    if (this.acc >= 0.5) {
      this.fps = this.frames / this.acc;
      this.ms = (this.acc * 1000) / this.frames;
      this.frames = 0;
      this.acc = 0;
    }
  }

  resetWorst() {
    this.worstMs = 0;
  }

  snapshot({ game, input, inXR } = {}) {
    const info = this.renderer.info;
    this.renderer.getDrawingBufferSize(this._size);
    const mem = typeof performance !== 'undefined' && performance.memory
      ? {
        used: Math.round(performance.memory.usedJSHeapSize / 1048576),
        total: Math.round(performance.memory.jsHeapSizeLimit / 1048576),
      }
      : null;
    const hands = input?._handVisuals?.size || 0;
    const controllers = input?._ctrlVisuals?.size || 0;
    const gloves = [...(input?._handVisuals?.values() || []), ...(input?._ctrlVisuals?.values() || [])]
      .filter((v) => v.glove).length;
    const ua = navigator.userAgent || '';
    const quest = /OculusBrowser|Quest/i.test(ua);
    const calls = info.render.calls;
    const triangles = info.render.triangles;
    const warnings = [];
    if (this.fps && this.fps < 60) warnings.push(`FPS ${this.fps.toFixed(0)} — below 60`);
    if (calls > 180) warnings.push(`${calls} draw calls — trim gloves/effects`);
    if (quest && !inXR) warnings.push('Quest browser: tap Enter VR for real numbers');
    if (quest && inXR && !input?.hasHands) warnings.push('Hand tracking off — using controllers');

    return {
      fps: this.fps,
      ms: this.ms,
      worstMs: this.worstMs,
      calls,
      triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length || 0,
      width: this._size.x,
      height: this._size.y,
      pixelRatio: this.renderer.getPixelRatio(),
      xr: !!inXR,
      quest,
      hands,
      controllers,
      gloves,
      handTracking: !!input?.hasHands,
      orbs: game?.orbs?.length || 0,
      state: game?.state || '—',
      memory: mem,
      warnings,
      ua,
      time: new Date().toISOString(),
    };
  }

  report(s) {
    const lines = [
      'INCOMING device check',
      `time: ${s.time}`,
      `fps: ${s.fps?.toFixed(1)} (${s.ms?.toFixed(2)} ms avg, worst ${s.worstMs?.toFixed(1)} ms)`,
      `draw calls: ${s.calls} · triangles: ${s.triangles}`,
      `buffer: ${s.width}x${s.height} @${s.pixelRatio}x`,
      `xr: ${s.xr} · quest: ${s.quest} · state: ${s.state}`,
      `hands: ${s.hands} (tracking ${s.handTracking}) · controllers: ${s.controllers} · gloves: ${s.gloves}`,
      `geometry: ${s.geometries} · textures: ${s.textures} · programs: ${s.programs}`,
      s.memory ? `heap: ${s.memory.used} / ${s.memory.total} MB` : 'heap: n/a',
      s.warnings.length ? `warnings: ${s.warnings.join(' | ')}` : 'warnings: none',
      `ua: ${s.ua}`,
    ];
    return lines.join('\n');
  }
}
