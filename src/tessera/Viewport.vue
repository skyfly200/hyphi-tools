<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { panelGeometry } from '@hyphi/tessera';
import { state, raw } from './store.js';

const host = ref(null);
let renderer, scene, camera, controls, group, ro, anim = 0, fitKey = -1;
const KIND = { flat: 0x7b5cfa, domed: 0xff6b35, segment: 0x3fbf7f };

function init() {
  const w = host.value.clientWidth || 600, h = host.value.clientHeight || 400;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(w, h); host.value.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(35, w / h, 0.5, 8000); camera.up.set(0, 0, 1);
  controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x444466, 1.0));
  const dl = new THREE.DirectionalLight(0xffffff, 1.1); dl.position.set(120, -80, 200); scene.add(dl);
  group = new THREE.Group(); scene.add(group);
  ro = new ResizeObserver(() => { const W = host.value.clientWidth, H = host.value.clientHeight; if (!W || !H) return; renderer.setSize(W, H); camera.aspect = W / H; camera.updateProjectionMatrix(); }); ro.observe(host.value);
  const loop = () => { anim = requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); }; loop();
}
const V = p => new THREE.Vector3(...p);
function lines(pts, color, opacity = 1) {
  const g = new THREE.BufferGeometry().setFromPoints(pts.map(V));
  return new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
}
function segs(pairs, color) {
  const g = new THREE.BufferGeometry().setFromPoints(pairs.flat().map(V));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color }));
}
function clear() { for (const c of [...group.children]) { group.remove(c); c.traverse?.(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); } }

function draw() {
  clear();
  const asm = raw.assembly.value, res = raw.result.value; if (!asm || !res) return;
  const geoms = asm.panels.map(p => panelGeometry(asm, p));
  asm.panels.forEach((p, i) => {
    const g = geoms[i], pos = [], bump = p.kind === 'domed' ? (p.domeHeightMm || 0) : 0;
    const apex = g.center.map((c, k) => c + g.normal[k] * bump);
    for (let k = 0; k < g.pts.length; k++) pos.push(...g.pts[k], ...g.pts[(k + 1) % g.pts.length], ...apex);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: KIND[p.kind] || 0x999999, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide, flatShading: true })));
  });
  const pair = s => [asm.vertices[s.a], asm.vertices[s.b]], S = res.lattice.struts;
  group.add(segs(S.filter(s => !s.open || !state.layers.open).map(pair), 0xe8e8f0));
  if (state.layers.open) group.add(segs(S.filter(s => s.open).map(pair), 0xff5252));
  const idx = new Map(asm.panels.map((p, i) => [p.id, i]));
  if (state.layers.data) {
    const lift = i => geoms[i].center.map((c, k) => c + geoms[i].normal[k] * 3);
    res.data.chains.forEach((c, ci) => {
      const pts = c.panels.map(id => lift(idx.get(id)));
      if (c.from && c.from !== 'controller') pts.unshift(lift(idx.get(c.from)));
      if (pts.length > 1) group.add(lines(pts, new THREE.Color().setHSL((ci * 0.19 + 0.55) % 1, 0.9, 0.62).getHex()));
    });
  }
  if (res.controller) {
    const i = idx.get(res.controller), m = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    m.position.copy(V(geoms[i].center.map((c, k) => c + geoms[i].normal[k] * 4))); group.add(m);
  }
  if (state.layers.power) for (const inj of res.power.injections.slice(1)) {
    const i = idx.get(inj.at), m = new THREE.Mesh(new THREE.OctahedronGeometry(3.5), new THREE.MeshBasicMaterial({ color: 0xf5d76e }));
    m.position.copy(V(geoms[i].center.map((c, k) => c + geoms[i].normal[k] * 4))); group.add(m);
  }
  if (state.layers.nodes) for (const n of res.lattice.nodes) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xcfd0e6 })); m.position.copy(V(n.position)); group.add(m);
  }
  if (fitKey !== state.version) { fitKey = state.version; frame(); }
}
function frame() {
  const box = new THREE.Box3().setFromObject(group); if (box.isEmpty()) return;
  const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2 || 50;
  controls.target.copy(c); camera.position.copy(c).add(new THREE.Vector3(1.1, -1.4, 0.9).normalize().multiplyScalar(r * 2.6)); controls.update();
}
onMounted(() => { init(); draw(); });
onBeforeUnmount(() => { cancelAnimationFrame(anim); ro?.disconnect(); clear(); renderer?.dispose(); renderer?.domElement.remove(); });
watch(() => [state.version, state.layers.data, state.layers.power, state.layers.open, state.layers.nodes], draw);
</script>

<template><div ref="host" class="tvp"></div></template>
<style>.tvp { position:absolute; inset:0; }</style>
