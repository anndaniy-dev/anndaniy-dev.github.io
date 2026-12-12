import * as THREE from 'three';
import { TAU, clamp, lerp, makeCanvas, canvasTexture, glowTexture, drawText, DISPLAY } from './utils.js';

/* --------------------------------------------------------------- materials */

const matCache = new Map();

function mat(color, o = {}) {
  const roughness = o.roughness ?? 0.74;
  const metalness = o.metalness ?? 0.04;
  const emissive = o.emissive ?? 0x000000;
  const key = `${color}|${roughness}|${metalness}|${emissive}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color, roughness, metalness, flatShading: o.flat !== false,
    emissive, emissiveIntensity: o.emissiveIntensity ?? 1,
  });
  matCache.set(key, m);
  return m;
}

const texCache = new Map();

function texMat(kind) {
  if (texCache.has(kind)) return texCache.get(kind);
  const m = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.02, flatShading: false });
  const c = makeCanvas(256, 128);
  const ctx = c.getContext('2d');
  if (kind === 'melon') {
    ctx.fillStyle = '#3c9a45';
    ctx.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 13; i++) {
      const x = i * 20 + 4;
      ctx.fillStyle = i % 2 ? '#175c25' : '#226e2c';
      ctx.beginPath();
      ctx.moveTo(x - 5, 0);
      ctx.bezierCurveTo(x + 8, 40, x - 8, 86, x + 4, 128);
      ctx.lineTo(x + 14, 128);
      ctx.bezierCurveTo(x + 2, 86, x + 18, 40, x + 5, 0);
      ctx.fill();
    }
    m.map = canvasTexture(c);
    m.color.setHex(0xffffff);
  } else if (kind === 'ball') {
    ctx.fillStyle = '#d86a1f';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#24120a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 64); ctx.lineTo(256, 64);
    ctx.moveTo(64, 0); ctx.lineTo(64, 128);
    ctx.moveTo(192, 0); ctx.lineTo(192, 128);
    ctx.stroke();
    ctx.strokeStyle = '#2d170d';
    ctx.lineWidth = 4;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      for (let x = 0; x < 256; x += 8) {
        const y = 64 + Math.sin((x / 256) * Math.PI * 2 + i * 1.3) * (48 - i * 3);
        ctx.lineTo(x, 64 + (y - 64) * 0.35);
      }
      ctx.stroke();
    }
    m.map = canvasTexture(c);
    m.color.setHex(0xffffff);
  } else if (kind === 'screen') {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#0bf0ff');
    g.addColorStop(0.55, '#0a7f9c');
    g.addColorStop(1, '#03202b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    for (let y = 0; y < 128; y += 5) ctx.fillRect(0, y, 256, 2);
    drawText(ctx, 'LIVE', 14, 22, { size: 20, family: DISPLAY, color: '#fff6e0', glow: '#ff5a1f' });
    m.map = canvasTexture(c);
    m.color.setHex(0xffffff);
    m.emissive.setHex(0x1b4d63);
    m.emissiveIntensity = 1.2;
  }
  texCache.set(kind, m);
  return m;
}

/* --------------------------------------------------------------- geometry */

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 14, 10),
  sphereLo: new THREE.SphereGeometry(1, 10, 7),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  cone: new THREE.ConeGeometry(1, 1, 12),
  torus: new THREE.TorusGeometry(1, 0.14, 8, 22),
  ring: new THREE.RingGeometry(0.82, 1, 48),
};

function part(geometry, color, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], opts, material } = {}) {
  const m = new THREE.Mesh(geometry, material || mat(color, opts));
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  m.scale.set(scale[0], scale[1], scale[2]);
  return m;
}

function group(...parts) {
  const g = new THREE.Group();
  for (const p of parts) if (p) g.add(p);
  return g;
}

/* ------------------------------------------------------------------ models */

function melon() {
  const g = group(
    part(GEO.sphere, 0xffffff, { scale: [0.34, 0.31, 0.4], material: texMat('melon') }),
    part(GEO.cyl, 0x2c6b2f, { pos: [0, 0.32, 0], scale: [0.03, 0.1, 0.03] }),
  );
  return g;
}

function shoe() {
  return group(
    part(GEO.box, 0xf4efe2, { pos: [0, -0.075, 0], scale: [0.52, 0.09, 0.22] }),
    part(GEO.box, 0xd93d2a, { pos: [0.02, 0.015, 0], scale: [0.4, 0.16, 0.19] }),
    part(GEO.sphere, 0xf4efe2, { pos: [0.2, 0.0, 0], scale: [0.11, 0.09, 0.1] }),
    part(GEO.box, 0xf4efe2, { pos: [0.02, 0.1, 0], scale: [0.3, 0.02, 0.13] }),
    part(GEO.box, 0x1c1c22, { pos: [-0.16, 0.1, 0], scale: [0.16, 0.03, 0.14] }),
  );
}

function rubberDuck() {
  return group(
    part(GEO.sphere, 0xffd21f, { pos: [0, -0.02, 0.02], scale: [0.22, 0.19, 0.28] }),
    part(GEO.sphere, 0xffd21f, { pos: [0, 0.14, 0.16], scale: [0.13, 0.13, 0.13] }),
    part(GEO.cone, 0xff7a1a, { pos: [0, 0.13, 0.31], rot: [Math.PI / 2, 0, 0], scale: [0.06, 0.12, 0.06] }),
    part(GEO.sphere, 0x16161c, { pos: [0.065, 0.19, 0.25], scale: [0.022, 0.022, 0.022] }),
    part(GEO.sphere, 0x16161c, { pos: [-0.065, 0.19, 0.25], scale: [0.022, 0.022, 0.022] }),
    part(GEO.box, 0xffb31f, { pos: [0, -0.05, -0.18], scale: [0.17, 0.06, 0.14] }),
  );
}

function toaster() {
  return group(
    part(GEO.box, 0xd9dde3, { pos: [0, 0, 0], scale: [0.38, 0.26, 0.24], opts: { metalness: 0.55, roughness: 0.36 } }),
    part(GEO.box, 0x2b2f36, { pos: [-0.08, 0.135, 0], scale: [0.12, 0.02, 0.17] }),
    part(GEO.box, 0x2b2f36, { pos: [0.08, 0.135, 0], scale: [0.12, 0.02, 0.17] }),
    part(GEO.box, 0xff5a1f, { pos: [0.2, 0.0, 0.1], scale: [0.02, 0.07, 0.03] }),
    part(GEO.box, 0x2b2f36, { pos: [-0.13, -0.14, 0], scale: [0.05, 0.03, 0.05] }),
    part(GEO.box, 0x2b2f36, { pos: [0.13, -0.14, 0], scale: [0.05, 0.03, 0.05] }),
  );
}

function tv() {
  return group(
    part(GEO.box, 0x22262f, { pos: [0, 0, 0], scale: [0.58, 0.42, 0.18] }),
    part(GEO.box, 0x0b141c, { pos: [0, 0.01, 0.1], scale: [0.47, 0.31, 0.01], material: texMat('screen') }),
    part(GEO.box, 0x11141a, { pos: [0.24, 0.02, 0.095], scale: [0.05, 0.22, 0.01] }),
    part(GEO.cyl, 0x8b93a1, { pos: [-0.22, -0.22, 0], scale: [0.02, 0.22, 0.02], rot: [0, 0, 0.5] }),
    part(GEO.cyl, 0x8b93a1, { pos: [0.16, -0.22, 0], scale: [0.02, 0.22, 0.02], rot: [0, 0, -0.5] }),
    part(GEO.cyl, 0x333a45, { pos: [0.2, 0.27, 0.02], scale: [0.012, 0.3, 0.012], rot: [0, 0, -0.3] }),
  );
}

function fridge() {
  const g = group(
    part(GEO.box, 0xe8e3d2, { pos: [0, 0, 0], scale: [0.78, 1.6, 0.68] }),
    part(GEO.box, 0xc9c3b2, { pos: [0, 0.38, 0.35], scale: [0.74, 0.02, 0.01] }),
    part(GEO.box, 0xb9b3a2, { pos: [0, -0.02, 0.35], scale: [0.74, 0.02, 0.01] }),
    part(GEO.box, 0x4a4f58, { pos: [0.29, 0.72, 0.38], scale: [0.05, 0.16, 0.05] }),
    part(GEO.box, 0x4a4f58, { pos: [0.29, -0.08, 0.38], scale: [0.05, 0.2, 0.05] }),
    part(GEO.box, 0xff5a1f, { pos: [-0.22, -0.42, 0.36], scale: [0.13, 0.17, 0.01] }),
    part(GEO.box, 0x3cf0c0, { pos: [-0.08, -0.55, 0.36], scale: [0.07, 0.07, 0.01] }),
    part(GEO.box, 0xffe14d, { pos: [0.06, -0.32, 0.36], scale: [0.1, 0.06, 0.01] }),
    part(GEO.box, 0x22262f, { pos: [0, -0.82, 0], scale: [0.7, 0.05, 0.6] }),
  );
  return g;
}

function piano() {
  const g = group(
    part(GEO.box, 0x16161d, { pos: [0, 0, 0], scale: [1.24, 0.48, 0.66] }),
    part(GEO.box, 0x22222c, { pos: [0, 0.27, -0.02], scale: [1.3, 0.06, 0.72] }),
    part(GEO.box, 0xf7f1de, { pos: [0, 0.11, 0.31], scale: [0.92, 0.07, 0.18] }),
    part(GEO.box, 0x101014, { pos: [0.06, 0.16, 0.34], scale: [0.7, 0.06, 0.11] }),
    part(GEO.box, 0x16161d, { pos: [0.28, 0.18, 0.03], scale: [0.03, 0.28, 0.5] }),
    part(GEO.cyl, 0x16161d, { pos: [-0.5, -0.42, 0.24], scale: [0.05, 0.42, 0.05] }),
    part(GEO.cyl, 0x16161d, { pos: [0.5, -0.42, 0.24], scale: [0.05, 0.42, 0.05] }),
    part(GEO.cyl, 0x16161d, { pos: [-0.5, -0.42, -0.24], scale: [0.05, 0.42, 0.05] }),
    part(GEO.cyl, 0x16161d, { pos: [0.5, -0.42, -0.24], scale: [0.05, 0.42, 0.05] }),
    part(GEO.box, 0xf7f1de, { pos: [0, 0.44, -0.08], scale: [0.75, 0.26, 0.02], rot: [-0.16, 0, 0] }),
  );
  return g;
}

function anvil() {
  return group(
    part(GEO.box, 0x565c66, { pos: [0, -0.28, 0], scale: [0.5, 0.16, 0.36], opts: { metalness: 0.7, roughness: 0.42 } }),
    part(GEO.box, 0x3f444c, { pos: [0, -0.1, 0], scale: [0.3, 0.2, 0.26], opts: { metalness: 0.7, roughness: 0.42 } }),
    part(GEO.box, 0x5b626d, { pos: [0, 0.12, 0], scale: [0.8, 0.2, 0.34], opts: { metalness: 0.75, roughness: 0.36 } }),
    part(GEO.cone, 0x5b626d, { pos: [0.55, 0.12, 0], rot: [0, 0, -Math.PI / 2], scale: [0.14, 0.34, 0.14], opts: { metalness: 0.75, roughness: 0.36 } }),
    part(GEO.box, 0x5b626d, { pos: [-0.42, 0.12, 0], scale: [0.2, 0.16, 0.3], opts: { metalness: 0.75, roughness: 0.36 } }),
  );
}

function safe() {
  return group(
    part(GEO.box, 0x5d6b5a, { pos: [0, 0, 0], scale: [0.72, 0.72, 0.56], opts: { metalness: 0.5, roughness: 0.5 } }),
    part(GEO.box, 0x4a5747, { pos: [0, 0, 0.3], scale: [0.64, 0.64, 0.04] }),
    part(GEO.cyl, 0xd8c079, { pos: [0, 0.06, 0.34], rot: [Math.PI / 2, 0, 0], scale: [0.12, 0.04, 0.12], opts: { metalness: 0.9, roughness: 0.25 } }),
    part(GEO.box, 0xd8c079, { pos: [0.24, -0.1, 0.35], scale: [0.05, 0.26, 0.05], opts: { metalness: 0.9, roughness: 0.25 } }),
    part(GEO.box, 0x22262f, { pos: [-0.26, -0.4, 0], scale: [0.1, 0.08, 0.1] }),
    part(GEO.box, 0x22262f, { pos: [0.26, -0.4, 0], scale: [0.1, 0.08, 0.1] }),
  );
}

function chicken() {
  return group(
    part(GEO.sphere, 0xf5f1e6, { pos: [0, 0, 0], scale: [0.22, 0.24, 0.28] }),
    part(GEO.sphere, 0xf5f1e6, { pos: [0, 0.25, 0.14], scale: [0.14, 0.14, 0.14] }),
    part(GEO.cone, 0xffa21f, { pos: [0, 0.24, 0.29], rot: [Math.PI / 2, 0, 0], scale: [0.05, 0.11, 0.05] }),
    part(GEO.box, 0xe03a2f, { pos: [0, 0.38, 0.13], scale: [0.04, 0.07, 0.09] }),
    part(GEO.box, 0xe03a2f, { pos: [0, 0.35, 0.17], scale: [0.03, 0.05, 0.06] }),
    part(GEO.sphere, 0x16161c, { pos: [0.09, 0.29, 0.2], scale: [0.018, 0.018, 0.018] }),
    part(GEO.sphere, 0x16161c, { pos: [-0.09, 0.29, 0.2], scale: [0.018, 0.018, 0.018] }),
    part(GEO.sphere, 0xe8e2d2, { pos: [0.2, 0.02, 0], scale: [0.05, 0.16, 0.2] }),
    part(GEO.sphere, 0xe8e2d2, { pos: [-0.2, 0.02, 0], scale: [0.05, 0.16, 0.2] }),
    part(GEO.cyl, 0xffa21f, { pos: [0.07, -0.28, 0.02], scale: [0.015, 0.14, 0.015] }),
    part(GEO.cyl, 0xffa21f, { pos: [-0.07, -0.28, 0.02], scale: [0.015, 0.14, 0.015] }),
  );
}

function fish() {
  return group(
    part(GEO.sphere, 0x2e9fd6, { pos: [0, 0, 0], scale: [0.16, 0.24, 0.32] }),
    part(GEO.cone, 0x2277a8, { pos: [0, 0, -0.36], rot: [-Math.PI / 2, 0, 0], scale: [0.18, 0.24, 0.06] }),
    part(GEO.cone, 0x36b3e8, { pos: [0, 0.22, 0.06], rot: [0, 0, 0], scale: [0.1, 0.18, 0.03] }),
    part(GEO.sphere, 0xf7f4ea, { pos: [0.1, 0.08, 0.22], scale: [0.035, 0.035, 0.02] }),
    part(GEO.sphere, 0x10131a, { pos: [0.11, 0.08, 0.235], scale: [0.018, 0.018, 0.012] }),
    part(GEO.sphere, 0x1b6d96, { pos: [0, 0, 0.1], scale: [0.14, 0.2, 0.2], opts: { opacity: 1 } }),
  );
}

function cactus() {
  return group(
    part(GEO.cyl, 0xb5623b, { pos: [0, -0.36, 0], scale: [0.19, 0.18, 0.19] }),
    part(GEO.cyl, 0x2f8f4f, { pos: [0, 0.05, 0], scale: [0.09, 0.52, 0.09] }),
    part(GEO.cyl, 0x2f8f4f, { pos: [0.14, 0.06, 0], rot: [0, 0, -0.5], scale: [0.06, 0.26, 0.06] }),
    part(GEO.cyl, 0x2f8f4f, { pos: [0.19, 0.18, 0], scale: [0.06, 0.14, 0.06] }),
    part(GEO.cyl, 0x2f8f4f, { pos: [-0.13, 0.0, 0], rot: [0, 0, 0.5], scale: [0.055, 0.22, 0.055] }),
    part(GEO.cyl, 0x2f8f4f, { pos: [-0.18, 0.1, 0], scale: [0.055, 0.12, 0.055] }),
    part(GEO.sphere, 0xff5a8a, { pos: [0, 0.55, 0], scale: [0.05, 0.05, 0.05] }),
  );
}

function trafficCone() {
  return group(
    part(GEO.box, 0x2e3138, { pos: [0, -0.24, 0], scale: [0.46, 0.05, 0.46] }),
    part(GEO.cone, 0xff5a1f, { pos: [0, 0.02, 0], scale: [0.27, 0.5, 0.27] }),
    part(GEO.cyl, 0xf7f1de, { pos: [0, 0.0, 0], scale: [0.19, 0.07, 0.19] }),
  );
}

function bowlingBall() {
  return group(
    part(GEO.sphere, 0x1b2a6b, { pos: [0, 0, 0], scale: [0.28, 0.28, 0.28], opts: { roughness: 0.24, metalness: 0.15 } }),
    part(GEO.sphere, 0x080b14, { pos: [0.07, 0.1, 0.24], scale: [0.045, 0.045, 0.03] }),
    part(GEO.sphere, 0x080b14, { pos: [-0.07, 0.14, 0.22], scale: [0.04, 0.04, 0.03] }),
    part(GEO.sphere, 0x080b14, { pos: [0, 0.02, 0.27], scale: [0.04, 0.04, 0.03] }),
  );
}

function cake() {
  return group(
    part(GEO.cyl, 0xe8b8a0, { pos: [0, -0.02, 0], scale: [0.3, 0.26, 0.3] }),
    part(GEO.cyl, 0xf7d9c9, { pos: [0, 0.08, 0], scale: [0.305, 0.12, 0.305] }),
    part(GEO.torus, 0xff6f9c, { pos: [0, 0.16, 0], rot: [Math.PI / 2, 0, 0], scale: [0.3, 0.3, 0.3] }),
    part(GEO.cyl, 0x9fe8ff, { pos: [0, 0.28, 0], scale: [0.02, 0.12, 0.02] }),
    part(GEO.sphere, 0xffc247, { pos: [0, 0.37, 0], scale: [0.03, 0.045, 0.03], opts: { emissive: 0xff7a1a, emissiveIntensity: 2 } }),
    part(GEO.sphere, 0xe03a2f, { pos: [0.16, 0.17, 0.13], scale: [0.035, 0.035, 0.035] }),
    part(GEO.sphere, 0xe03a2f, { pos: [-0.15, 0.17, -0.12], scale: [0.035, 0.035, 0.035] }),
  );
}

function burger() {
  return group(
    part(GEO.cyl, 0xe8b26a, { pos: [0, -0.16, 0], scale: [0.24, 0.1, 0.24] }),
    part(GEO.cyl, 0x5d3722, { pos: [0, -0.07, 0], scale: [0.25, 0.08, 0.25] }),
    part(GEO.box, 0xffc21f, { pos: [0.02, -0.02, 0], scale: [0.34, 0.02, 0.3], rot: [0, 0.4, 0.08] }),
    part(GEO.torus, 0x3f9b3a, { pos: [0, 0.03, 0], rot: [Math.PI / 2, 0, 0], scale: [0.24, 0.24, 0.24] }),
    part(GEO.cyl, 0xe03a2f, { pos: [0, 0.07, 0], scale: [0.23, 0.03, 0.23] }),
    part(GEO.sphere, 0xe8b26a, { pos: [0, 0.1, 0], scale: [0.25, 0.16, 0.25] }),
    part(GEO.sphere, 0xfff3d6, { pos: [0, 0.22, 0], scale: [0.012, 0.012, 0.012] }),
    part(GEO.sphere, 0xfff3d6, { pos: [0.09, 0.2, 0.06], scale: [0.01, 0.01, 0.01] }),
  );
}

function clock() {
  return group(
    part(GEO.cyl, 0xe03a2f, { pos: [0, 0, 0], rot: [Math.PI / 2, 0, 0], scale: [0.3, 0.14, 0.3] }),
    part(GEO.cyl, 0xfff3d6, { pos: [0, 0, 0.08], rot: [Math.PI / 2, 0, 0], scale: [0.24, 0.01, 0.24] }),
    part(GEO.box, 0x16161c, { pos: [0, 0.06, 0.095], scale: [0.02, 0.14, 0.01] }),
    part(GEO.box, 0x16161c, { pos: [0.05, -0.02, 0.095], scale: [0.12, 0.02, 0.01], rot: [0, 0, -0.4] }),
    part(GEO.sphere, 0xe03a2f, { pos: [-0.2, 0.2, 0], scale: [0.06, 0.05, 0.06] }),
    part(GEO.sphere, 0xe03a2f, { pos: [0.2, 0.2, 0], scale: [0.06, 0.05, 0.06] }),
    part(GEO.box, 0x16161c, { pos: [-0.14, -0.3, 0], scale: [0.04, 0.14, 0.04], rot: [0, 0, 0.25] }),
    part(GEO.box, 0x16161c, { pos: [0.14, -0.3, 0], scale: [0.04, 0.14, 0.04], rot: [0, 0, -0.25] }),
  );
}

function guitar() {
  return group(
    part(GEO.sphere, 0xb4552a, { pos: [0, -0.1, 0], scale: [0.24, 0.29, 0.11] }),
    part(GEO.sphere, 0xb4552a, { pos: [0, 0.16, 0], scale: [0.17, 0.16, 0.1] }),
    part(GEO.cyl, 0x2a160c, { pos: [0, -0.05, 0.105], rot: [Math.PI / 2, 0, 0], scale: [0.08, 0.01, 0.08] }),
    part(GEO.box, 0x7a3a1c, { pos: [0, 0.44, 0], scale: [0.09, 0.44, 0.06] }),
    part(GEO.box, 0x2a160c, { pos: [0, 0.68, 0], scale: [0.12, 0.1, 0.05] }),
    part(GEO.box, 0xf7f1de, { pos: [0, -0.34, 0.12], scale: [0.16, 0.03, 0.02] }),
    part(GEO.box, 0x16161c, { pos: [0, 0.44, 0.035], scale: [0.07, 0.42, 0.01] }),
  );
}

function suitcase() {
  return group(
    part(GEO.box, 0x9a6a3a, { pos: [0, 0, 0], scale: [0.5, 0.38, 0.2] }),
    part(GEO.box, 0x6f4726, { pos: [-0.15, 0, 0], scale: [0.07, 0.4, 0.21] }),
    part(GEO.box, 0x6f4726, { pos: [0.15, 0, 0], scale: [0.07, 0.4, 0.21] }),
    part(GEO.torus, 0x4a3420, { pos: [0, 0.2, 0], rot: [0, 0, 0], scale: [0.1, 0.07, 0.1] }),
    part(GEO.box, 0xc9b06a, { pos: [0, -0.2, 0.1], scale: [0.1, 0.04, 0.02] }),
    part(GEO.box, 0x4a3420, { pos: [-0.24, -0.19, 0], scale: [0.05, 0.05, 0.21] }),
    part(GEO.box, 0x4a3420, { pos: [0.24, -0.19, 0], scale: [0.05, 0.05, 0.21] }),
  );
}

function teddy() {
  return group(
    part(GEO.sphere, 0x9a6a42, { pos: [0, -0.1, 0], scale: [0.19, 0.22, 0.16] }),
    part(GEO.sphere, 0x9a6a42, { pos: [0, 0.18, 0], scale: [0.16, 0.15, 0.14] }),
    part(GEO.sphere, 0x9a6a42, { pos: [0.12, 0.31, 0], scale: [0.055, 0.055, 0.045] }),
    part(GEO.sphere, 0x9a6a42, { pos: [-0.12, 0.31, 0], scale: [0.055, 0.055, 0.045] }),
    part(GEO.sphere, 0xe8c7a8, { pos: [0, 0.14, 0.12], scale: [0.07, 0.06, 0.05] }),
    part(GEO.sphere, 0x16161c, { pos: [0.045, 0.06, 0.125], scale: [0.018, 0.018, 0.012] }),
    part(GEO.sphere, 0x9a6a42, { pos: [0.17, -0.16, 0], scale: [0.07, 0.15, 0.07] }),
    part(GEO.sphere, 0x9a6a42, { pos: [-0.17, -0.16, 0], scale: [0.07, 0.15, 0.07] }),
    part(GEO.sphere, 0x9a6a42, { pos: [0.09, -0.35, 0], scale: [0.07, 0.09, 0.07] }),
    part(GEO.sphere, 0x9a6a42, { pos: [-0.09, -0.35, 0], scale: [0.07, 0.09, 0.07] }),
  );
}

function goldenToilet() {
  return group(
    part(GEO.box, 0xd9a21b, { pos: [0, 0.12, -0.2], scale: [0.4, 0.34, 0.2], opts: { metalness: 0.9, roughness: 0.18 } }),
    part(GEO.cyl, 0xd9a21b, { pos: [0, -0.16, 0], scale: [0.22, 0.24, 0.26], opts: { metalness: 0.9, roughness: 0.18 } }),
    part(GEO.torus, 0xffd34d, { pos: [0, 0.0, 0], rot: [Math.PI / 2, 0, 0], scale: [0.22, 0.22, 0.22], opts: { metalness: 0.95, roughness: 0.12 } }),
    part(GEO.box, 0xd9a21b, { pos: [0, 0.2, -0.24], scale: [0.36, 0.06, 0.16], opts: { metalness: 0.9, roughness: 0.18 } }),
    part(GEO.box, 0xffd34d, { pos: [0, 0.03, -0.22], scale: [0.06, 0.04, 0.03], opts: { metalness: 0.95, roughness: 0.12 } }),
    part(GEO.cyl, 0xd9a21b, { pos: [0, -0.35, 0], scale: [0.16, 0.15, 0.2], opts: { metalness: 0.9, roughness: 0.18 } }),
  );
}

function printer() {
  return group(
    part(GEO.box, 0xd9d2c0, { pos: [0, 0, 0], scale: [0.54, 0.3, 0.42] }),
    part(GEO.box, 0xb8b09c, { pos: [0, 0.16, 0], scale: [0.5, 0.03, 0.38] }),
    part(GEO.box, 0xf7f3e8, { pos: [0, 0.23, 0.02], scale: [0.4, 0.02, 0.3], rot: [0.1, 0, 0] }),
    part(GEO.box, 0xf7f3e8, { pos: [0.06, 0.36, 0.04], scale: [0.4, 0.16, 0.02], rot: [-0.25, 0, 0] }),
    part(GEO.box, 0x2b2f36, { pos: [0, -0.02, 0.215], scale: [0.22, 0.05, 0.01] }),
    part(GEO.sphere, 0x3cf0c0, { pos: [-0.18, 0.1, 0.215], scale: [0.025, 0.025, 0.01], opts: { emissive: 0x1fbf94, emissiveIntensity: 1.4 } }),
  );
}

const BANANA_GEO = new THREE.TorusGeometry(1, 0.24, 8, 18, Math.PI * 1.05);

function banana() {
  const g = new THREE.Group();
  const arc = part(BANANA_GEO, 0xffd21f, {
    pos: [0, 0, 0], rot: [0, 0, Math.PI * 0.1], scale: [0.3, 0.3, 0.3],
  });
  g.add(arc);
  g.add(part(GEO.cone, 0x6b4a1a, { pos: [0.3, -0.12, 0], rot: [0, 0, -1.2], scale: [0.035, 0.1, 0.035] }));
  return g;
}

function phone() {
  return group(
    part(GEO.box, 0x14181f, { pos: [0, 0, 0], scale: [0.19, 0.36, 0.025], opts: { metalness: 0.6, roughness: 0.3 } }),
    part(GEO.box, 0x0b2230, { pos: [0, 0.01, 0.016], scale: [0.17, 0.32, 0.005], material: texMat('screen') }),
    part(GEO.sphere, 0x05070a, { pos: [0.03, 0.14, 0.02], scale: [0.02, 0.02, 0.01] }),
    part(GEO.box, 0x2b2f36, { pos: [0.11, 0.02, 0], scale: [0.01, 0.06, 0.01] }),
  );
}

/* ------------------------------------------------------------------ catalog */

export const CATALOG = [
  // tier 1 — everyday junk
  { id: 'melon', label: 'WATERMELON', tier: 1, points: 120, radius: 0.36, weight: 1, build: melon },
  { id: 'shoe', label: 'SHOE', tier: 1, points: 100, radius: 0.27, weight: 1, build: shoe },
  { id: 'ducky', label: 'RUBBER DUCK', tier: 1, points: 110, radius: 0.26, weight: 1, build: rubberDuck },
  { id: 'toaster', label: 'TOASTER', tier: 1, points: 100, radius: 0.24, weight: 1, build: toaster },
  { id: 'chicken', label: 'CHICKEN', tier: 1, points: 130, radius: 0.28, weight: 0.9, build: chicken },
  { id: 'fish', label: 'FISH', tier: 1, points: 110, radius: 0.28, weight: 1, build: fish },
  { id: 'cone', label: 'TRAFFIC CONE', tier: 1, points: 100, radius: 0.28, weight: 0.9, build: trafficCone },
  { id: 'bowling', label: 'BOWLING BALL', tier: 1, points: 130, radius: 0.29, weight: 0.8, build: bowlingBall },
  { id: 'burger', label: 'BURGER', tier: 1, points: 120, radius: 0.27, weight: 0.9, build: burger },
  { id: 'banana', label: 'BANANA', tier: 1, points: 100, radius: 0.28, weight: 1, build: banana },
  { id: 'cactus', label: 'CACTUS', tier: 1, points: 130, radius: 0.32, weight: 0.8, build: cactus },
  { id: 'phone', label: 'PHONE', tier: 1, points: 100, radius: 0.22, weight: 0.9, build: phone },

  // tier 2 — furniture & favourites
  { id: 'tv', label: 'TELEVISION', tier: 2, points: 260, radius: 0.34, weight: 0.7, build: tv },
  { id: 'cake', label: 'BIRTHDAY CAKE', tier: 2, points: 280, radius: 0.3, weight: 0.6, build: cake },
  { id: 'clock', label: 'ALARM CLOCK', tier: 2, points: 250, radius: 0.3, weight: 0.6, build: clock },
  { id: 'guitar', label: 'GUITAR', tier: 2, points: 320, radius: 0.5, weight: 0.5, build: guitar },
  { id: 'suitcase', label: 'SUITCASE', tier: 2, points: 260, radius: 0.34, weight: 0.6, build: suitcase },
  { id: 'teddy', label: 'TEDDY BEAR', tier: 2, points: 300, radius: 0.32, weight: 0.6, build: teddy },
  { id: 'printer', label: 'PRINTER', tier: 2, points: 350, radius: 0.34, weight: 0.5, build: printer },

  // tier 3 — legendary
  { id: 'toilet', label: 'GOLDEN TOILET', tier: 3, points: 1000, radius: 0.4, weight: 0.12, build: goldenToilet, legendary: true },
];

export const DUCKABLES = [
  { id: 'fridge', label: 'FRIDGE', tier: 4, points: 0, radius: 0.9, duck: true, weight: 1, build: fridge },
  { id: 'piano', label: 'PIANO', tier: 4, points: 0, radius: 1.15, duck: true, weight: 1, build: piano },
  { id: 'anvil', label: 'ANVIL', tier: 4, points: 0, radius: 0.62, duck: true, weight: 1, build: anvil },
  { id: 'safe', label: 'SAFE', tier: 4, points: 0, radius: 0.62, duck: true, weight: 0.8, build: safe },
];

export const TIER_COLOR = {
  1: '#ffe14d',
  2: '#3cf0c0',
  3: '#ffc247',
  4: '#ff3b30',
};

function weightedPick(rng, list) {
  let total = 0;
  for (const it of list) total += it.weight;
  let roll = rng.next() * total;
  for (const it of list) {
    roll -= it.weight;
    if (roll <= 0) return it;
  }
  return list[list.length - 1];
}

export function pickDefinition(rng, {
  duck = false, duckChance = 0, rareChance = 0.15, legendaryChance = 0.04, avoidId = null,
} = {}) {
  if (duck || rng.chance(duckChance)) return weightedPick(rng, DUCKABLES);

  if (rng.chance(legendaryChance)) {
    const leg = CATALOG.find((d) => d.legendary);
    if (leg.id !== avoidId) return leg;
  }

  const pool = CATALOG.filter((d) => !d.legendary);
  let list = pool.filter((d) => d.tier === 1);
  if (rng.chance(rareChance)) list = pool.filter((d) => d.tier === 2);
  const options = list.filter((d) => d.id !== avoidId);
  return weightedPick(rng, options.length ? options : pool);
}

/* ------------------------------------------------------------------- rings */

let ringTex = null;

function ringTexture() {
  if (ringTex) return ringTex;
  const size = 256;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.strokeStyle = 'rgba(255,255,255,0.98)';
  ctx.lineWidth = 7;
  ctx.shadowColor = '#fff';
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.39, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 6;
  ctx.lineWidth = 2;
  ctx.stroke();
  ringTex = canvasTexture(c);
  return ringTex;
}

const labelCache = new Map();

function labelTexture(text, color) {
  const key = `${text}|${color}`;
  if (labelCache.has(key)) return labelCache.get(key);
  const c = makeCanvas(256, 96);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 96);
  ctx.fillStyle = 'rgba(8,6,10,0.72)';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(6, 10, 244, 76, 18) : ctx.rect(6, 10, 244, 76);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(6, 10, 244, 76, 18) : ctx.rect(6, 10, 244, 76);
  ctx.stroke();
  drawText(ctx, text, 128, 50, { size: 44, family: DISPLAY, color, align: 'center', spacing: 3 });
  const t = canvasTexture(c);
  if (labelCache.size > 90) {
    const oldest = labelCache.keys().next().value;
    labelCache.get(oldest)?.dispose();
    labelCache.delete(oldest);
  }
  labelCache.set(key, t);
  return t;
}

/* ---------------------------------------------------------------- incoming */

export class Incoming {
  constructor(scene, def, {
    start, target, flightTime, arc = 1, spin = 1, id = `${Math.random()}`,
  }) {
    this.scene = scene;
    this.def = def;
    this.id = id;
    this.start = start.clone();
    this.target = target.clone();
    this.flightTime = flightTime;
    this.arc = arc;
    this.t = 0;
    this.age = 0;
    this.alive = true;
    this.caught = false;
    this.resolved = false;
    this.spinSpeed = spin;
    this.color = TIER_COLOR[def.tier] || '#ffe14d';

    this.group = new THREE.Group();
    this.group.position.copy(start);
    this.model = def.build();
    this.group.add(this.model);
    this.model.scale.setScalar(0.001);

    // Soft halo so the object reads against the sky.
    this.haloMat = new THREE.SpriteMaterial({
      map: glowTexture(this.color), blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, opacity: 0.5,
    });
    this.halo = new THREE.Sprite(this.haloMat);
    this.halo.scale.setScalar(def.radius * 4.4);
    this.group.add(this.halo);

    // Catch ring appears as it gets close.
    this.ringMat = new THREE.SpriteMaterial({
      map: ringTexture(), color: this.color, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.ring = new THREE.Sprite(this.ringMat);
    this.ring.scale.setScalar(def.radius * 2.6);
    this.group.add(this.ring);

    if (def.duck) {
      this.labelMat = new THREE.SpriteMaterial({
        map: labelTexture('DUCK!', '#ff3b30'), transparent: true, depthWrite: false, depthTest: false,
      });
      this.tag = new THREE.Sprite(this.labelMat);
      this.tag.scale.set(0.72, 0.27, 1);
      this.tag.position.y = def.radius * 0.72 + 0.2;
      this.tag.renderOrder = 30;
      this.group.add(this.tag);
      this.ringMat.color.setHex(0xff3b30);
      this.haloMat.color.setHex(0xff3b30);
    }

    this.baseScale = 1;
    this.chatTag = null;
    this.chatTagMat = null;
    scene.add(this.group);
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
  }

  /** Cyan nametag for a chat-thrown object. */
  setTag(text) {
    if (this.chatTag) {
      this.group.remove(this.chatTag);
      this.chatTagMat?.dispose();
    }
    const safe = String(text || '').toUpperCase().replace(/[^\w \-'.]/g, '').slice(0, 14);
    if (!safe) return;
    this.chatTagMat = new THREE.SpriteMaterial({
      map: labelTexture(safe, '#3cf0c0'), transparent: true, depthWrite: false, depthTest: false,
    });
    const s = new THREE.Sprite(this.chatTagMat);
    s.scale.set(0.66, 0.245, 1);
    s.position.y = this.def.radius * 0.72 + (this.tag ? 0.58 : 0.42);
    s.renderOrder = 31;
    this.chatTag = s;
    this.group.add(s);
  }

  get progress() { return clamp(this.t / this.flightTime, 0, 1); }
  get isDuck() { return !!this.def.duck; }
  get radius() { return this.def.radius; }
  get points() { return this.def.points; }
  get label() { return this.def.label; }

  update(dt, time) {
    if (!this.alive) return;
    this.t += dt;
    this.age += dt;
    const u = clamp(this.t / this.flightTime, 0, 1.25);
    const p = this.progress;

    // Quadratic arc from the horizon to the player. Guarantees the arrival.
    const x = lerp(this.start.x, this.target.x, u);
    const y = lerp(this.start.y, this.target.y, u) + Math.sin(Math.min(1, u) * Math.PI) * this.arc;
    const z = lerp(this.start.z, this.target.z, u);
    // Slight late lateral drift keeps the path organic.
    const sway = Math.sin(u * Math.PI) * this.flightTime * 0.22;
    this.group.position.set(x + sway * 0.16, y, z);

    // Pop in over the first 0.2s.
    const pop = clamp(this.age / 0.2, 0, 1);
    const popScale = 0.001 + (1 - Math.pow(1 - pop, 3)) * this.baseScale;
    this.model.scale.setScalar(popScale);
    this.model.rotation.y += this.spinSpeed * 1.6 * dt;
    this.model.rotation.z = Math.sin(time * 2.2 + this.spinSpeed) * 0.18;

    if (this.ring) {
      const windowStart = 0.56;
      const inWindow = p >= windowStart;
      const perfect = p >= 1 - 0.16;
      const duckRing = this.def.duck;
      this.ringMat.opacity = duckRing
        ? (inWindow ? 0.42 : 0)
        : (inWindow ? (perfect ? 0.95 : 0.5) : 0);
      const s = this.def.radius * (duckRing ? 1.9 : 2.35) * (perfect ? 1.06 : 1);
      this.ring.scale.setScalar(s * (1 + Math.sin(time * 26) * (perfect ? 0.04 : 0.015)));
      this.ringMat.color.setHex(this.def.duck ? 0xff3b30 : (perfect ? 0xffffff : 0xffe14d));
    }

    if (this.halo) {
      // Keep the warning glow from swallowing the screen as a piano fills your face.
      const near = this.def.duck ? (1 - clamp((p - 0.52) / 0.24, 0, 1)) : 1;
      this.haloMat.opacity = (0.32 + Math.sin(time * 5 + this.spinSpeed) * 0.06) * near;
      this.halo.scale.setScalar(this.def.radius * (this.def.duck ? 2.3 : 4.4));
    }

    if (this.tag) {
      this.tag.position.y = this.def.radius * 0.72 + 0.2;
      this.labelMat.opacity = p > 0.28 ? 1 : 0;
    }
    if (this.chatTag) {
      this.chatTag.position.y = this.def.radius * 0.72 + (this.tag ? 0.58 : 0.42) + Math.sin(time * 3) * 0.02;
      this.chatTagMat.opacity = p > 0.12 ? 1 : 0.4;
    }

    // Out of play.
    if (u >= 1.22 && this.t > this.flightTime + 0.35) this.alive = false;
  }

  /** World distance from a point to the object's catch shell. */
  hitDistance(point) {
    return this.group.position.distanceTo(point) - this.def.radius;
  }

  screenInfo(camera, width, height) {
    const p = this._tmp.copy(this.group.position).project(camera);
    const camPos = this._tmp2.setFromMatrixPosition(camera.matrixWorld);
    const dist = camPos.distanceTo(this.group.position);
    const focal = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    return {
      x: (p.x * 0.5 + 0.5) * width,
      y: (-p.y * 0.5 + 0.5) * height,
      radius: (this.def.radius / Math.max(0.35, dist)) * focal,
      z: p.z,
      dist,
    };
  }

  dispose() {
    this.alive = false;
    this.scene.remove(this.group);
    this.haloMat.dispose();
    this.ringMat.dispose();
    this.labelMat?.dispose();
    this.chatTagMat?.dispose();
    this.model.traverse((o) => { if (o.isMesh) o.geometry = null; });
  }
}
