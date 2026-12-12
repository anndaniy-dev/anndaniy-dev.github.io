import * as THREE from 'three';
import { TAU, clamp, glowTexture, makeCanvas, canvasTexture, drawText, DISPLAY, roundRect } from './utils.js';
import { CFG } from './config.js';

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform float uTime;
  uniform float uHeat;

  void main() {
    float h = vDir.y;
    vec3 top = vec3(0.018, 0.006, 0.045);
    vec3 mid = vec3(0.070, 0.018, 0.075);
    vec3 low = vec3(0.20, 0.055, 0.09);
    vec3 sunC = vec3(1.0, 0.50, 0.17);

    vec3 col = mix(low, mid, smoothstep(-0.02, 0.24, h));
    col = mix(col, top, smoothstep(0.2, 0.8, h));

    // Sun sits low on the horizon, slightly left.
    vec3 sunDir = normalize(vec3(-0.34, 0.06, -1.0));
    float sun = max(0.0, dot(vDir, sunDir));
    col += sunC * pow(sun, 34.0) * 1.2;
    col += sunC * pow(sun, 7.0) * 0.12;

    // Long dusk bands.
    float bands = 0.5 + 0.5 * sin(vDir.y * 34.0 + uTime * 0.05 + sin(vDir.x * 3.0));
    col += vec3(0.12, 0.02, 0.03) * bands * exp(-abs(h - 0.02) * 8.0) * 0.35;

    // Heat shimmer near the horizon.
    col += sunC * exp(-abs(h) * 20.0) * uHeat * 0.06;

    gl_FragColor = vec4(col, 1.0);
  }
`;

let padTexture = null;

function makePadTexture() {
  if (padTexture) return padTexture;
  const S = 1024;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const cx = S / 2;
  const cy = S / 2;

  // Concrete.
  ctx.fillStyle = '#23232b';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 5200; i++) {
    const a = Math.random() * 0.08;
    ctx.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.6})`;
    ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }

  // Radial expansion joints.
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 120, cy + Math.sin(a) * 120);
    ctx.lineTo(cx + Math.cos(a) * 510, cy + Math.sin(a) * 510);
    ctx.stroke();
  }

  // Painted hazard ring.
  const ringOuter = 452;
  const ringInner = 404;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, ringOuter, 0, TAU);
  ctx.arc(cx, cy, ringInner, 0, TAU, true);
  ctx.clip();
  const stripe = 34;
  for (let x = -S; x < S * 2; x += stripe * 2) {
    ctx.fillStyle = '#ff5a1f';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripe, 0);
    ctx.lineTo(x + stripe - S, S);
    ctx.lineTo(x - S, S);
    ctx.fill();
  }
  ctx.restore();

  // Inner target rings.
  ctx.strokeStyle = 'rgba(255,225,77,0.5)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 150, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,225,77,0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 92, 0, TAU);
  ctx.stroke();

  // Scuffs / skid marks.
  ctx.strokeStyle = 'rgba(8,6,8,0.35)';
  for (let i = 0; i < 16; i++) {
    const a = Math.random() * TAU;
    const r = 90 + Math.random() * 300;
    ctx.lineWidth = 2 + Math.random() * 5;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 24 + Math.random() * 90, a, a + 0.5 + Math.random());
    ctx.stroke();
  }

  // Arrow chevrons aimed at the player.
  ctx.fillStyle = 'rgba(255,225,77,0.55)';
  for (let i = 0; i < 3; i++) {
    const y = 300 + i * 52;
    ctx.beginPath();
    ctx.moveTo(cx - 46, y);
    ctx.lineTo(cx, y + 34);
    ctx.lineTo(cx + 46, y);
    ctx.lineTo(cx + 46, y + 14);
    ctx.lineTo(cx, y + 48);
    ctx.lineTo(cx - 46, y + 14);
    ctx.fill();
  }

  drawText(ctx, 'INCOMING', cx, 690, {
    size: 70, family: DISPLAY, color: 'rgba(255,246,224,0.6)', align: 'center', spacing: 10,
  });
  drawText(ctx, 'DO NOT CATCH THE BIG ONES', cx, 740, {
    size: 22, family: DISPLAY, color: 'rgba(255,90,31,0.85)', align: 'center', spacing: 3,
  });

  padTexture = canvasTexture(c, { anisotropy: 8 });
  return padTexture;
}

let sandTexture = null;

function makeSandTexture() {
  if (sandTexture) return sandTexture;
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#150d1c';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const a = Math.random() * 0.1;
    ctx.fillStyle = Math.random() < 0.55 ? `rgba(255,180,120,${a})` : `rgba(0,0,0,${a})`;
    ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  sandTexture = canvasTexture(c, { anisotropy: 4 });
  sandTexture.wrapS = THREE.RepeatWrapping;
  sandTexture.wrapT = THREE.RepeatWrapping;
  sandTexture.repeat.set(26, 26);
  return sandTexture;
}

let signTexture = null;

function makeSignTexture() {
  if (signTexture) return signTexture;
  const W = 1024;
  const H = 320;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0c0a12';
  ctx.fillRect(0, 0, W, H);

  // Hazard border.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, 26);
  ctx.rect(0, H - 26, W, 26);
  ctx.rect(0, 0, 26, H);
  ctx.rect(W - 26, 0, 26, H);
  ctx.clip();
  for (let x = -H; x < W + H; x += 46) {
    ctx.fillStyle = '#ff5a1f';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 23, 0);
    ctx.lineTo(x + 23 - H, H);
    ctx.lineTo(x - H, H);
    ctx.fill();
  }
  ctx.restore();

  drawText(ctx, 'INCOMING', 512, 138, {
    size: 132, family: DISPLAY, color: '#ffe14d', align: 'center', spacing: 6,
    glow: '#ff5a1f', glowBlur: 34, stroke: '#1a0c14', strokeWidth: 8,
  });
  drawText(ctx, 'CATCH IT  //  OR DUCK', 512, 246, {
    size: 34, family: DISPLAY, color: '#ff5a1f', align: 'center', spacing: 8,
  });
  signTexture = canvasTexture(c, { anisotropy: 8 });
  return signTexture;
}

export class Arena {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.time = 0;
    this.heat = 0;
    this.group = new THREE.Group();
    this.group.name = 'incoming-arena';
    scene.add(this.group);

    /* ---------------------------------------------------------------- sky */
    this.skyUniforms = { uTime: { value: 0 }, uHeat: { value: 0 } };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(140, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    );
    sky.renderOrder = -20;
    this.group.add(sky);

    /* ------------------------------------------------------------- ground */
    const sand = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 320),
      new THREE.MeshStandardMaterial({ map: makeSandTexture(), color: 0xffffff, roughness: 1, metalness: 0 }),
    );
    sand.rotation.x = -Math.PI / 2;
    sand.position.y = -0.03;
    this.group.add(sand);

    const pad = new THREE.Mesh(
      new THREE.CircleGeometry(4.4, 72),
      new THREE.MeshStandardMaterial({ map: makePadTexture(), roughness: 0.92, metalness: 0.04 }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0;
    this.group.add(pad);

    /* -------------------------------------------------------------- mesas */
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x1a1024, roughness: 1, flatShading: true });
    const rng = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < 11; i++) {
      const a = (Math.random() < 0.5 ? -1 : 1) * rng(0.4, 2.7);
      const dist = rng(48, 92);
      const h = rng(8, 22);
      const w = rng(10, 24);
      const rock = new THREE.Mesh(new THREE.CylinderGeometry(w * rng(0.25, 0.45), w, h, 5 + ((Math.random() * 3) | 0), 1), rockMat);
      rock.position.set(Math.sin(a) * dist, h / 2 - 1, -Math.cos(a) * dist);
      rock.rotation.y = rng(0, TAU);
      this.group.add(rock);
    }

    // City blocks far behind the spawn line.
    const buildMat = new THREE.MeshStandardMaterial({ color: 0x120b1c, roughness: 1 });
    for (let i = 0; i < 22; i++) {
      const w = rng(2, 7);
      const h = rng(6, 24);
      const b = new THREE.Mesh(GEO_BOX, buildMat);
      b.scale.set(w, h, w);
      b.position.set(rng(-42, 42), h / 2, rng(-70, -55));
      this.group.add(b);
    }

    /* -------------------------------------------------------------- sign */
    const signGroup = new THREE.Group();
    signGroup.position.set(14.5, 6.6, -27);
    signGroup.rotation.y = -0.26;
    this.group.add(signGroup);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(8.2, 2.6),
      new THREE.MeshBasicMaterial({ map: makeSignTexture(), toneMapped: false }),
    );
    signGroup.add(sign);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2030, roughness: 0.8, metalness: 0.4 });
    for (const x of [-3.65, 3.65]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 6.6, 8), frameMat);
      pole.position.set(x, -1.95, -0.1);
      signGroup.add(pole);
    }
    for (const y of [1.24, -1.24]) {
      const bar = new THREE.Mesh(GEO_BOX, frameMat);
      bar.scale.set(8.55, 0.14, 0.14);
      bar.position.set(0, y, -0.2);
      signGroup.add(bar);
    }

    /* --------------------------------------------------------- floodlights */
    this.lights = [];
    for (const [x, z] of [[-10.5, -7], [10.5, -7], [-12, 6], [12, 6]]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.2, 9, 8),
        new THREE.MeshStandardMaterial({ color: 0x2a2633, roughness: 0.6, metalness: 0.5 }),
      );
      pole.position.set(x, 4.5, z);
      this.group.add(pole);
      const head = new THREE.Mesh(
        GEO_BOX,
        new THREE.MeshStandardMaterial({ color: 0x1c1824, roughness: 0.5, metalness: 0.6 }),
      );
      head.scale.set(1.5, 0.34, 0.6);
      head.position.set(x, 9.1, z);
      this.group.add(head);
      const bulb = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(0xffd9a0), transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.85,
      }));
      bulb.scale.setScalar(2.4);
      bulb.position.set(x, 9.0, z + (z < 0 ? 0.4 : -0.4));
      this.group.add(bulb);
      this.lights.push({ bulb, x, z, phase: Math.random() * TAU });
    }

    /* --------------------------------------------------------------- dust */
    const dustCount = 260;
    const pos = new Float32Array(dustCount * 3);
    this.dustSeed = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      pos[i * 3] = rng(-14, 14);
      pos[i * 3 + 1] = rng(0.1, 9);
      pos[i * 3 + 2] = rng(-18, 8);
      this.dustSeed[i] = Math.random();
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      size: 0.055, map: glowTexture(0xffb37a), transparent: true, opacity: 0.45,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    }));
    this.group.add(this.dust);

    // Ground haze.
    const haze = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.MeshBasicMaterial({ color: 0xff6a2a, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    haze.rotation.x = -Math.PI / 2;
    haze.position.y = 0.05;
    this.group.add(haze);
  }

  setIntensity(v) { this.heat = clamp(v, 0, 1); }

  update(dt, time) {
    this.time += dt;
    this.skyUniforms.uTime.value = this.time;
    this.skyUniforms.uHeat.value = this.heat;

    // Drift the dust slowly toward the player.
    const arr = this.dust.geometry.attributes.position.array;
    for (let i = 0; i < this.dustSeed.length; i++) {
      arr[i * 3 + 1] += Math.sin(this.time * 0.4 + this.dustSeed[i] * 9) * dt * 0.06;
      arr[i * 3] += Math.sin(this.time * 0.23 + this.dustSeed[i] * 17) * dt * 0.08;
      arr[i * 3 + 2] += dt * 0.22;
      if (arr[i * 3 + 2] > 9) arr[i * 3 + 2] = -18;
    }
    this.dust.geometry.attributes.position.needsUpdate = true;

    for (const l of this.lights) {
      l.bulb.material.opacity = 0.72 + Math.sin(time * 3 + l.phase) * 0.08;
    }
  }
}

const GEO_BOX = new THREE.BoxGeometry(1, 1, 1);
