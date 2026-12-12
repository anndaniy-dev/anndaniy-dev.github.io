import * as THREE from 'three';
import { glowTexture } from './utils.js';
import { HandGlove, ControllerGlove } from './gloves.js';

const BONES = [
  ['wrist', 'thumb-metacarpal'], ['thumb-metacarpal', 'thumb-phalanx-proximal'],
  ['thumb-phalanx-proximal', 'thumb-phalanx-distal'], ['thumb-phalanx-distal', 'thumb-tip'],
  ['wrist', 'index-finger-metacarpal'], ['index-finger-metacarpal', 'index-finger-phalanx-proximal'],
  ['index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate'],
  ['index-finger-phalanx-intermediate', 'index-finger-phalanx-distal'],
  ['index-finger-phalanx-distal', 'index-finger-tip'],
  ['wrist', 'middle-finger-metacarpal'], ['middle-finger-metacarpal', 'middle-finger-phalanx-proximal'],
  ['middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate'],
  ['middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal'],
  ['middle-finger-phalanx-distal', 'middle-finger-tip'],
  ['wrist', 'ring-finger-metacarpal'], ['ring-finger-metacarpal', 'ring-finger-phalanx-proximal'],
  ['ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate'],
  ['ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal'],
  ['ring-finger-phalanx-distal', 'ring-finger-tip'],
  ['wrist', 'little-finger-metacarpal'], ['little-finger-metacarpal', 'little-finger-phalanx-proximal'],
  ['little-finger-phalanx-proximal', 'little-finger-phalanx-intermediate'],
  ['little-finger-phalanx-intermediate', 'little-finger-phalanx-distal'],
  ['little-finger-phalanx-distal', 'little-finger-tip'],
  ['index-finger-metacarpal', 'middle-finger-metacarpal'],
  ['middle-finger-metacarpal', 'ring-finger-metacarpal'],
  ['ring-finger-metacarpal', 'little-finger-metacarpal'],
];

const TIPS = ['thumb-tip', 'index-finger-tip', 'middle-finger-tip', 'ring-finger-tip', 'little-finger-tip'];
const SAMPLES = ['palm', 'index-finger-tip', 'thumb-tip', 'middle-finger-tip'];

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

export class InputSystem {
  constructor(renderer, camera, scene) {
    this.renderer = renderer;
    this.camera = camera;
    this.scene = scene;

    this.session = null;
    this.pointers = [];
    this.gaze = null;
    this.hasHands = false;
    this.hasControllers = false;
    this.handCount = 0;
    this.head = new THREE.Vector3();
    this.headQuat = new THREE.Quaternion();
    this.skin = { left: 0x3cf0c0, right: 0xffe14d };
    this.gloveStyle = { accent: '#fff6e0', trim: '#0b0e15', metalness: 0.05, roughness: 0.78, emissive: 0 };

    this._selectSources = new Set();
    this._transientPulse = 0;
    this._handVisuals = new Map();
    this._ctrlVisuals = new Map();
    this._listeners = [];

    this._buildReticle();
  }

  _buildReticle() {
    const tex = glowTexture(0xffe14d, 1);
    this.reticle = new THREE.Group();
    const dot = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0xffffff, transparent: true, depthTest: false,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9,
    }));
    dot.scale.setScalar(0.016);
    this.reticle.add(dot);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.008, 0.011, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfff3d6, transparent: true, opacity: 0.7, side: THREE.DoubleSide,
        depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    this.reticle.add(ring);
    this.reticle.visible = false;
    this.reticle.renderOrder = 20;
    this.scene.add(this.reticle);
  }

  attach(session) {
    if (!session || this.session === session) return;
    this.session = session;
    const onSelectStart = (e) => {
      const src = e.inputSource || null;
      if (src) this._selectSources.add(src);
      if (!src || src.targetRayMode === 'transient-pointer' || src.targetRayMode === 'gaze') this._transientPulse++;
    };
    const onSelectEnd = (e) => {
      if (e.inputSource) this._selectSources.delete(e.inputSource);
    };
    session.addEventListener('selectstart', onSelectStart);
    session.addEventListener('selectend', onSelectEnd);
    this._listeners.push([session, 'selectstart', onSelectStart], [session, 'selectend', onSelectEnd]);
  }

  detach() {
    for (const [t, ev, fn] of this._listeners) t.removeEventListener(ev, fn);
    this._listeners = [];
    this.session = null;
    this._selectSources.clear();
    this.pointers = [];
    this.gaze = null;

    // Remove and dispose per-session visuals so repeated XR sessions don't leak.
    for (const [hand, v] of this._handVisuals) {
      hand.remove(v.skeleton);
      hand.remove(v.glow);
      for (const tip of Object.values(v.tips)) hand.remove(tip);
      try {
        v.skeleton.geometry.dispose();
        v.skeleton.material.dispose();
        v.glow.material.dispose();
        for (const tip of Object.values(v.tips)) tip.material.dispose();
      } catch { /* already gone */ }
      if (v.glove) {
        v.glove.group.parent?.remove(v.glove.group);
        try {
          Object.values(v.glove.mats).forEach((m) => m.dispose());
          v.glove.segInst?.dispose?.();
          v.glove.jointInst?.dispose?.();
          v.glove.knuckleInst?.dispose?.();
        } catch { /* already gone */ }
      }
    }
    this._handVisuals.clear();

    for (const [ctrl, v] of this._ctrlVisuals) {
      ctrl.remove(v.group);
      try {
        v.glow.material.dispose();
        v.mitt.material.dispose();
        if (v.glove) Object.values(v.glove.mats).forEach((m) => m.dispose());
      } catch { /* already gone */ }
    }
    this._ctrlVisuals.clear();
  }

  _ensureHandVisual(hand, handedness) {
    if (this._handVisuals.has(hand)) return this._handVisuals.get(hand);
    const color = this.skin[handedness] || 0xffe14d;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BONES.length * 6), 3));
    geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
    const skeleton = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      color, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    skeleton.frustumCulled = false;
    hand.add(skeleton);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(color), blending: THREE.AdditiveBlending, transparent: true,
      depthWrite: false, opacity: 0.55,
    }));
    glow.scale.setScalar(0.17);
    hand.add(glow);

    const tips = {};
    for (const name of TIPS) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(color, 1), blending: THREE.AdditiveBlending, transparent: true,
        depthWrite: false, opacity: 0.95,
      }));
      s.scale.setScalar(name === 'thumb-tip' || name === 'index-finger-tip' ? 0.05 : 0.03);
      s.visible = false;
      hand.add(s);
      tips[name] = s;
    }
    const glove = new HandGlove(hand, handedness, { base: color, ...this.gloveStyle });
    const v = { skeleton, glow, tips, color, handedness, glove };
    this._handVisuals.set(hand, v);
    return v;
  }

  _ensureControllerVisual(ctrl, handedness) {
    if (this._ctrlVisuals.has(ctrl)) return this._ctrlVisuals.get(ctrl);
    const color = this.skin[handedness] || 0xffe14d;
    const group = new THREE.Group();
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(color), blending: THREE.AdditiveBlending, transparent: true,
      depthWrite: false, opacity: 0.8,
    }));
    glow.scale.setScalar(0.14);
    group.add(glow);

    // A catcher's mitt ring reads better than a laser in a catch game.
    const mitt = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.012, 8, 24),
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    mitt.position.z = -0.1;
    group.add(mitt);

    ctrl.add(group);
    const glove = new ControllerGlove(ctrl, handedness, { base: color, ...this.gloveStyle });
    const v = { group, mitt, glow, color, handedness, glove };
    this._ctrlVisuals.set(ctrl, v);
    return v;
  }

  update(dt, { xr = false } = {}) {
    const pointers = [];
    this.hasHands = false;
    this.hasControllers = false;
    this.handCount = 0;

    if (xr && this.session) {
      const sources = this.session.inputSources || [];

      const cam = this.renderer.xr.getCamera();
      cam.getWorldPosition(this.head);
      cam.getWorldQuaternion(this.headQuat);

      for (let i = 0; i < sources.length; i++) {
        const src = sources[i];
        const isHand = !!src.hand;
        const kind = isHand ? 'hand' : (src.targetRayMode === 'gaze' || src.targetRayMode === 'transient-pointer' ? 'gaze' : 'controller');
        const handedness = src.handedness || 'right';
        const id = `xr-${i}-${kind}`;
        if (kind === 'gaze') continue;

        if (isHand) {
          this.hasHands = true;
          this.handCount++;
          const hand = this.renderer.xr.getHand(i);
          if (!hand) continue;
          if (!hand.parent) this.scene.add(hand);
          hand.updateWorldMatrix(true, true);

          const vis = this._ensureHandVisual(hand, handedness);
          const attr = vis.skeleton.geometry.attributes.position;
          const arr = attr.array;
          let k = 0;
          for (const [a, c] of BONES) {
            const ja = hand.joints && hand.joints[a];
            const jc = hand.joints && hand.joints[c];
            if (ja && jc && ja.visible && jc.visible) {
              ja.getWorldPosition(_v);
              arr[k++] = _v.x; arr[k++] = _v.y; arr[k++] = _v.z;
              jc.getWorldPosition(_v);
              arr[k++] = _v.x; arr[k++] = _v.y; arr[k++] = _v.z;
            } else {
              for (let n = 0; n < 6; n++) arr[k++] = 0;
            }
          }
          attr.needsUpdate = true;
          vis.skeleton.geometry.computeBoundingSphere();
          vis.glove?.update();

          const palm = hand.joints && hand.joints.palm;
          if (palm) {
            palm.getWorldPosition(_v);
            vis.glow.position.copy(hand.worldToLocal(_v.clone()));
          }

          const tipPoints = [];
          for (const name of TIPS) {
            const j = hand.joints && hand.joints[name];
            const s = vis.tips[name];
            if (j && j.visible) {
              j.getWorldPosition(_v);
              s.visible = true;
              s.position.copy(hand.worldToLocal(_v.clone()));
              tipPoints.push(_v.clone());
            } else {
              s.visible = false;
            }
          }

          const samples = [];
          for (const name of SAMPLES) {
            const j = hand.joints && hand.joints[name];
            if (j && j.visible) {
              j.getWorldPosition(_v);
              samples.push(_v.clone());
            }
          }
          if (!samples.length) continue;

          pointers.push({
            id, kind: 'hand', source: src, handedness,
            origin: samples[0].clone(),
            direction: new THREE.Vector3(0, 0, -1).applyQuaternion(hand.getWorldQuaternion(_q)),
            tips: samples, tipPoints,
            pressed: !!(hand.inputState && hand.inputState.pinching),
            hand,
          });
          continue;
        }

        const ctrl = this.renderer.xr.getController(i);
        if (!ctrl) continue;
        if (!ctrl.parent) this.scene.add(ctrl);
        ctrl.updateWorldMatrix(true, true);

        const origin = new THREE.Vector3().setFromMatrixPosition(ctrl.matrixWorld);
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(ctrl.getWorldQuaternion(_q)).normalize();
        const pressed = !!(src.gamepad && src.gamepad.buttons && src.gamepad.buttons[0] && src.gamepad.buttons[0].pressed);
        this.hasControllers = true;
        const vis = this._ensureControllerVisual(ctrl, handedness);
        vis.mitt.material.opacity = pressed ? 1 : 0.7;
        vis.group.visible = true;

        pointers.push({
          id: `xr-${i}`, kind: 'controller', source: src, handedness,
          origin, direction: dir,
          tips: [origin.clone().addScaledVector(dir, 0.09)],
          tipPoints: [], pressed,
          controller: ctrl,
        });
      }

      const go = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
      const gd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(_q)).normalize();
      const pulse = this._transientPulse > 0 || this._selectSources.size > 0;
      const gazePointer = {
        id: 'gaze-head', kind: 'gaze', source: null, handedness: 'none',
        origin: go, direction: gd, tips: [], tipPoints: [],
        pressed: pulse, justSelected: pulse,
      };
      pointers.push(gazePointer);
      this.gaze = gazePointer;
      this._transientPulse = 0;
      this._selectSources.clear();

      this.reticle.position.copy(go).addScaledVector(gd, 1.35);
      this.reticle.quaternion.copy(this.headQuat);
    } else {
      this.gaze = null;
      this.reticle.visible = false;
    }

    this.pointers = pointers;
    return pointers;
  }

  /** Apply a glove palette to existing and future hand/controller visuals. */
  setSkin(colors = {}) {
    const parse = (v, fallback) => {
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      const n = parseInt(String(v || '').replace('#', ''), 16);
      return Number.isFinite(n) ? n : fallback;
    };
    const style = colors.style || {};
    this.gloveStyle = {
      accent: style.accent || '#fff6e0',
      trim: style.trim || '#0b0e15',
      metalness: Number.isFinite(style.metalness) ? style.metalness : 0.05,
      roughness: Number.isFinite(style.roughness) ? style.roughness : 0.78,
      emissive: Number.isFinite(style.emissive) ? style.emissive : 0,
    };
    this.skin = {
      left: parse(colors.left, 0x3cf0c0),
      right: parse(colors.right, 0xffe14d),
    };
    for (const v of this._handVisuals.values()) {
      const c = this.skin[v.handedness] || 0xffe14d;
      v.color = c;
      v.skeleton.material.color.setHex(c);
      v.glow.material.color.setHex(c);
      for (const tip of Object.values(v.tips)) tip.material.color.setHex(c);
      v.glove?.setPalette({ base: `#${c.toString(16).padStart(6, '0')}`, ...this.gloveStyle });
    }
    for (const v of this._ctrlVisuals.values()) {
      const c = this.skin[v.handedness] || 0xffe14d;
      v.color = c;
      v.glow.material.color.setHex(c);
      v.mitt.material.color.setHex(c);
      v.glove?.setPalette({ base: `#${c.toString(16).padStart(6, '0')}`, ...this.gloveStyle });
    }
  }

  setReticleVisible(v) { this.reticle.visible = !!v && !!this.session; }

  haptic(pointer, intensity = 0.5, ms = 40) {
    try {
      const act = pointer && pointer.source && pointer.source.gamepad
        && pointer.source.gamepad.hapticActuators && pointer.source.gamepad.hapticActuators[0];
      if (act && act.pulse) act.pulse(intensity, ms);
    } catch { /* no haptics */ }
  }

  static distanceToTips(pointer, point) {
    let best = Infinity;
    if (pointer.tips) {
      for (const t of pointer.tips) {
        const d = t.distanceToSquared(point);
        if (d < best) best = d;
      }
    }
    return Math.sqrt(best);
  }
}
