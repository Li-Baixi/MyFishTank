// three.js scene built from the model: every sheet becomes an extruded shape with its
// holes, edges drawn as line work, so the 3D view and the 2D drawings cannot disagree.
import * as THREE from './vendor/three.module.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { explodeOffset } from './model.js';

const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// OKLCH tokens are read through a 1x1 canvas, which parses any CSS colour.
function cssColor(name) {
  const c = cssColor.c || (cssColor.c = document.createElement('canvas'));
  c.width = c.height = 1;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.clearRect(0, 0, 1, 1);
  x.fillStyle = '#000';
  x.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#000';
  x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace);
}

function shapeOf(q) {
  const sh = new THREE.Shape(q.outline.map((p) => new THREE.Vector2(p[0], p[1])));
  q.holes.forEach((h) => {
    const p = new THREE.Path();
    if (h.k === 'c') p.absarc(h.x, h.y, h.d / 2, 0, Math.PI * 2, true);
    else {
      const k = Math.min(h.r || 0, h.w / 2, h.h / 2), x = h.x, y = h.y, w = h.w, hh = h.h;
      p.moveTo(x + k, y); p.lineTo(x + w - k, y);
      if (k > 0) p.quadraticCurveTo(x + w, y, x + w, y + k);
      p.lineTo(x + w, y + hh - k);
      if (k > 0) p.quadraticCurveTo(x + w, y + hh, x + w - k, y + hh);
      p.lineTo(x + k, y + hh);
      if (k > 0) p.quadraticCurveTo(x, y + hh, x, y + hh - k);
      p.lineTo(x, y + k);
      if (k > 0) p.quadraticCurveTo(x, y, x + k, y);
    }
    sh.holes.push(p);
  });
  return sh;
}

export function createScene(container) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 20000);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.localClippingEnabled = true;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.setAttribute('aria-label', '上滤盒三维模型，可拖动旋转');
  renderer.domElement.setAttribute('role', 'img');
  container.appendChild(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.enablePan = true;
  controls.maxPolarAngle = Math.PI * 0.62; controls.minDistance = 300; controls.maxDistance = 4000;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-300, 700, 900); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.5); fill.position.set(700, 200, -500); scene.add(fill);

  // overlays: labels and dimension strings
  const dimLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  dimLayer.setAttribute('class', 'dimlayer'); dimLayer.setAttribute('aria-hidden', 'true');
  const labelLayer = document.createElement('div'); labelLayer.className = 'labels'; labelLayer.setAttribute('aria-hidden', 'true');
  container.appendChild(dimLayer); container.appendChild(labelLayer);

  const S = { D: null, color: 'clear', xray: false, tank: true, labels: false, dims: true, flow: false, skimmer: true, explode: 0, open: [0, 0, 0], clip: 1, view: 'iso' };
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e6);
  const mats = {};
  let meshes = [], tankGroup = null, plumbing = null, skimmer = null, drops = null, labels = [], running = false, raf = 0, last = 0;
  let camAnim = null;

  function makeMaterials() {
    const ink = cssColor('--color-ink'), dark = cssColor('--color-paper-3');
    const style = S.xray || S.color === 'clear' ? 'clear' : S.color;
    const face = style === 'clear' ? { c: ink, o: 0.16 } : style === 'black' ? { c: dark, o: 0.97 } : { c: ink, o: 0.93 };
    if (style === 'clear' && S.xray) face.o = 0.1;
    Object.values(mats).forEach((m) => m.dispose());
    mats.face = new THREE.MeshPhysicalMaterial({ color: face.c, transparent: true, opacity: face.o, roughness: 0.22, metalness: 0, side: THREE.FrontSide, clippingPlanes: [plane], depthWrite: false });
    mats.edge = new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: style === 'white' ? 0.7 : 0.95, clippingPlanes: [plane] });
    // perforated parts: hundreds of holes would read as white noise at full strength
    mats.edgeSoft = new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: style === 'clear' ? 0.3 : 0.6, clippingPlanes: [plane] });
    mats.faceSoft = new THREE.MeshPhysicalMaterial({ color: face.c, transparent: true, opacity: style === 'clear' ? 0.09 : face.o, roughness: 0.22, metalness: 0, side: THREE.FrontSide, clippingPlanes: [plane], depthWrite: false });
    mats.tank = new THREE.MeshBasicMaterial({ color: ink, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false });
    mats.tankEdge = new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: 0.4 });
    mats.water = new THREE.MeshBasicMaterial({ color: ink, transparent: true, opacity: 0.07, depthWrite: false });
    mats.pipe = new THREE.MeshStandardMaterial({ color: ink, transparent: true, opacity: 0.5, roughness: 0.4, metalness: 0, clippingPlanes: [plane], depthWrite: false });
    mats.pipeEdge = new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: 0.9, clippingPlanes: [plane] });
    mats.drop = new THREE.MeshBasicMaterial({ color: ink, transparent: true, opacity: 0.95 });
    S.bg = cssColor('--color-paper');
  }

  function build() {
    meshes.forEach((m) => { scene.remove(m.mesh); m.mesh.geometry.dispose(); m.mesh.children[0].geometry.dispose(); });
    meshes = [];
    if (tankGroup) { scene.remove(tankGroup); tankGroup = null; }
    if (plumbing) { scene.remove(plumbing); plumbing = null; }
    if (drops) { scene.remove(drops); drops = null; }
    const D = S.D; if (!D) return;
    const d = D.dims;

    D.parts.forEach((q) => {
      const perforated = q.holes.length > 40;
      const geo = new THREE.ExtrudeGeometry(shapeOf(q), { depth: q.th, bevelEnabled: false, curveSegments: perforated ? 8 : 6 });
      const f = q.fr;
      geo.applyMatrix4(new THREE.Matrix4().makeBasis(V(f.U), V(f.V), V(f.N)).setPosition(V(f.origin)));
      // centre each part on its own origin so transparent parts sort by real depth
      geo.computeBoundingBox();
      const c = new THREE.Vector3(); geo.boundingBox.getCenter(c);
      geo.translate(-c.x, -c.y, -c.z);
      const mesh = new THREE.Mesh(geo, mats.face);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), perforated ? mats.edgeSoft : mats.edge);
      mesh.add(edge);
      mesh.userData.part = q;
      mesh.userData.perforated = perforated;
      mesh.position.copy(c);
      scene.add(mesh);
      meshes.push({ mesh, edge, q, c });
    });

    // the tank, for context: glass panels, water, and the pump feeding the riser
    tankGroup = new THREE.Group();
    const T = D.p, tg = new THREE.BoxGeometry(T.tankL - 6, T.tankH, T.tankD - 6);
    const glass = new THREE.Mesh(tg, mats.tank); glass.position.set(T.tankL / 2, -T.tankH / 2, T.tankD / 2);
    const te = new THREE.LineSegments(new THREE.EdgesGeometry(tg), mats.tankEdge); glass.add(te);
    const wg = new THREE.BoxGeometry(T.tankL - 14, T.tankWater, T.tankD - 14);
    const water = new THREE.Mesh(wg, mats.water); water.position.set(T.tankL / 2, -T.tankH + T.tankWater / 2 + 6, T.tankD / 2);
    const we = new THREE.LineSegments(new THREE.EdgesGeometry(wg), mats.tankEdge.clone()); we.material.opacity = 0.22; water.add(we);
    tankGroup.add(glass, water);
    scene.add(tankGroup);

    // plumbing: risers with elbows, rain bars with their holes and end caps, the down pipe with its
    // bottom run and nozzle, the pump with its outlet manifold, and the surface skimmer branch
    plumbing = new THREE.Group();
    const od = d.pipeOd, r = od / 2, rb = d.rb, dn = d.down;
    const cyl = (len, rad) => new THREE.CylinderGeometry(rad, rad, len, 24, 1, false);
    const add = (geo, x, y, z, rx = 0, ry = 0, rz = 0, mat = mats.pipe) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), mats.pipeEdge)); plumbing.add(m); return m;
    };
    // pump, the single riser up into the chamber (or, with one bar, its elbow), the bars, their holes, the caps
    const pumpTop = -T.tankH + 70, manY = pumpTop;
    const holeGeo = new THREE.CylinderGeometry(1.7, 1.7, 3, 10);
    add(new THREE.BoxGeometry(110, 64, 64), d.riser.x + 20, pumpTop - 32, d.riser.z);
    const riserTop = d.chamber ? d.chamber.y0 : d.bar.y - d.rb;
    add(cyl(riserTop - manY, r), d.riser.x, (riserTop + manY) / 2, d.riser.z);
    d.bar.zs.forEach((z) => {
      if (!d.chamber) {
        const elbow = new THREE.Mesh(new THREE.TorusGeometry(rb, r, 12, 20, Math.PI / 2), mats.pipe);
        elbow.position.set(d.riser.x + rb, d.bar.y - rb, d.riser.z); elbow.rotation.z = Math.PI / 2;
        elbow.add(new THREE.LineSegments(new THREE.EdgesGeometry(elbow.geometry, 20), mats.pipeEdge)); plumbing.add(elbow);
      }
      add(cyl(d.bar.x1 - d.bar.x0, r), (d.bar.x0 + d.bar.x1) / 2, d.bar.y, z, 0, 0, Math.PI / 2);
      d.rain.xs.forEach((x) => {
        const m = new THREE.Mesh(holeGeo, mats.edge2 || (mats.edge2 = new THREE.MeshBasicMaterial({ color: S.bg })));
        m.position.set(x, d.bar.y - r + 1, z); plumbing.add(m);
      });
      add(cyl(8, r + 1.5), d.bar.x1 - 4, d.bar.y, z, 0, 0, Math.PI / 2);
    });
    // down pipe: through the floor, down to near the tank bottom, elbow, run toward the pump, nozzle
    add(cyl(2 - (dn.yRun + rb), dn.od / 2), dn.x, (2 + dn.yRun + rb) / 2, dn.z);
    const low = new THREE.Mesh(new THREE.TorusGeometry(rb, dn.od / 2, 12, 20, Math.PI / 2), mats.pipe);
    low.position.set(dn.x - rb, dn.yRun + rb, dn.z); low.rotation.z = -Math.PI / 2;
    low.add(new THREE.LineSegments(new THREE.EdgesGeometry(low.geometry, 20), mats.pipeEdge)); plumbing.add(low);
    add(cyl(dn.run, dn.od / 2), dn.x - rb - dn.run / 2, dn.yRun, dn.z, 0, 0, Math.PI / 2);
    add(cyl(12, dn.nozzleId / 2 + 1.5), dn.x - rb - dn.run - 6, dn.yRun, dn.z, 0, 0, Math.PI / 2);
    // surface skimmer branch on the pump intake: tee, valve and strainer on the bottom intake,
    // telescopic pipe up to the water line, float head
    skimmer = new THREE.Group();
    const sx = d.riser.x + 20, sy = pumpTop - 32, sz = d.outlet.z + 96, surf = -(T.tankH - T.tankWater), skr = 8;
    const addS = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = add(geo, x, y, z, rx, ry, rz); plumbing.remove(m); skimmer.add(m); return m; };
    addS(cyl(64, skr), sx, sy, d.outlet.z + 32 + 32, Math.PI / 2);
    addS(new THREE.SphereGeometry(skr, 14, 10), sx, sy, sz);
    addS(cyl(surf + 6 - sy, skr), sx, (surf + 6 + sy) / 2, sz);
    addS(cyl(14, 34), sx, surf + 4, sz);
    addS(cyl(56, skr), sx + 28 + skr, sy, sz, 0, 0, Math.PI / 2);
    addS(new THREE.BoxGeometry(22, 22, 26), sx + 44, sy, sz);
    addS(new THREE.SphereGeometry(16, 14, 10), sx + 56 + skr * 2 + 14, sy, sz);
    plumbing.add(skimmer);

    // droplets for the flow demo
    const N = 110, dg = new THREE.SphereGeometry(2.6, 8, 6);
    drops = new THREE.InstancedMesh(dg, mats.drop, N);
    drops.userData.list = Array.from({ length: N }, (_, i) => newDrop(i / N, true));
    drops.visible = false;
    scene.add(drops);

    // labels, one per part id
    labelLayer.innerHTML = '';
    labels = [];
    const seen = new Set();
    D.parts.forEach((q) => {
      if (seen.has(q.id) || q.tiny) return; seen.add(q.id);
      const el = document.createElement('span'); el.className = 'lbl'; el.textContent = q.id;
      labelLayer.appendChild(el);
      labels.push({ el, q });
    });
    setView(S.view, true);
  }

  // One droplet's journey: pump, riser, chamber, a rain bar, a hole, three drawers, along the floor
  // under the bottom drawer, through the drain notch of the right divider, down the pipe, out of the nozzle.
  function newDrop(seed, anywhere) {
    const d = S.D.dims, T = S.D.p, dn = d.down;
    const bi = Math.floor(seed * d.nBars) % d.nBars, bz = d.bar.zs[bi];
    const xi = Math.floor(seed * 97 * d.rain.xs.length) % d.rain.xs.length, xh = d.rain.xs[xi];
    const yF = d.t + 2, yR = d.t + d.legH / 2, pumpTop = -T.tankH + 70;
    const segs = [
      { a: [d.riser.x, pumpTop, d.riser.z], b: [d.riser.x, d.bar.y, d.riser.z], v: 150 },
      { a: [d.riser.x, d.bar.y, d.riser.z], b: [d.riser.x, d.bar.y, bz], v: 90 },
      { a: [d.riser.x, d.bar.y, bz], b: [xh, d.bar.y, bz], v: 150 },
      { a: [xh, d.bar.y - d.pipeOd / 2, bz], b: [xh, yF, bz], v: 55 },
      { a: [xh, yR, bz], b: [dn.x, yR, d.outlet.z], v: 110 },
      { a: [dn.x, d.t, d.outlet.z], b: [dn.x, dn.yRun, d.outlet.z], v: 130 },
      { a: [dn.x - d.rb, dn.yRun, d.outlet.z], b: [dn.x - d.rb - dn.run - 40, dn.yRun, d.outlet.z], v: 90 }
    ];
    let total = 0; segs.forEach((s) => { s.len = Math.hypot(...s.a.map((v, i) => v - s.b[i])); s.t0 = total; total += s.len / s.v; });
    return { segs, total, t: anywhere ? Math.random() * total : 0 };
  }

  const tmpM = new THREE.Matrix4();
  function updateDrops(dt) {
    if (!drops || !S.flow) return;
    const list = drops.userData.list;
    list.forEach((dr, i) => {
      dr.t += dt; if (dr.t > dr.total) { drops.userData.list[i] = dr = newDrop(Math.random(), false); }
      const s = dr.segs.find((g) => dr.t >= g.t0 && dr.t < g.t0 + g.len / g.v) || dr.segs[dr.segs.length - 1];
      const k = Math.min(1, (dr.t - s.t0) / (s.len / s.v));
      tmpM.makeTranslation(s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k, s.a[2] + (s.b[2] - s.a[2]) * k);
      drops.setMatrixAt(i, tmpM);
    });
    drops.instanceMatrix.needsUpdate = true;
  }

  const project = (p, w, h) => { const v = new THREE.Vector3(p[0], p[1], p[2]).project(camera); return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h, v.z]; };

  // Dimension strings on the real edges of the box, following the camera.
  function drawDims(w, h) {
    const D = S.D;
    if (!D) return;
    const d = D.dims;
    const ok = S.dims && S.explode < 0.02;
    dimLayer.setAttribute('viewBox', `0 0 ${w} ${h}`);
    if (!ok) { if (dimLayer.childElementCount) dimLayer.innerHTML = ''; return; }
    const L = d.L, W = d.W, H = d.H;
    const c = project([L / 2, H / 2, W / 2], w, h);
    const edges = [
      { a: [0, 0, W], b: [L, 0, W], text: `${L} mm` },
      { a: [0, 0, W], b: [0, H, W], text: `${H} mm` },
      { a: [0, 0, 0], b: [0, 0, W], text: `${W} mm` }
    ];
    const q1 = (n) => Math.round(n * 2) / 2;
    let out = '';
    edges.forEach((e) => {
      const a = project(e.a, w, h), b = project(e.b, w, h);
      if (a[2] > 1 || b[2] > 1) return;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      if (len < 60) return; // seen edge on, the string has nothing to measure
      // outward: away from the box centre
      let nx = -dy / len, ny = dx / len;
      if ((mx - c[0]) * nx + (my - c[1]) * ny < 0) { nx = -nx; ny = -ny; }
      const o = w < 520 ? 30 : 70, ax = a[0] + nx * o, ay = a[1] + ny * o, bx = b[0] + nx * o, by = b[1] + ny * o;
      const tick = (x, y) => `<line x1="${x - 5}" y1="${y + 5}" x2="${x + 5}" y2="${y - 5}"/>`;
      out += `<g class="dimstring"><line x1="${q1(a[0] + nx * 6)}" y1="${q1(a[1] + ny * 6)}" x2="${q1(ax + nx * 3)}" y2="${q1(ay + ny * 3)}"/><line x1="${q1(b[0] + nx * 6)}" y1="${q1(b[1] + ny * 6)}" x2="${q1(bx + nx * 3)}" y2="${q1(by + ny * 3)}"/><line x1="${q1(ax)}" y1="${q1(ay)}" x2="${q1(bx)}" y2="${q1(by)}"/>${tick(q1(ax), q1(ay))}${tick(q1(bx), q1(by))}<text x="${q1((ax + bx) / 2 + nx * 10)}" y="${q1((ay + by) / 2 + ny * 10 + 4)}">${e.text}</text></g>`;
    });
    const next = `<g class="dimstrings">${out}</g>`;
    if (dimLayer.dataset.sig !== next) { dimLayer.innerHTML = next; dimLayer.dataset.sig = next; }
  }

  function placeLabels(w, h) {
    const on = S.labels;
    labels.forEach((l) => {
      if (!on) { l.el.style.display = 'none'; return; }
      const m = meshes.find((x) => x.q === l.q);
      if (!m) return;
      if (!m.mesh.geometry.boundingBox) m.mesh.geometry.computeBoundingBox();
      const bb = m.mesh.geometry.boundingBox, p = m.mesh.position;
      const s = project([p.x, bb.max.y + p.y, p.z], w, h);
      const vis = s[2] < 1 && s[0] > 0 && s[0] < w && s[1] > 0 && s[1] < h;
      l.el.style.display = vis ? '' : 'none';
      l.el.style.transform = `translate(${Math.round(s[0])}px, ${Math.round(s[1])}px)`;
    });
  }

  function applyState() {
    const D = S.D; if (!D) return;
    meshes.forEach(({ mesh, q, c }) => {
      const e = explodeOffset(q, S.explode);
      const dz = q.group === 'tray' ? (S.open[q.layer] || 0) * (D.dims.Dd - 30) : 0;
      mesh.position.set(c.x + e[0], c.y + e[1], c.z + e[2] + dz);
    });
    if (tankGroup) tankGroup.visible = S.tank;
    if (plumbing) plumbing.position.set(0, S.explode * 110, 0);
    if (skimmer) skimmer.visible = S.skimmer;
    plane.constant = S.clip >= 0.999 ? 1e6 : S.clip * D.dims.W;
    const flowOn = S.flow && S.explode < 0.02 && S.open.every((o) => o < 0.05);
    if (drops) drops.visible = flowOn;
  }

  const VIEWS = {
    iso: (d) => [[d.L / 2 - 400, d.H / 2 + 300, d.W / 2 + 760], [d.L / 2, d.H / 2 - 40, d.W / 2]],
    front: (d) => [[d.L / 2, d.H / 2 - 40, d.W / 2 + 900], [d.L / 2, d.H / 2 - 40, d.W / 2]],
    side: (d) => [[d.L / 2 + 820, d.H / 2 - 40, d.W / 2], [d.L / 2, d.H / 2 - 40, d.W / 2]],
    top: (d) => [[d.L / 2, 980, d.W / 2 + 1], [d.L / 2, 0, d.W / 2]],
    // the whole tank: down pipe, nozzle and skimmer branch in place
    tank: (d) => { const T = S.D.p, ty = (d.H - T.tankH) / 2 - 30; return [[d.L / 2 - 500, ty + 310, d.W / 2 + 1440], [d.L / 2, ty + 20, d.W / 2 - 60]]; }
  };
  function setView(name, instant) {
    S.view = name;
    const d = S.D.dims, [pos, tgt] = (VIEWS[name] || VIEWS.iso)(d);
    // a narrow window sees less sideways: step back so the whole box stays in frame
    const aspect = container.clientWidth / Math.max(1, container.clientHeight), back = aspect < 1.3 ? 1.3 / aspect : 1;
    const to = { p: V(tgt).add(V(pos).sub(V(tgt)).multiplyScalar(back)), t: V(tgt) };
    if (instant || reduced()) { camera.position.copy(to.p); controls.target.copy(to.t); camAnim = null; controls.update(); render(0); return; }
    camAnim = { from: { p: camera.position.clone(), t: controls.target.clone() }, to, k: 0 };
    requestRender();
  }

  function render(dt) {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    if (container.dataset.w !== `${w}x${h}`) {
      container.dataset.w = `${w}x${h}`;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    if (camAnim) {
      camAnim.k = Math.min(1, camAnim.k + dt / 0.55);
      const e = 1 - Math.pow(1 - camAnim.k, 3);
      camera.position.lerpVectors(camAnim.from.p, camAnim.to.p, e);
      controls.target.lerpVectors(camAnim.from.t, camAnim.to.t, e);
      if (camAnim.k >= 1) camAnim = null;
    }
    controls.update();
    renderer.render(scene, camera);
    drawDims(w, h); placeLabels(w, h);
  }

  // Renders on demand: one frame per change, and a continuous run only while something moves
  // (a damped orbit, a view change, the flow demo). Nothing animates off the model tab.
  let pending = false;
  function loop(ts) {
    pending = false;
    if (!running) return;
    const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
    const animating = S.flow && !reduced();
    if (animating) updateDrops(dt);
    render(dt);
    if (camAnim || animating) requestRender();
  }
  function requestRender() { if (!pending && running) { pending = true; last = performance.now(); raf = requestAnimationFrame(loop); } }
  function start() { if (running) return; running = true; requestRender(); }
  function stop() { running = false; cancelAnimationFrame(raf); pending = false; }
  controls.addEventListener('change', requestRender);
  window.addEventListener('resize', requestRender);

  makeMaterials();
  return {
    setDesign(D) { S.D = D; build(); applyState(); },
    set(k, v) {
      if ((k === 'explode' || k === 'open') && S.D) {
        // the camera steps back as the drawers come out or the assembly spreads
        const spread = (e, o) => 0.8 * e + 0.45 * Math.max(...o);
        const f = (1 + spread(k === 'explode' ? v : S.explode, k === 'open' ? v : S.open)) / (1 + spread(S.explode, S.open));
        const dir = camera.position.clone().sub(controls.target).multiplyScalar(f);
        camera.position.copy(controls.target).add(dir);
      }
      S[k] = v;
      if (k === 'open') S.open = v.slice();
      if (k === 'color' || k === 'xray') { makeMaterials(); meshes.forEach(({ mesh, edge }) => { mesh.material = mesh.userData.perforated ? mats.faceSoft : mats.face; edge.material = mesh.userData.perforated ? mats.edgeSoft : mats.edge; }); }
      applyState();
      requestRender();
    },
    get(k) { return S[k]; },
    setView,
    size() { return [renderer.domElement.width, renderer.domElement.height]; },
    snapshot() {
      render(0);
      const c = document.createElement('canvas'); c.width = renderer.domElement.width; c.height = renderer.domElement.height;
      const x = c.getContext('2d'); x.fillStyle = S.bg.getStyle(THREE.SRGBColorSpace); x.fillRect(0, 0, c.width, c.height);
      x.drawImage(renderer.domElement, 0, 0); return c.toDataURL('image/png');
    },
    start, stop,
    resize() { container.dataset.w = ''; requestRender(); }
  };
}
