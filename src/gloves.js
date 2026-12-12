import * as THREE from 'three';

/**
 * Procedural 3D gloves.
 *
 * Hand tracking: the glove is built from palm/cuff meshes plus three
 * InstancedMeshes (finger segments, joints, knuckle plates) updated from the
 * XR joints every frame. That keeps a full glove at ~8 draw calls per hand
 * instead of ~40 — important on Quest.
 *
 * Controllers: a static curled fist attached to the controller.
 */

const G = {
  cyl: new THREE.CylinderGeometry(1, 1, 1, 7, 1),
  sphere: new THREE.SphereGeometry(1, 10, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
  torus: new THREE.TorusGeometry(1, 0.16, 6, 18),
};

const Y = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _m4 = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _basis = new THREE.Matrix4();

const CHAINS = {
  thumb: ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'],
  index: ['index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip'],
  middle: ['middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip'],
  ring: ['ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip'],
  little: ['little-finger-phalanx-proximal', 'little-finger-phalanx-intermediate', 'little-finger-phalanx-distal', 'little-finger-tip'],
};

const RADII = { thumb: 0.013, index: 0.0112, middle: 0.0116, ring: 0.0104, little: 0.0094 };
const KNUCKLES = [
  'index-finger-phalanx-proximal', 'middle-finger-phalanx-proximal',
  'ring-finger-phalanx-proximal', 'little-finger-phalanx-proximal',
];

export function normalizePalette({ base = '#2aa88f', accent = '#fff6e0', trim = '#0b0e15', metalness = 0.05, roughness = 0.78, emissive = 0 } = {}) {
  return { base, accent, trim, metalness, roughness, emissive };
}

function makeMaterials(palette) {
  const shade = palette.metalness > 0.5 ? 0.86 : 0.7;
  const base = new THREE.MeshStandardMaterial({
    color: new THREE.Color(palette.base).multiplyScalar(shade),
    metalness: palette.metalness,
    roughness: Math.max(0.62, palette.roughness),
    emissive: palette.emissive ? palette.base : 0x000000,
    emissiveIntensity: palette.emissive || 0,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: palette.accent,
    metalness: Math.min(0.9, palette.metalness + 0.2),
    roughness: Math.max(0.15, palette.roughness - 0.15),
    emissive: palette.accent,
    emissiveIntensity: 0.12 + (palette.emissive || 0) * 0.4,
  });
  const trim = new THREE.MeshStandardMaterial({ color: palette.trim, metalness: 0.35, roughness: 0.8 });
  return { base, accent, trim };
}

function applyMaterials(mats, palette) {
  const shade = palette.metalness > 0.5 ? 0.86 : 0.7;
  mats.base.color.set(palette.base).multiplyScalar(shade);
  mats.base.metalness = palette.metalness;
  mats.base.roughness = Math.max(0.62, palette.roughness);
  mats.base.emissive.set(palette.emissive ? palette.base : '#000000');
  mats.base.emissiveIntensity = palette.emissive || 0;
  mats.accent.color.set(palette.accent);
  mats.accent.metalness = Math.min(0.9, palette.metalness + 0.2);
  mats.accent.roughness = Math.max(0.15, palette.roughness - 0.15);
  mats.accent.emissive.set(palette.accent);
  mats.accent.emissiveIntensity = 0.12 + (palette.emissive || 0) * 0.4;
  mats.trim.color.set(palette.trim);
}

function mesh(geometry, material) {
  const m = new THREE.Mesh(geometry, material);
  m.frustumCulled = false;
  return m;
}

/* --------------------------------------------------------------- hand glove */

export class HandGlove {
  constructor(hand, handedness, palette) {
    this.hand = hand;
    this.handedness = handedness;
    this.palette = normalizePalette(palette);
    this.mats = makeMaterials(this.palette);
    this.group = new THREE.Group();
    this.group.name = 'glove';
    hand.add(this.group);

    this.palm = mesh(G.sphere, this.mats.base);
    this.back = mesh(G.box, this.mats.trim);
    this.back.visible = false;
    this.cuff = mesh(G.cyl, this.mats.base);
    this.cuffRing = mesh(G.torus, this.mats.accent);
    this.grip = mesh(G.sphere, this.mats.trim);
    this.group.add(this.palm, this.back, this.cuff, this.cuffRing, this.grip);

    // Instanced finger geometry.
    this.segments = [];
    this.joints = [];
    let segIndex = 0;
    let jointIndex = 0;
    for (const [name, jointNames] of Object.entries(CHAINS)) {
      const r = RADII[name];
      for (let i = 0; i < jointNames.length - 1; i++) {
        this.segments.push({ a: jointNames[i], b: jointNames[i + 1], r, index: segIndex++ });
      }
      for (let i = 1; i < jointNames.length; i++) {
        this.joints.push({ joint: jointNames[i], r, tip: i === jointNames.length - 1, index: jointIndex++ });
      }
    }
    this.segInst = new THREE.InstancedMesh(G.cyl, this.mats.base, this.segments.length);
    this.segInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.segInst.frustumCulled = false;
    this.jointInst = new THREE.InstancedMesh(G.sphere, this.mats.base, this.joints.length);
    this.jointInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.jointInst.frustumCulled = false;
    this.knuckleInst = new THREE.InstancedMesh(G.box, this.mats.accent, KNUCKLES.length);
    this.knuckleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.knuckleInst.frustumCulled = false;
    this.group.add(this.segInst, this.jointInst, this.knuckleInst);

    this._p = {
      wrist: new THREE.Vector3(), palm: new THREE.Vector3(), mid: new THREE.Vector3(),
      index: new THREE.Vector3(), little: new THREE.Vector3(),
    };
    this._jointPos = new Map();
    for (const name of ['wrist', 'palm', 'middle-finger-metacarpal', 'index-finger-metacarpal', 'little-finger-metacarpal']) {
      this._jointPos.set(name, new THREE.Vector3());
    }
    for (const seg of this.segments) {
      if (!this._jointPos.has(seg.a)) this._jointPos.set(seg.a, new THREE.Vector3());
      if (!this._jointPos.has(seg.b)) this._jointPos.set(seg.b, new THREE.Vector3());
    }
    for (const js of this.joints) {
      if (!this._jointPos.has(js.joint)) this._jointPos.set(js.joint, new THREE.Vector3());
    }
    for (const name of KNUCKLES) {
      if (!this._jointPos.has(name)) this._jointPos.set(name, new THREE.Vector3());
    }

    this.update();
  }

  setPalette(palette) {
    this.palette = normalizePalette(palette);
    applyMaterials(this.mats, this.palette);
  }

  _local(name) {
    const j = this.hand.joints && this.hand.joints[name];
    if (!j || !j.visible) return null;
    const out = this._jointPos.get(name);
    if (!out) return null;
    j.getWorldPosition(out);
    return this.hand.worldToLocal(out);
  }

  _hideInstances() {
    _scale.set(0, 0, 0);
    _quat.identity();
    _pos.set(0, 0, 0);
    _m4.compose(_pos, _quat, _scale);
    for (const s of this.segments) this.segInst.setMatrixAt(s.index, _m4);
    for (const j of this.joints) this.jointInst.setMatrixAt(j.index, _m4);
    for (let i = 0; i < KNUCKLES.length; i++) this.knuckleInst.setMatrixAt(i, _m4);
  }

  update() {
    const joints = this.hand.joints;
    if (!joints || !joints.wrist || !joints.wrist.visible) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    const wrist = this._local('wrist');
    const palm = this._local('palm');
    const midMeta = this._local('middle-finger-metacarpal');
    const indexMeta = this._local('index-finger-metacarpal');
    const littleMeta = this._local('little-finger-metacarpal');
    if (!wrist || !palm || !midMeta || !indexMeta || !littleMeta) {
      this.group.visible = false;
      return;
    }

    _y.copy(midMeta).sub(wrist).normalize();
    _x.copy(indexMeta).sub(littleMeta).normalize();
    _z.crossVectors(_x, _y).normalize();
    _x.crossVectors(_y, _z).normalize();
    _basis.makeBasis(_x, _y, _z);
    _quat.setFromRotationMatrix(_basis);

    const width = Math.max(0.045, indexMeta.distanceTo(littleMeta) * 0.62);
    const length = Math.max(0.05, wrist.distanceTo(midMeta) * 0.55);
    const thickness = 0.021;

    this.palm.position.copy(palm);
    this.palm.quaternion.copy(_quat);
    this.palm.scale.set(width, length, thickness);

    this.back.position.copy(palm).addScaledVector(_z, thickness * 0.85);
    this.back.quaternion.copy(_quat);
    this.back.scale.set(width * 0.95, length * 0.9, 0.005);

    this.grip.position.copy(palm).addScaledVector(_z, -thickness * 0.9);
    this.grip.quaternion.copy(_quat);
    this.grip.scale.set(width * 0.7, length * 0.6, 0.004);

    this.cuff.position.copy(wrist).addScaledVector(_y, -0.006);
    this.cuff.quaternion.copy(_quat);
    this.cuff.scale.set(width * 0.6, 0.055, width * 0.5);

    this.cuffRing.position.copy(wrist).addScaledVector(_y, -0.034);
    this.cuffRing.quaternion.copy(_quat).multiply(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
    );
    this.cuffRing.scale.setScalar(width * 0.58);

    // Finger segments.
    for (const seg of this.segments) {
      const a = this._local(seg.a);
      const b = this._local(seg.b);
      if (!a || !b) {
        _scale.set(0, 0, 0);
        _quat.identity();
        _pos.set(0, 0, 0);
        _m4.compose(_pos, _quat, _scale);
        this.segInst.setMatrixAt(seg.index, _m4);
        continue;
      }
      _dir.copy(b).sub(a);
      const len = _dir.length();
      if (len < 0.0005) {
        _scale.set(0, 0, 0);
        _quat.identity();
        _pos.set(0, 0, 0);
        _m4.compose(_pos, _quat, _scale);
        this.segInst.setMatrixAt(seg.index, _m4);
        continue;
      }
      _dir.divideScalar(len);
      _quat.setFromUnitVectors(Y, _dir);
      _pos.copy(a).addScaledVector(_dir, len * 0.5);
      _scale.set(seg.r, len, seg.r);
      _m4.compose(_pos, _quat, _scale);
      this.segInst.setMatrixAt(seg.index, _m4);
    }

    // Joints.
    for (const js of this.joints) {
      const p = this._local(js.joint);
      if (!p) {
        _scale.set(0, 0, 0);
        _quat.identity();
        _pos.set(0, 0, 0);
      } else {
        _pos.copy(p);
        _quat.identity();
        _scale.setScalar(js.r * (js.tip ? 1.18 : 1.08));
      }
      _m4.compose(_pos, _quat, _scale);
      this.jointInst.setMatrixAt(js.index, _m4);
    }

    // Knuckle plates.
    for (let i = 0; i < KNUCKLES.length; i++) {
      const p = this._local(KNUCKLES[i]);
      if (!p) {
        _scale.set(0, 0, 0);
        _quat.identity();
        _pos.set(0, 0, 0);
      } else {
        _pos.copy(p).addScaledVector(_z, 0.014);
        _quat.copy(this.palm.quaternion);
        _scale.set(0.02, 0.013, 0.006);
      }
      _m4.compose(_pos, _quat, _scale);
      this.knuckleInst.setMatrixAt(i, _m4);
    }

    this.segInst.instanceMatrix.needsUpdate = true;
    this.jointInst.instanceMatrix.needsUpdate = true;
    this.knuckleInst.instanceMatrix.needsUpdate = true;
  }
}

/* --------------------------------------------------------- controller glove */

function fistSegment(g, a, b, r, material) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const m = mesh(G.cyl, material);
  m.position.copy(va).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(Y, dir.normalize());
  m.scale.set(r, len, r);
  g.add(m);
  return m;
}

function buildFist(mats, scale = 1) {
  const g = new THREE.Group();

  const palm = mesh(G.box, mats.base);
  palm.position.set(0, -0.004, -0.03);
  palm.scale.set(0.074, 0.086, 0.05);
  g.add(palm);

  const back = mesh(G.box, mats.base);
  back.position.set(0, 0.0, 0.004);
  back.scale.set(0.076, 0.09, 0.01);
  g.add(back);

  for (let i = 0; i < 4; i++) {
    const x = -0.036 + i * 0.024;
    const a = [x, 0.018, -0.072];
    const b = [x, -0.014, -0.104];
    const c = [x, -0.046, -0.082];
    fistSegment(g, a, b, 0.0115, mats.base);
    fistSegment(g, b, c, 0.011, mats.base);
    for (const p of [a, b, c]) {
      const s = mesh(G.sphere, mats.base);
      s.position.set(p[0], p[1], p[2]);
      s.scale.setScalar(p === c ? 0.0135 : 0.0125);
      g.add(s);
    }
    const plate = mesh(G.box, mats.accent);
    plate.position.set(x, 0.022, -0.07);
    plate.scale.set(0.019, 0.012, 0.008);
    g.add(plate);
  }

  fistSegment(g, [-0.058, 0.022, -0.03], [-0.046, -0.018, -0.075], 0.013, mats.base);
  fistSegment(g, [-0.046, -0.018, -0.075], [-0.012, -0.036, -0.086], 0.0125, mats.base);
  for (const [p, r] of [
    [[-0.058, 0.022, -0.03], 0.014],
    [[-0.046, -0.018, -0.075], 0.014],
    [[-0.012, -0.036, -0.086], 0.015],
  ]) {
    const s = mesh(G.sphere, mats.base);
    s.position.set(p[0], p[1], p[2]);
    s.scale.setScalar(r);
    g.add(s);
  }

  const cuff = mesh(G.cyl, mats.base);
  cuff.position.set(0, 0.0, 0.024);
  cuff.rotation.x = Math.PI / 2;
  cuff.scale.set(0.066, 0.05, 0.056);
  g.add(cuff);
  const ring = mesh(G.torus, mats.accent);
  ring.position.set(0, 0.0, 0.05);
  ring.scale.setScalar(0.064);
  g.add(ring);

  g.scale.setScalar(scale);
  return g;
}

export class ControllerGlove {
  constructor(controller, handedness, palette) {
    this.palette = normalizePalette(palette);
    this.mats = makeMaterials(this.palette);
    this.group = buildFist(this.mats, 1);
    this.group.name = 'controller-glove';
    this.group.position.set(0, -0.015, -0.01);
    controller.add(this.group);
  }

  setPalette(palette) {
    this.palette = normalizePalette(palette);
    applyMaterials(this.mats, this.palette);
  }
}

/** A standalone fist for locker previews and QA. */
export function makePreviewGlove(palette, scale = 1) {
  const p = normalizePalette(palette);
  return buildFist(makeMaterials(p), scale);
}
