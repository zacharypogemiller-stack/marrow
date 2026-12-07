// Marrow: the 3D skeleton viewer.
// Each bone's colour comes from its own material in the model file and is never changed here:
// choosing, hovering and quizzes point at a bone with an outline and a label, not a new colour.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { search } from './quiz.js';

// model: which model file a section shows (default: its own id).
// only(part): the pieces the section teaches; the rest of the model stays as a faint, unclickable backdrop.
// hardOnly(part): pieces left out of the list and Easy/Medium practice, but asked in Hard.
const isTooth = (p) => p.group === 'Teeth';
const isEar = (p) => p.group === 'Ear ossicles';
const isHand = (p) => ['Carpal bones', 'Metacarpal bones', 'Phalanges of the hand'].includes(p.group);
const isFoot = (p) => ['Tarsal bones', 'Metatarsal bones', 'Phalanges of the foot'].includes(p.group);
// parent: shown nested under that section in the menu
// gather: pull the left and right pieces this far apart (metres) so both fill the view; view: the direction the camera looks from
// backdrop: 'none' hides the rest of the model instead of showing it faintly
const SECTIONS = [
  { id: 'skull', name: 'Skull', hardOnly: (p) => isTooth(p) || isEar(p), aside: { to: ['teeth', 'ear'], text: 'Teeth and ear bones have their own sections. Hard practice here includes them.' } },
  { id: 'teeth', name: 'Teeth', parent: 'skull', model: 'skull', only: isTooth },
  { id: 'ear', name: 'Ear bones', parent: 'skull', model: 'skull', only: isEar, gather: 0.02, backdrop: 'none', view: [0.2, 0.25, 1] },
  { id: 'spine', name: 'Vertebral column' },
  { id: 'thoracic-cage', name: 'Thoracic cage' },
  { id: 'upper-limb-bones', name: 'Upper limb', hardOnly: isHand, aside: { to: ['hand'], text: 'The hand bones have their own section. Hard practice here includes them.' } },
  { id: 'hand', name: 'Hand', parent: 'upper-limb-bones', model: 'upper-limb-bones', only: isHand, gather: 0.3 },
  { id: 'lower-limb-bones', name: 'Lower limb', hardOnly: isFoot, aside: { to: ['foot'], text: 'The foot bones have their own section. Hard practice here includes them.' } },
  { id: 'foot', name: 'Foot', parent: 'lower-limb-bones', model: 'lower-limb-bones', only: isFoot, view: [0, 1.15, 1] },
  // the whole-skeleton quiz: every bone model at once; search leaves it out (each bone is found in its own section)
  { id: 'body', name: 'Whole skeleton', models: ['skull', 'spine', 'thoracic-cage', 'upper-limb-bones', 'lower-limb-bones'], noSearch: true },
];
// numbers: top sections 01, 02, ...; nested ones 01a, 01b; plates I, Ia, Ib, ...
{
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  let top = 0, sub = 0;
  for (const s of SECTIONS) {
    if (!s.parent) { top++; sub = 0; s.num = String(top).padStart(2, '0'); s.plate = ROMAN[top - 1]; }
    else { const l = 'abcdefgh'[sub++]; s.num = String(top).padStart(2, '0') + l; s.plate = ROMAN[top - 1] + l; }
  }
}
const modelsOf = (s) => s.models || [s.model || s.id];
// a section's parts (all of them) and the ones it teaches outside Hard, from the JSON files alone
const partsCache = new Map();
function partsFor(s) {
  if (!partsCache.has(s.id)) partsCache.set(s.id, Promise.all(modelsOf(s).map((m) => fetch(`data/parts_${m}.json`).then((r) => r.json())))
    .then((lists) => { const all = lists.flat(), parts = s.only ? all.filter(s.only) : all; return { all, parts, learn: learnable(s, parts) }; }));
  return partsCache.get(s.id);
}
// the pieces a section teaches outside Hard practice
const learnable = (s, parts) => parts.filter((p) => (!s.only || s.only(p)) && !(s.hardOnly && s.hardOnly(p)));
const INK = new THREE.Color('#22201C'), ACCENT = new THREE.Color('#B2452B');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s) => document.querySelector(s);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// ---------- 3D setup ----------
const canvas = $('#gl'), main = $('#viewer');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NoToneMapping;           // keep the stored colours as they are
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = !reduced; controls.dampingFactor = 0.12; controls.screenSpacePanning = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0xb8ae9c, 1.6));
const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(2, 3, 4); camera.add(key);
const rim = new THREE.DirectionalLight(0xffffff, 0.7); rim.position.set(-3, 1, -2); camera.add(rim);
scene.add(camera);

// Outlines: a thin ring around the chosen bone's silhouette.
// The bone marks its own pixels in the stencil buffer, then a slightly larger copy is drawn
// only outside those pixels. The bone's own colour is never touched.
function outlineMaterial(color, px) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: color }, k: { value: px } },
    vertexShader: `uniform float k; attribute vec3 onormal; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0);
      vec3 n = normalize(normalMatrix*onormal); mv.xyz += n * k * -mv.z; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 color; void main(){ gl_FragColor = vec4(color,1.0); }`,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc,
    stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp,
  });
}
const OUT_SEL = outlineMaterial(INK, 0.0022), OUT_HOV = outlineMaterial(ACCENT, 0.0016);
// a right answer: the outline swells and settles (the bone's colour is untouched)
let pulseT = 0;
const pulse = () => { if (!reduced) pulseT = 1; };
// one smooth direction per corner point, shared by every copy of that point, so the ring has no gaps
function outlineNormals(g) {
  const pos = g.attributes.position, nor = g.attributes.normal, sum = new Map(), keyOf = (i) =>
    `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
  for (let i = 0; i < pos.count; i++) { const k = keyOf(i), v = sum.get(k) || [0, 0, 0]; v[0] += nor.getX(i); v[1] += nor.getY(i); v[2] += nor.getZ(i); sum.set(k, v); }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const v = sum.get(keyOf(i)), l = Math.hypot(...v) || 1; out.set([v[0] / l, v[1] / l, v[2] / l], i * 3); }
  g.setAttribute('onormal', new THREE.BufferAttribute(out, 3));
}
function shell(m) {
  if (!m.userData.shell) {
    if (!m.geometry.attributes.onormal) outlineNormals(m.geometry);
    const s = new THREE.Mesh(m.geometry, OUT_SEL); s.visible = false; s.raycast = () => {}; s.renderOrder = 2; m.add(s); m.userData.shell = s;
  }
  return m.userData.shell;
}
function markStencil(m, on) {
  Object.assign(m.material, on
    ? { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp }
    : { stencilWrite: false });
  m.renderOrder = on ? 1 : 0;
}

const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
const loader = new GLTFLoader().setDRACOLoader(draco);
const cache = new Map();

// ---------- state ----------
let sec = null;          // { id, root, meshes:[], parts:[], centre, radius, byName }
let selected = [];       // meshes
let hovered = null;
let pulled = false, pullT = 0, xray = false;
let quiz = null;          // set by quiz.js while a practice round runs: { onPick(mesh), label(mesh) }
const history = [];

function resize() {
  const w = main.clientWidth, h = main.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  $('#lead').setAttribute('viewBox', `0 0 ${w} ${h}`);
}
new ResizeObserver(resize).observe(main);

// ---------- loading a section ----------
async function loadSection(id) {
  if (cache.has(id)) return cache.get(id);
  const meta = SECTIONS.find((x) => x.id === id), names = modelsOf(meta), got = new Array(names.length).fill(0);
  const [scenes, { all, parts }] = await Promise.all([
    Promise.all(names.map((m, i) => loader.loadAsync(`models/${m}.glb`, (e) => {
      if (e.total) { got[i] = e.loaded / e.total; $('#status').textContent = `Loading ${Math.round(got.reduce((a, b) => a + b) / names.length * 100)}%`; }
    }).then((g) => g.scene))),
    partsFor(meta),
  ]);
  const root = scenes.length === 1 ? scenes[0] : new THREE.Group().add(...scenes), meshes = [], byName = new Map(), backdrop = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const norm = (n) => (n || '').replace(/[\s_]+/g, ' ').trim();   // three.js turns spaces in names into underscores
    const info = all.find((p) => p.name === norm(o.name)) || all.find((p) => p.name === norm(o.parent?.name));
    if (!info) return;
    o.material = o.material.clone();
    o.material.roughness = 0.62; o.material.metalness = 0;
    o.geometry.computeBoundingBox();
    if (!parts.includes(info)) {   // backdrop: its own colour, faint, cannot be clicked
      Object.assign(o.material, { transparent: true, opacity: 0.16, depthWrite: false });
      o.raycast = () => {}; o.renderOrder = -1; o.userData.side = info.side; if (meta.backdrop === 'none') o.visible = false; backdrop.push(o); return;
    }
    o.userData.part = info;
    if (byName.has(info.name)) return;
    meshes.push(o); byName.set(info.name, o);
  });
  if (meta.gather) {   // move the left and right pieces (and their faint backdrop) toward the middle
    root.updateMatrixWorld(true);
    for (const side of ['left', 'right']) {
      const ms = meshes.filter((m) => m.userData.part.side === side); if (!ms.length) continue;
      const bx = new THREE.Box3(); ms.forEach((m) => bx.expandByObject(m));
      const dx = (side === 'left' ? 1 : -1) * meta.gather / 2 - bx.getCenter(new THREE.Vector3()).x;
      for (const o of [...ms, ...backdrop.filter((b) => b.userData.side === side)]) o.position.x += dx;
    }
    root.updateMatrixWorld(true);
  }
  const box = new THREE.Box3(); meshes.forEach((m) => box.expandByObject(m));
  const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  for (const m of meshes) {
    const c = m.geometry.boundingBox.getCenter(new THREE.Vector3()); m.localToWorld(c);
    m.userData.home = m.position.clone();
    m.userData.away = c.sub(centre);   // direction for pull apart (world space; root has no rotation)
  }
  const s = { id, meta, root, meshes, parts, learn: learnable(meta, parts), byName, backdrop, centre, size, radius: size.length() / 2 };
  cache.set(id, s); return s;
}

let showing = 0;   // only the newest section request may take the stage
async function show(id) {
  const meta = SECTIONS.find((x) => x.id === id) || SECTIONS[0];
  $('#status').textContent = 'Loading';
  document.querySelectorAll('.sections a').forEach((a) => { if (a.dataset.id === meta.id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  openFamily(meta.parent || meta.id, true);
  let s;
  const ticket = ++showing;
  try { s = await loadSection(meta.id); } catch (e) { if (ticket === showing) $('#status').textContent = 'The model did not load. Check the connection and reload.'; console.error(e); return; }
  if (ticket !== showing) return;   // a newer section was asked for meanwhile
  if (sec) scene.remove(sec.root);
  sec = s; scene.add(s.root);
  selected = []; hovered = null; history.length = 0; xray = false; pulled = false; pullT = 0;
  for (const m of s.meshes) { m.visible = true; m.position.copy(m.userData.home); m.userData.peeled = false; setXray(m, false); }
  peelMode = false; deeper = null;
  $('#status').textContent = '';
  $('#crumb').textContent = meta.name; $('#title').textContent = meta.name;
  $('#plate').textContent = `Plate ${meta.plate}, ${meta.name.toLowerCase()}`;
  const named = new Set(s.learn.map((p) => p.bone)).size;
  $('#kicker').textContent = `Section ${meta.num} · ${s.learn.length} pieces · ${named} names`;
  document.title = `${meta.name}: Marrow`;
  try { localStorage.setItem('marrow:last', meta.id); } catch {}
  buildList(); frame(true); syncTools(); syncSelection();
  dispatchEvent(new CustomEvent('marrow:section', { detail: s.id }));
  if (pending) { const b = pending; pending = null; choose(s.parts.filter((p) => p.bone === b).map((p) => s.byName.get(p.name)), false); }
}

function frame(instant) {
  if (!sec) return;
  // fit the section's height and width inside the space above the toolbar
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), { x: W, y: H, z: D } = sec.size;
  const room = 0.78;   // share of the view the model may fill
  const d = Math.max(H / 2 / (t * room), Math.max(W, D) / 2 / (t * camera.aspect * room)) + D / 2;
  const dir = new THREE.Vector3(...(SECTIONS.find((x) => x.id === sec.id).view || [0.55, 0.12, 1])).normalize();
  const target = sec.centre.clone().add(new THREE.Vector3(0, -H * 0.03, 0)); // nudge up, clear of the toolbar
  const to = { target, pos: target.clone().addScaledVector(dir, d) };
  if (instant || reduced) { fly = null; controls.target.copy(to.target); camera.position.copy(to.pos); controls.update(); return; }
  tween(to);
}
let fly = null;
function tween(to) { fly = { t: 0, fromT: controls.target.clone(), fromP: camera.position.clone(), ...to }; }

// ---------- the parts list ----------
function buildList() {
  const groups = new Map();
  for (const p of sec.learn) { if (!groups.has(p.group)) groups.set(p.group, new Map()); const g = groups.get(p.group); if (!g.has(p.bone)) g.set(p.bone, []); g.get(p.bone).push(p); }
  const el = $('#bones'); el.innerHTML = '';
  const aside = sec.meta.aside;
  if (aside) {
    const p = document.createElement('p'); p.className = 'aside';
    p.innerHTML = `${aside.text} ` + aside.to.map((id) => SECTIONS.find((x) => x.id === id)).map((t) => `<a href="#/${t.id}">${t.name}</a>`).join(' · ');
    el.append(p);
  }
  for (const [gname, bones] of groups) {
    const gb = document.createElement('button'); gb.className = 'grp';
    gb.innerHTML = `<span>${gname}</span><span class="mono">${bones.size}</span>`;
    gb.title = `Choose all ${gname.toLowerCase()}`;
    gb.onclick = () => choose([...bones.values()].flat().map((p) => sec.byName.get(p.name)), true);
    el.append(gb);
    const many = bones.size > 20; let i = 0; const extra = [];
    for (const [bone, ps] of bones) {
      const b = document.createElement('button'); b.className = 'part'; b.dataset.bone = bone; b.setAttribute('aria-pressed', 'false');
      const sides = ps.map((p) => p.side);
      const label = sides.includes('mid') ? 'single' : sides.length === 2 ? 'L · R' : sides[0] === 'left' ? 'L' : 'R';
      b.innerHTML = `<span class="sw" style="background:${ps[0].colour}"></span><span>${cap(bone)}</span><span class="mono">${label}</span>`;
      b.onclick = () => choose(ps.map((p) => sec.byName.get(p.name)), true);
      if (many && i++ >= 12) { b.hidden = true; extra.push(b); }
      el.append(b);
    }
    if (extra.length) {
      const m = document.createElement('button'); m.className = 'more'; m.textContent = `Show ${extra.length} more`;
      m.onclick = () => { extra.forEach((x) => (x.hidden = false)); m.remove(); };
      el.append(m);
    }
  }
}

// ---------- choosing ----------
// focus: turn to the chosen bones, move in on small ones, and fade whatever hides them from there.
function choose(meshes, focus) {
  selected = meshes.filter(Boolean); deeper = null;
  if (focus && selected.length) {
    const box = new THREE.Box3(); selected.forEach((m) => box.expandByObject(m));
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    const off = camera.position.clone().sub(controls.target);
    const dist = Math.min(off.length(), Math.max(r * 10, sec.radius * 0.9));
    const pos = c.clone().addScaledVector(off.normalize(), dist);
    remember(); selected.forEach((m) => (m.visible = true)); unpeel(); peelInFront(pos, selected);
    if (reduced) { controls.target.copy(c); camera.position.copy(pos); controls.update(); } else tween({ target: c, pos });
  }
  syncSelection();
}
// ---------- peeling: fading bones out of the way (own colour, see-through, not clickable) ----------
let peelMode = false;   // while on, a click peels the bone instead of choosing it
let deeper = null;      // { x, y, cam, hits, k } after a click, so a second click on the same spot goes one bone deeper
function peel(m, on = true) { m.userData.peeled = on; setXray(m, on || (xray && !selected.includes(m))); }
function unpeel() { if (sec) sec.meshes.forEach((m) => m.userData.peeled && peel(m, false)); }
// fade every bone between a viewpoint and the chosen ones; true if any was in the way
function peelInFront(from, targets) {
  let any = false;
  for (const t of targets) {
    const c = t.geometry.boundingBox.getCenter(new THREE.Vector3()); t.localToWorld(c);
    ray.set(from, c.clone().sub(from).normalize());
    for (const h of ray.intersectObjects(sec.meshes.filter((m) => m.visible), false)) {
      if (targets.includes(h.object)) break;
      if (!h.object.userData.peeled) { peel(h.object); any = true; }
    }
  }
  return any;
}
function syncSelection() {
  paintShells();
  const bones = new Set(selected.map((m) => m.userData.part.bone));
  document.querySelectorAll('.part').forEach((b) => {
    const on = bones.has(b.dataset.bone); b.setAttribute('aria-pressed', String(on));
    if (on && b.hidden) b.hidden = false;
  });
  const first = document.querySelector('.part[aria-pressed=true]');
  if (first) first.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  if (xray) sec.meshes.forEach((m) => setXray(m, !selected.includes(m)));
  syncTools();
}
function syncTools() {
  const any = selected.length > 0, hidden = sec && sec.meshes.some((m) => !m.visible || m.userData.peeled);
  $('[data-act=hide]').disabled = !any || !!quiz; $('[data-act=isolate]').disabled = !any || !!quiz;
  $('[data-act=showall]').disabled = !hidden; $('[data-act=undo]').disabled = history.length === 0 || !!quiz;
  $('[data-act=pull]').setAttribute('aria-pressed', String(pulled));
  $('[data-act=xray]').setAttribute('aria-pressed', String(xray));
  $('[data-act=peel]').setAttribute('aria-pressed', String(peelMode));
  canvas.classList.toggle('peeling', peelMode);
  document.querySelectorAll('.part').forEach((b) => {
    const ms = sec.parts.filter((p) => p.bone === b.dataset.bone).map((p) => sec.byName.get(p.name)).filter(Boolean);
    b.classList.toggle('off', ms.length > 0 && ms.every((m) => !m.visible));
  });
}

// ---------- tools ----------
function remember() {
  if (!sec) return; history.push({ vis: sec.meshes.map((m) => m.visible), peeled: sec.meshes.map((m) => !!m.userData.peeled), pulled, xray }); if (history.length > 50) history.shift(); }
function setXray(m, on) {
  on = on || !!m.userData.peeled;
  m.material.transparent = on; m.material.opacity = on ? 0.14 : 1; m.material.depthWrite = !on; m.material.needsUpdate = true;
}
const act = {
  // every tool waits for a model; during practice, tools that would hide or clear the asked bone are off
  reset() { selected = []; syncSelection(); frame(); },
  pull() {
    remember(); pulled = !pulled;
    // step back while the pieces spread out, and in again when they close
    const off = camera.position.clone().sub(controls.target).multiplyScalar(pulled ? 1.5 : 1 / 1.5);
    const to = { target: controls.target.clone(), pos: controls.target.clone().add(off) };
    if (reduced) { camera.position.copy(to.pos); controls.update(); } else tween(to);
    syncTools();
  },
  hide() { if (!selected.length) return; remember(); selected.forEach((m) => (m.visible = false)); selected = []; syncSelection(); },
  isolate() { if (!selected.length) return; remember(); sec.meshes.forEach((m) => (m.visible = selected.includes(m))); syncSelection(); },
  xray() { remember(); xray = !xray; sec.meshes.forEach((m) => setXray(m, xray && !selected.includes(m))); syncTools(); },
  showall() { remember(); sec.meshes.forEach((m) => (m.visible = true)); unpeel(); peelMode = false; syncSelection(); },
  peel() { peelMode = !peelMode; syncTools(); },
  undo() {
    const h = history.pop(); if (!h) return;
    sec.meshes.forEach((m, i) => { m.visible = h.vis[i]; m.userData.peeled = h.peeled[i]; }); pulled = h.pulled;
    xray = h.xray; sec.meshes.forEach((m) => setXray(m, xray && !selected.includes(m))); syncSelection();
  },
};
const QUIZ_OFF = new Set(['hide', 'isolate', 'undo']);
function run(name) { if (!sec || (quiz && QUIZ_OFF.has(name))) return; if (quiz && name === 'reset') { frame(); return; } act[name](); }
document.querySelectorAll('.toolbar button').forEach((b) => (b.onclick = () => run(b.dataset.act)));

// ---------- picking with the mouse ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
let down = null;
// every clickable bone under the pointer, nearest first (faded and peeled bones are skipped)
function hitsAt(e) {
  const r = canvas.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const vis = sec ? sec.meshes.filter((m) => m.visible && !m.userData.peeled && !(xray && !selected.includes(m) && selected.length)) : [];
  const out = [];
  for (const h of ray.intersectObjects(vis, false)) if (!out.includes(h.object)) out.push(h.object);
  return out;
}
const pick = (e) => hitsAt(e)[0] || null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; canvas.classList.add('drag'); });
addEventListener('pointerup', () => canvas.classList.remove('drag'));
canvas.addEventListener('pointermove', (e) => {
  if (e.buttons) { setHover(null); $('#tag').hidden = true; return; }
  const m = pick(e); setHover(m);
  const tag = $('#tag');
  if (m && !selected.includes(m) && !quiz) {
    const r = main.getBoundingClientRect();
    tag.hidden = false; tag.textContent = cap(m.userData.part.name);
    tag.style.left = `${e.clientX - r.left}px`; tag.style.top = `${e.clientY - r.top}px`;
  } else tag.hidden = true;
});
canvas.addEventListener('pointerleave', () => { setHover(null); $('#tag').hidden = true; });
canvas.addEventListener('click', (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
  const hits = hitsAt(e), m = hits[0] || null;
  $('#tag').hidden = true;
  // Option-click, or a click in Peel mode, fades the bone out of the way (in practice too; never counts as an answer)
  if ((e.altKey || peelMode) && m && !(quiz && quiz.target?.().includes(m))) { remember(); peel(m); if (selected.includes(m)) selected = selected.filter((x) => x !== m); deeper = null; syncSelection(); return; }
  if (quiz) { if (m) quiz.onPick(m); return; }
  if (!m) { choose([]); return; }
  if (e.shiftKey) { choose(selected.includes(m) ? selected.filter((x) => x !== m) : [...selected, m]); return; }
  // a second click on the same spot, without turning the model, goes one bone deeper
  const d = deeper, same = d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8 && camera.position.distanceTo(d.cam) < 1e-6;
  if (same && d.k + 1 < d.hits.length) {
    remember(); const k = d.k + 1; peel(d.hits[k - 1]);
    choose([d.hits[k]]); deeper = { ...d, k };
    syncSelection(); return;
  }
  choose([m]);
  deeper = { x: e.clientX, y: e.clientY, cam: camera.position.clone(), hits: hits, k: 0 };
});
function setHover(m) { if (hovered === m) return; hovered = m; paintShells(); canvas.classList.toggle('hot', !!m); }
function paintShells() {
  if (!sec) return;
  for (const m of sec.meshes) {
    const sel = selected.includes(m), hov = m === hovered && !sel;
    if (!sel && !hov && !m.userData.shell) continue;
    const s = shell(m); s.visible = sel || hov; s.material = sel ? OUT_SEL : OUT_HOV; markStencil(m, sel || hov);
  }
}

// ---------- the leader-line label for the chosen bone ----------
const v3 = new THREE.Vector3();
function drawLead() {
  const svg = $('#lead');
  const m = selected.find((x) => x.visible);
  if (!m || !sec) { svg.innerHTML = ''; return; }
  const w = main.clientWidth, h = main.clientHeight;
  m.geometry.boundingBox.getCenter(v3); m.localToWorld(v3);
  // aim at the surface: cast from the camera toward the bone's centre
  ray.set(camera.position, v3.clone().sub(camera.position).normalize());
  const hit = ray.intersectObject(m, false)[0]; if (hit) v3.copy(hit.point);
  v3.project(camera);
  const x = (v3.x + 1) / 2 * w, y = (1 - v3.y) / 2 * h;
  if (v3.z > 1 || x < 0 || x > w || y < 0 || y > h) { svg.innerHTML = ''; return; }
  const left = x > w / 2, lx = left ? 40 : w - 40, ly = Math.max(100, Math.min(h - 120, y - 40));
  const p = m.userData.part, extra = selected.length > 1 && !quiz ? ` + ${selected.length - 1} more` : '';
  const behind = deeper && deeper.hits[deeper.k] === m && selected.length === 1 ? deeper.hits.length - deeper.k - 1 : 0;
  const said = quiz ? quiz.label(m) : { title: cap(p.name), sub: behind ? `${p.group} · click again for the ${behind === 1 ? 'bone' : `${behind} bones`} behind` : p.group + extra };
  if (!said) { svg.innerHTML = `<circle cx="${x}" cy="${y}" r="3"/>`; return; }
  const anchor = left ? 'start' : 'end';
  svg.innerHTML = `<circle cx="${x}" cy="${y}" r="3"/><line x1="${x}" y1="${y}" x2="${lx}" y2="${ly}"/>` +
    `<text x="${lx}" y="${ly - 26}" text-anchor="${anchor}">${said.title}</text>` +
    `<text class="sub" x="${lx}" y="${ly - 8}" text-anchor="${anchor}">${said.sub || ''}</text>`;
}

// ---------- the loop (paused when the tab is hidden) ----------
const clock = new THREE.Clock();
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / 0.6); const k = 1 - Math.pow(1 - fly.t, 3);
    controls.target.lerpVectors(fly.fromT, fly.target, k); camera.position.lerpVectors(fly.fromP, fly.pos, k);
    if (fly.t >= 1) fly = null;
  }
  if (sec) {
    const goal = pulled ? 1 : 0;
    if (pullT !== goal) {
      pullT = reduced ? goal : THREE.MathUtils.clamp(pullT + Math.sign(goal - pullT) * dt / 0.7, 0, 1);
      const k = pullT < .5 ? 4 * pullT ** 3 : 1 - Math.pow(-2 * pullT + 2, 3) / 2;
      for (const m of sec.meshes) m.position.copy(m.userData.home).addScaledVector(m.userData.away, k * 0.7);
    }
  }
  if (pulseT > 0) {
    pulseT = Math.max(0, pulseT - dt / 0.45);
    OUT_SEL.uniforms.k.value = 0.0022 * (1 + 1.6 * Math.sin(Math.PI * (1 - pulseT)) * pulseT);
  }
  controls.update();
  renderer.render(scene, camera);
  drawLead();
}
renderer.setAnimationLoop(loop);
document.addEventListener('visibilitychange', () => renderer.setAnimationLoop(document.hidden ? null : loop));

// ---------- tabs ----------
for (const [t, p] of [['#tab-bones', '#bones'], ['#tab-practice', '#practice']]) {
  $(t).onclick = () => {
    document.querySelectorAll('[role=tab]').forEach((x) => x.setAttribute('aria-selected', String(x === $(t))));
    $('#bones').hidden = p !== '#bones'; $('#practice').hidden = p !== '#practice';
  };
}

// ---------- search across every section ----------
let index = null;
async function buildIndex() {
  if (index) return index;
  const all = await Promise.all(SECTIONS.filter((s) => !s.noSearch).map((s) => partsFor(s).then(({ learn }) => learn.map((p) => ({ ...p, sec: s })))));
  const seen = new Map();
  for (const p of all.flat()) { const k = `${p.sec.id}|${p.bone}`; if (!seen.has(k)) seen.set(k, { bone: p.bone, sec: p.sec }); }
  return (index = [...seen.values()]);
}
const find = $('#find'), found = $('#found');
let hits = [], cur = 0;
find.addEventListener('input', async () => {
  const q = find.value.trim().toLowerCase();
  if (!q) { found.hidden = true; return; }
  const idx = await buildIndex();
  const names = search(q, [...new Set(idx.map((x) => x.bone))]);   // typos and everyday names are fine
  hits = names.flatMap((n) => idx.filter((x) => x.bone === n)).slice(0, 12); cur = 0;
  found.innerHTML = hits.length ? hits.map((x, i) => `<li><button role="option" aria-selected="${i === 0}" data-i="${i}">${cap(x.bone)}<span>${x.sec.name}</span></button></li>`).join('') : '<li><button disabled>No bone by that name</button></li>';
  found.hidden = false;
});
find.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); cur = (cur + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % Math.max(hits.length, 1); found.querySelectorAll('[role=option]').forEach((b, i) => b.setAttribute('aria-selected', String(i === cur))); }
  if (e.key === 'Enter' && hits[cur]) go(hits[cur]);
  if (e.key === 'Escape') { find.value = ''; found.hidden = true; find.blur(); }
});
found.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) go(hits[+b.dataset.i]); });
let pending = null;   // a bone to choose once its section has loaded
async function go(x) {
  if (quiz) { find.value = ''; found.hidden = true; return; }   // no looking up answers mid-round
  find.value = ''; found.hidden = true;
  if (!sec || sec.id !== x.sec.id) { pending = x.bone; location.hash = `#/${x.sec.id}`; return; }   // hashchange loads it
  choose(sec.parts.filter((p) => p.bone === x.bone).map((p) => sec.byName.get(p.name)), true);
}

// ---------- keys ----------
addEventListener('keydown', (e) => {
  if (e.target.closest('input,dialog')) return;
  if (e.key === '/') { e.preventDefault(); find.focus(); return; }
  if (e.key === 'Escape') { if (!quiz) choose([]); return; }
  const k = { r: 'reset', p: 'pull', h: 'hide', i: 'isolate', x: 'xray', e: 'peel', a: 'showall', u: 'undo' }[e.key.toLowerCase()];
  if (k && !e.metaKey && !e.ctrlKey && !e.altKey) run(k);
});

// ---------- sections and routing ----------
async function counts() {
  const ol = $('#sections'), row = (s) => `<a href="#/${s.id}" data-id="${s.id}"><span class="n mono">${s.num}</span><span>${s.name}</span><span class="c mono" id="c-${s.id}"></span></a>`;
  ol.innerHTML = SECTIONS.filter((s) => !s.parent).map((s) => {
    const kids = SECTIONS.filter((k) => k.parent === s.id);
    if (!kids.length) return `<li>${row(s)}</li>`;
    return `<li class="family" data-family="${s.id}">${row(s)}<button class="fold" aria-expanded="false" aria-controls="sub-${s.id}" aria-label="Show ${kids.map((k) => k.name.toLowerCase()).join(' and ')}"><i></i></button>
      <ol class="sub" id="sub-${s.id}" hidden>${kids.map((k) => `<li>${row(k)}</li>`).join('')}</ol></li>`;
  }).join('');
  ol.querySelectorAll('.fold').forEach((b) => (b.onclick = () => openFamily(b.closest('.family').dataset.family, b.getAttribute('aria-expanded') !== 'true')));
  for (const s of SECTIONS) partsFor(s).then(({ learn }) => { $(`#c-${s.id}`).textContent = new Set(learn.map((p) => p.bone)).size; });
}
function openFamily(id, open) {
  const li = document.querySelector(`.family[data-family="${id}"]`); if (!li) return;
  li.querySelector('.fold').setAttribute('aria-expanded', String(open)); li.querySelector('.sub').hidden = !open;
}
$('#creditlink').onclick = (e) => { e.preventDefault(); $('#credits').showModal(); };
addEventListener('hashchange', () => show(location.hash.replace('#/', '')));
const LAST = 'marrow:last';
const start = location.hash.replace('#/', '') || (() => { try { return localStorage.getItem(LAST); } catch { return null; } })() || 'skull';
counts(); resize(); show(start);
// Point at bones for a quiz: outline them, turn the camera toward them,
// and fade the other bones only if something is in the way. Colours stay as they are.
function focus(meshes, { fly: doFly = true, fresh = false } = {}) {
  sec.meshes.forEach((m) => { m.visible = true; if (fresh) m.userData.peeled = false; setXray(m, false); }); xray = false; deeper = null;
  selected = meshes.filter(Boolean); syncSelection();
  if (!selected.length) return;
  const box = new THREE.Box3(); selected.forEach((m) => box.expandByObject(m));
  const c = box.getCenter(new THREE.Vector3());
  const out = c.clone().sub(sec.centre); out.y *= 0.3;
  // move in on small bones (an ear bone is a few millimetres), keeping some of the section around it
  const r = box.getSize(new THREE.Vector3()).length() / 2;
  const dist = Math.min(camera.position.distanceTo(controls.target), Math.max(r * 9, sec.radius * 2.6));
  let dir = out.lengthSq() > 1e-6 ? out.normalize() : new THREE.Vector3(0, 0, 1);
  if (dir.z < 0.25) dir.z = 0.25; dir.normalize();                 // keep a mostly front-ish view
  const target = doFly ? sec.centre.clone().lerp(c, r * 9 < sec.radius ? 0.6 : 0.5) : controls.target.clone();
  const pos = target.clone().addScaledVector(dir, dist);
  // is anything else in front of the bone from there?
  ray.set(pos, c.clone().sub(pos).normalize());
  const first = ray.intersectObjects(sec.meshes.filter((m) => m.visible), false)[0];
  if (doFly && first && !selected.includes(first.object)) { xray = true; sec.meshes.forEach((m) => setXray(m, !selected.includes(m))); }
  if (doFly && !reduced) tween({ target, pos }); else if (doFly) { controls.target.copy(target); camera.position.copy(pos); controls.update(); }
  syncTools();
}
function setQuiz(q) {
  quiz = q; selected = []; hovered = null; history.length = 0; pulled = false; pullT = 0; deeper = null;
  if (sec) { sec.meshes.forEach((m) => { m.visible = true; m.position.copy(m.userData.home); m.userData.peeled = false; setXray(m, false); }); xray = false; peelMode = false; syncSelection(); }
  document.body.classList.toggle('quizzing', !!q); $('#tag').hidden = true;
}
// screen point of a bone's centre, and the clickable bone on top at a screen point (used by the automatic tests)
function screenOf(m, onSurface = false) {
  const r = canvas.getBoundingClientRect(), toScreen = (v) => { v.project(camera); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; };
  const c = m.geometry.boundingBox.getCenter(new THREE.Vector3()); m.localToWorld(c);
  if (!onSurface) return toScreen(c);
  // a pixel where the bone itself is under the pointer (a ring-shaped bone like the stapes is hollow in the middle)
  const s = toScreen(c.clone());
  for (let rad = 0; rad < 30; rad++) for (let a = 0; a < 16; a++) {
    const x = s.x + Math.cos(a / 16 * Math.PI * 2) * rad, y = s.y + Math.sin(a / 16 * Math.PI * 2) * rad;
    ptr.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, camera);
    if (ray.intersectObject(m, false).length) return { x, y };
  }
  return s;
}
const topAt = (x, y) => pick({ clientX: x, clientY: y })?.userData.part.name || null;
window.marrow = { partsFor, get sec() { return sec; }, get selected() { return selected; }, choose, act, show, focus, setQuiz, frame, SECTIONS, screenOf, topAt, pulse,
  pick: (m) => quiz?.onPick(m) };   // pick() lets the automatic tests click a bone
import('./quiz.js').then((q) => q.init(window.marrow));
