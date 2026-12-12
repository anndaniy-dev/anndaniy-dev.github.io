import * as THREE from 'three';
import { CATALOG, DUCKABLES } from './objects.js';
import { makePreviewGlove } from './gloves.js';

/**
 * Renders a thumbnail for every object once at boot using a throwaway
 * renderer. Keeps the collection album cheap (24 tiny PNGs, no art pipeline).
 */
export function makeGloveThumbnails(items = [], size = 192) {
  const map = {};
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return map;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(size, size);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
  camera.position.set(0.12, 0.06, 0.42);
  camera.lookAt(0, -0.005, 0);
  scene.add(new THREE.HemisphereLight(0xffe0c0, 0x221422, 1.8));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.6);
  key.position.set(0.2, 0.4, 0.6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff6a3a, 1.4);
  rim.position.set(-0.5, 0.1, -0.4);
  scene.add(rim);

  for (const item of items) {
    if (!item || item.category !== 'gloves') continue;
    const models = [];
    try {
      const style = item.style || {};
      const left = makePreviewGlove({ base: item.colors?.left || '#2aa88f', ...style }, 0.92);
      left.position.set(-0.052, -0.012, 0);
      left.rotation.set(0.18, Math.PI + 0.52, 0.02);
      const right = makePreviewGlove({ base: item.colors?.right || '#d4ae00', ...style }, 0.92);
      right.position.set(0.052, -0.022, 0);
      right.rotation.set(0.18, Math.PI + 0.34, -0.02);
      scene.add(left, right);
      models.push(left, right);
    } catch { continue; }
    try {
      renderer.render(scene, camera);
      map[item.id] = renderer.domElement.toDataURL('image/png');
    } catch { /* skip */ }
    for (const m of models) scene.remove(m);
  }

  try {
    renderer.dispose();
    renderer.forceContextLoss?.();
  } catch { /* ignore */ }
  return map;
}

export function makeThumbnails(size = 192) {
  const map = {};
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return map;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(size, size);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 80);
  const hemi = new THREE.HemisphereLight(0xffd9c0, 0x2a1a2a, 1.6);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff0dc, 2.8);
  key.position.set(2.4, 3.2, 4.2);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff6a3a, 1.6);
  rim.position.set(-3, 1.5, -2);
  scene.add(rim);

  const list = [...CATALOG, ...DUCKABLES];
  for (const def of list) {
    let model;
    try {
      model = def.build();
    } catch {
      continue;
    }
    const box = new THREE.Box3().setFromObject(model);
    if (!isFinite(box.min.x)) { scene.remove(model); continue; }
    const sizeV = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(sizeV);
    box.getCenter(center);
    model.position.sub(center);

    const maxDim = Math.max(sizeV.x, sizeV.y, sizeV.z, 0.2);
    const dist = (maxDim / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 1.22;
    const dir = new THREE.Vector3(0.52, 0.34, 0.78).normalize();
    camera.position.copy(dir).multiplyScalar(dist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();

    scene.add(model);
    try {
      renderer.render(scene, camera);
      map[def.id] = renderer.domElement.toDataURL('image/png');
    } catch { /* skip thumbnail */ }
    scene.remove(model);
  }

  try {
    renderer.dispose();
    renderer.forceContextLoss?.();
  } catch { /* ignore */ }
  return map;
}
