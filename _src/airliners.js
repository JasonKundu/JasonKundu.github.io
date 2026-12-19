// Background airliners: Concorde, Boeing 747 and Airbus A380, modelled in code from published dimensions.
// Scale: 1 unit = 1.9 m (the VX-01 is about 10 units long). Nose points to +z, up is +y.
import * as THREE from "three";

const U = 1 / 1.9; // metres to scene units

// ---------- shared materials ----------
function liveryTexture() {
  // soft vertical gradient (white top, light grey belly) used through a lat UV
  const c = document.createElement("canvas"); c.width = 4; c.height = 256;
  const g = c.getContext("2d"); const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, "#f3f4f6"); grd.addColorStop(0.55, "#eceef1"); grd.addColorStop(0.62, "#c9ccd1"); grd.addColorStop(1, "#b9bcc2");
  g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const MAT = {
  skin: new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: liveryTexture(), roughness: 0.38, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.25, envMapIntensity: 0.8 }),
  wing: new THREE.MeshStandardMaterial({ color: 0xc4c8cd, roughness: 0.45, metalness: 0.25, envMapIntensity: 0.8, side: THREE.DoubleSide }),
  nacelle: new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.35, metalness: 0.15, envMapIntensity: 0.8 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x9a9690, roughness: 0.3, metalness: 1 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.4, metalness: 0.5 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x10141a, roughness: 0.05, metalness: 0.6, clearcoat: 1, envMapIntensity: 1.4 }),
  window: new THREE.MeshBasicMaterial({ color: 0x1a1d22 }),
  accent: new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.4, metalness: 0.1 }),
  red: new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
  green: new THREE.MeshBasicMaterial({ color: 0x2aff6a }),
  strobe: new THREE.MeshBasicMaterial({ color: 0xffffff }),
};

// ---------- builders ----------
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Fuselage from a profile function prof(u) -> { w, top, bot, y } where u runs 0 (nose) .. 1 (tail)
function fuselage(len, prof, seg = 120, rad = 48) {
  const pos = [], uv = [], idx = [];
  for (let s = 0; s <= seg; s++) {
    const u = s / seg, z = len / 2 - u * len, p = prof(u);
    for (let r = 0; r <= rad; r++) {
      const th = (r / rad) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
      const x = p.w * cs, y = p.y + (sn > 0 ? p.top : p.bot) * sn;
      pos.push(x, y, z); uv.push(0.5, 0.5 - sn * 0.5);
    }
  }
  for (let s = 0; s < seg; s++) for (let r = 0; r < rad; r++) {
    const a = s * (rad + 1) + r, b = a + 1, c = a + rad + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

// Lifting surface with an airfoil-ish thickness. pts: planform [[span, z], ...] (span >= 0), extruded then
// rounded; dihedral and placement applied by the caller.
function planform(pts, thick, mat) {
  const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const geo = new THREE.ExtrudeGeometry(sh, { depth: thick * 0.25, bevelEnabled: true, bevelThickness: thick * 0.38, bevelSize: thick * 0.55, bevelSegments: 3, curveSegments: 6 });
  geo.rotateX(Math.PI / 2); geo.translate(0, thick * 0.12, 0); geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

function mirrorPair(make) { const g = new THREE.Group(); for (const sx of [1, -1]) { const m = make(sx); g.add(m); } return g; }

// turbofan nacelle: lathe profile with a dark fan face and a metal exhaust cone
function turbofan(len, r) {
  const g = new THREE.Group();
  const prof = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16; // 0 front lip, 1 rear
    const rr = r * (0.92 + 0.1 * Math.sin(Math.min(1, u * 2.2) * Math.PI * 0.5) - 0.22 * smooth(0.55, 1, u));
    prof.push(new THREE.Vector2(rr, -u * len));
  }
  const lip = [new THREE.Vector2(r * 0.86, 0.02 * len), ...prof];
  const shell = new THREE.Mesh(new THREE.LatheGeometry(lip, 40), MAT.nacelle); shell.rotation.x = -Math.PI / 2; shell.rotation.x = Math.PI / 2;
  // lathe is around y; rotate so its axis is z (front at +z)
  shell.rotation.set(-Math.PI / 2, 0, 0);
  g.add(shell);
  const fan = new THREE.Mesh(new THREE.CircleGeometry(r * 0.84, 32), MAT.dark); fan.position.z = -0.06 * len; g.add(fan);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(r * 0.22, r * 0.45, 20), MAT.metal); spinner.rotation.x = Math.PI / 2; spinner.position.z = -0.04 * len; g.add(spinner);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.36, len * 0.28, 24, 1, true), MAT.metal); core.rotation.x = Math.PI / 2; core.position.z = -len * 1.1; g.add(core);
  const plug = new THREE.Mesh(new THREE.ConeGeometry(r * 0.3, len * 0.25, 20), MAT.metal); plug.rotation.x = -Math.PI / 2; plug.position.z = -len * 1.35; g.add(plug);
  g.userData.exhaust = new THREE.Vector3(0, 0, -len * 1.3);
  return g;
}

function cockpitWindows(group, z, y, w, h, spread) {
  // a dark wrap-around cockpit band built from a thin partial cylinder
  const geo = new THREE.CylinderGeometry(w, w, h, 24, 1, true, -spread / 2, spread);
  const m = new THREE.Mesh(geo, MAT.glass); m.position.set(0, y, z); m.rotation.y = 0; group.add(m); return m;
}

// cabin window rows: instanced small dark rectangles that follow the fuselage side
function windowRow(group, prof, len, from, to, step, yRel, size) {
  const n = Math.floor((to - from) / step);
  const geo = new THREE.PlaneGeometry(size * 0.75, size);
  const inst = new THREE.InstancedMesh(geo, MAT.window, n * 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  let k = 0;
  for (let i = 0; i < n; i++) {
    const u = from + i * step, z = len / 2 - u * len, pr = prof(u);
    const sn = (yRel - pr.y) / pr.top; const cs = Math.sqrt(Math.max(0, 1 - sn * sn));
    for (const sx of [1, -1]) {
      p.set(sx * (pr.w * cs + 0.01), yRel, z); e.set(0, sx * Math.PI / 2, 0); q.setFromEuler(e);
      m4.compose(p, q, sc); inst.setMatrixAt(k++, m4);
    }
  }
  inst.count = k; group.add(inst); return inst;
}

function navLights(group, tipL, tipR, tail) {
  const s = new THREE.SphereGeometry(0.12, 8, 8);
  const r = new THREE.Mesh(s, MAT.red); r.position.copy(tipL); group.add(r);
  const gr = new THREE.Mesh(s, MAT.green); gr.position.copy(tipR); group.add(gr);
  const w = new THREE.Mesh(s, MAT.strobe); w.position.copy(tail); group.add(w);
  group.userData.strobes = [w];
}

// ---------- Concorde ----------
// Length 61.66 m, span 25.6 m, height 12.2 m, fuselage width 2.88 m, ogival delta wing, droop nose.
function concorde() {
  const g = new THREE.Group();
  const L = 61.66 * U, R = 1.44 * U;
  const prof = (u) => {
    const nose = smooth(0, 0.2, u), tail = 1 - 0.75 * smooth(0.86, 1, u);
    const w = R * Math.pow(nose, 0.7) * tail + 0.01;
    return { w, top: w * 1.08, bot: w, y: -0.35 * (1 - smooth(0, 0.12, u)) * R }; // drooped needle nose
  };
  const fus = new THREE.Mesh(fuselage(L, prof), MAT.skin); g.add(fus);
  // ogival delta: leading edge curves from the forward root out to the tip
  const half = 12.8 * U;
  const le = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const x = 0.6 * U + (half - 0.6 * U) * Math.pow(t, 1.25);
    const z = (10 - 34 * Math.pow(t, 0.62)) * U; // root LE near mid-fuselage, sweeping back to the tip
    le.push([x, z]);
  }
  const tipZ = le[le.length - 1][1];
  const pts = [...le, [half, tipZ - 1.4 * U], [half * 0.55, -26.5 * U], [0.6 * U, -27.5 * U]];
  const wing = mirrorPair((sx) => { const m = planform(pts, 0.55 * U, MAT.wing); m.scale.x = sx; m.position.y = -0.55 * R; return m; });
  g.add(wing);
  // two engine boxes under the wing, each holding a pair of Olympus engines
  for (const sx of [1, -1]) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.6 * U, 1.7 * U, 13 * U, 1, 1, 1), MAT.nacelle);
    box.position.set(sx * 4.6 * U, -0.55 * R - 1.0 * U, -19 * U); g.add(box);
    const intake = new THREE.Mesh(new THREE.PlaneGeometry(3.2 * U, 1.3 * U), MAT.dark); intake.position.set(sx * 4.6 * U, -0.55 * R - 1.0 * U, -12.49 * U); g.add(intake);
    for (const o of [-0.85, 0.85]) {
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * U, 0.7 * U, 1.6 * U, 18, 1, true), MAT.metal);
      noz.rotation.x = Math.PI / 2; noz.position.set(sx * 4.6 * U + o * U, -0.55 * R - 1.0 * U, -26.2 * U); g.add(noz);
    }
  }
  // tall swept fin
  const fin = planform([[0, -14 * U], [7.6 * U, -25.5 * U], [7.6 * U, -27.5 * U], [0, -30 * U]], 0.4 * U, MAT.skin);
  fin.rotation.z = Math.PI / 2; fin.position.y = R * 0.6; g.add(fin);
  // cockpit visor
  const cp = cockpitWindows(g, 21.3 * U, 0.35 * R, R * 0.82, 0.55 * U, Math.PI * 0.9); cp.rotation.y = Math.PI;
  windowRow(g, prof, L, 0.2, 0.7, 0.0105, 0.25 * R, 0.32 * U);
  navLights(g, new THREE.Vector3(-half, -0.55 * R, tipZ - 0.7 * U), new THREE.Vector3(half, -0.55 * R, tipZ - 0.7 * U), new THREE.Vector3(0, R * 0.6 + 7.4 * U, -27.6 * U));
  g.userData.exhausts = [-1, 1].flatMap((sx) => [-0.85, 0.85].map((o) => new THREE.Vector3(sx * 4.6 * U + o * U, -0.55 * R - 1.0 * U, -27 * U)));
  g.userData.name = "Concorde";
  return g;
}

// ---------- Boeing 747-400 ----------
// Length 70.6 m, span 64.4 m, fuselage 6.5 m wide, upper-deck hump, 37.5 deg sweep, four CF6/PW4000 engines.
function b747() {
  const g = new THREE.Group();
  const L = 70.6 * U, R = 3.25 * U;
  const prof = (u) => {
    const nose = Math.sqrt(smooth(0, 0.11, u) * 0.9 + 0.1 * smooth(0, 0.05, u));
    const tail = 1 - 0.8 * smooth(0.74, 1, u);
    const w = R * nose * tail + 0.01;
    const hump = 1.3 * smooth(0.03, 0.13, u) * (1 - smooth(0.24, 0.42, u)); // upper deck tapering into the fuselage
    const tailUp = 0.5 * R * smooth(0.74, 1, u);
    return { w, top: w * 1.05 + hump * R * nose, bot: w * 1.02, y: tailUp };
  };
  g.add(new THREE.Mesh(fuselage(L, prof), MAT.skin));
  // wing: LE root at x = R, sweep 37.5 deg, yehudi kink on trailing edge
  const half = 32.2 * U, rootLE = 4 * U, sweep = Math.tan(37.5 * Math.PI / 180);
  const tipLE = rootLE - (half - R) * sweep;
  const pts = [[R * 0.9, rootLE], [half, tipLE], [half, tipLE - 4 * U], [11 * U, -10.5 * U], [R * 0.9, -11.5 * U]];
  const dih = 7 * Math.PI / 180;
  const wing = mirrorPair((sx) => { const m = planform(pts, 1.0 * U, MAT.wing); m.scale.x = sx; m.rotation.z = sx * dih; m.position.y = -0.55 * R; return m; });
  g.add(wing);
  const yAt = (x) => -0.55 * R + Math.tan(dih) * x;
  const zLE = (x) => rootLE - (x - R) * sweep;
  // engines on pylons
  const exh = [];
  for (const sx of [1, -1]) for (const ex of [11.9 * U, 21.0 * U]) {
    const e = turbofan(4.6 * U, 1.3 * U);
    const x = sx * ex, z = zLE(ex) + 3.6 * U, y = yAt(ex) - 1.7 * U;
    e.position.set(x, y, z); g.add(e);
    const py = new THREE.Mesh(new THREE.BoxGeometry(0.4 * U, 1.4 * U, 5 * U), MAT.nacelle); py.position.set(x, y + 1.1 * U, z - 2.6 * U); g.add(py);
    exh.push(new THREE.Vector3(x, y, z - 6.6 * U));
  }
  // tail
  const stab = mirrorPair((sx) => { const m = planform([[0.5 * U, -23 * U], [11 * U, -30.5 * U], [11 * U, -32.4 * U], [0.5 * U, -31.5 * U]], 0.5 * U, MAT.wing); m.scale.x = sx; m.rotation.z = sx * 0.12; m.position.y = 0.55 * R; return m; });
  g.add(stab);
  const fin = planform([[0, -21 * U], [10.5 * U, -30 * U], [10.5 * U, -33.6 * U], [0, -35 * U]], 0.6 * U, MAT.skin);
  fin.rotation.z = Math.PI / 2; fin.position.y = R * 1.2; g.add(fin);
  const stripe = planform([[2.2 * U, -23.2 * U], [7.6 * U, -27.8 * U], [7.6 * U, -29.6 * U], [2.2 * U, -26 * U]], 0.62 * U, MAT.accent);
  stripe.rotation.z = Math.PI / 2; stripe.position.y = R * 1.2; g.add(stripe);
  const cp = cockpitWindows(g, 30.3 * U, R * 1.85, R * 0.45, 0.7 * U, Math.PI * 0.75); cp.rotation.y = Math.PI;
  windowRow(g, prof, L, 0.13, 0.78, 0.0078, 0.32 * R, 0.4 * U);
  windowRow(g, prof, L, 0.09, 0.32, 0.0078, R * 1.55, 0.36 * U);
  navLights(g, new THREE.Vector3(-half, yAt(half), tipLE - 2 * U), new THREE.Vector3(half, yAt(half), tipLE - 2 * U), new THREE.Vector3(0, R * 1.2 + 10.4 * U, -33.8 * U));
  g.userData.exhausts = exh; g.userData.name = "747";
  return g;
}

// ---------- Airbus A380 ----------
// Length 72.7 m, span 79.8 m, fuselage 7.14 m wide x 8.4 m tall (full double deck), 33.5 deg sweep, wingtip fences.
function a380() {
  const g = new THREE.Group();
  const L = 72.7 * U, W = 3.57 * U, H = 4.2 * U;
  const prof = (u) => {
    const nose = Math.sqrt(smooth(0, 0.1, u));
    const tail = 1 - 0.8 * smooth(0.72, 1, u);
    const w = W * nose * tail + 0.01;
    return { w, top: (H * 1.12) * nose * tail + 0.01, bot: H * 0.88 * nose * tail + 0.01, y: 0.55 * H * smooth(0.72, 1, u) };
  };
  g.add(new THREE.Mesh(fuselage(L, prof), MAT.skin));
  const half = 39.9 * U, rootLE = 6 * U, sweep = Math.tan(33.5 * Math.PI / 180);
  const tipLE = rootLE - (half - W) * sweep;
  const pts = [[W * 0.9, rootLE], [half, tipLE], [half, tipLE - 4.2 * U], [14 * U, -13 * U], [W * 0.9, -15 * U]];
  const dih = 5.6 * Math.PI / 180;
  g.add(mirrorPair((sx) => { const m = planform(pts, 1.2 * U, MAT.wing); m.scale.x = sx; m.rotation.z = sx * dih; m.position.y = -0.7 * H; return m; }));
  const yAt = (x) => -0.7 * H + Math.tan(dih) * x;
  const zLE = (x) => rootLE - (x - W) * sweep;
  // wingtip fences
  for (const sx of [1, -1]) {
    const f = planform([[-1.2 * U, 0], [1.8 * U, -2 * U], [1.8 * U, -3.6 * U], [-1.2 * U, -4.2 * U]], 0.2 * U, MAT.wing);
    f.rotation.z = Math.PI / 2; f.position.set(sx * half, yAt(half), tipLE); g.add(f);
  }
  const exh = [];
  for (const sx of [1, -1]) for (const ex of [15.5 * U, 26.0 * U]) {
    const e = turbofan(5.2 * U, 1.5 * U);
    const x = sx * ex, z = zLE(ex) + 4 * U, y = yAt(ex) - 2 * U;
    e.position.set(x, y, z); g.add(e);
    const py = new THREE.Mesh(new THREE.BoxGeometry(0.45 * U, 1.6 * U, 5.5 * U), MAT.nacelle); py.position.set(x, y + 1.3 * U, z - 2.8 * U); g.add(py);
    exh.push(new THREE.Vector3(x, y, z - 7.4 * U));
  }
  g.add(mirrorPair((sx) => { const m = planform([[0.5 * U, -24 * U], [15 * U, -32 * U], [15 * U, -34.2 * U], [0.5 * U, -33.4 * U]], 0.6 * U, MAT.wing); m.scale.x = sx; m.rotation.z = sx * 0.1; m.position.y = 0.4 * H; return m; }));
  const fin = planform([[0, -22 * U], [12.5 * U, -31.5 * U], [12.5 * U, -35.2 * U], [0, -36.3 * U]], 0.7 * U, MAT.skin);
  fin.rotation.z = Math.PI / 2; fin.position.y = H * 1.45; g.add(fin);
  const stripe = planform([[0, -26.5 * U], [12.5 * U, -33 * U], [12.5 * U, -35.2 * U], [0, -36.3 * U]], 0.72 * U, MAT.accent);
  stripe.rotation.z = Math.PI / 2; stripe.position.y = H * 1.45; g.add(stripe);
  const cp = cockpitWindows(g, 33.3 * U, H * 0.12, W * 0.62, 0.7 * U, Math.PI * 0.7); cp.rotation.y = Math.PI;
  windowRow(g, prof, L, 0.11, 0.8, 0.0076, -0.15 * H, 0.42 * U);
  windowRow(g, prof, L, 0.12, 0.78, 0.0076, 0.55 * H, 0.42 * U);
  navLights(g, new THREE.Vector3(-half, yAt(half), tipLE - 2 * U), new THREE.Vector3(half, yAt(half), tipLE - 2 * U), new THREE.Vector3(0, H * 1.45 + 12.4 * U, -35.5 * U));
  g.userData.exhausts = exh; g.userData.name = "A380";
  return g;
}


// ---------- Lockheed SR-71 Blackbird ----------
// Length 32.74 m, span 16.94 m, height 5.64 m. Chined fuselage, mid-wing J58 nacelles with inlet spikes, inward-canted fins.
const BLACK = new THREE.MeshPhysicalMaterial({ color: 0x15161a, roughness: 0.55, metalness: 0.35, clearcoat: 0.3, clearcoatRoughness: 0.5, envMapIntensity: 0.7 });
function sr71() {
  const g = new THREE.Group();
  const L = 32.74 * U, R = 0.95 * U;
  const prof = (u) => { const n = smooth(0, 0.25, u), t = 1 - 0.6 * smooth(0.8, 1, u); const w = R * Math.pow(n, 0.6) * t + 0.01; return { w, top: w * 0.95, bot: w * 0.7, y: 0 }; };
  g.add(new THREE.Mesh(fuselage(L, prof), BLACK));
  // chine + wing planform as one thin blended surface
  const pts = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push([0.05 + 2.6 * U * Math.pow(t, 1.6), (16.2 - 15.2 * t) * U]); }
  pts.push([3.0 * U, -0.5 * U], [8.47 * U, -10.6 * U], [8.47 * U, -11.6 * U], [5.4 * U, -12.6 * U], [2.2 * U, -12.6 * U], [1.2 * U, -15.5 * U], [0.05, -15.5 * U]);
  g.add(mirrorPair((sx) => { const m = planform(pts, 0.32 * U, BLACK); m.scale.x = sx; m.position.y = -0.1 * R; return m; }));
  const exh = [];
  for (const sx of [1, -1]) {
    const x = sx * 4.1 * U;
    const nac = new THREE.Mesh(new THREE.CylinderGeometry(1.3 * U, 1.25 * U, 17 * U, 32), BLACK); nac.rotation.x = Math.PI / 2; nac.position.set(x, 0, -4.5 * U); g.add(nac);
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(1.3 * U, 0.95 * U, 2.2 * U, 32, 1, true), BLACK); lip.rotation.x = Math.PI / 2; lip.position.set(x, 0, 5.1 * U); g.add(lip);
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.0 * U, 32), MAT.dark); mouth.position.set(x, 0, 6.0 * U); g.add(mouth);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.85 * U, 4.2 * U, 32), BLACK); spike.rotation.x = Math.PI / 2; spike.position.set(x, 0, 7.6 * U); g.add(spike);
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(1.1 * U, 1.22 * U, 1.8 * U, 28, 1, true), MAT.metal); noz.rotation.x = Math.PI / 2; noz.position.set(x, 0, -13.9 * U); g.add(noz);
    const fin = planform([[0, -8.6 * U], [3.6 * U, -11.6 * U], [3.6 * U, -13.2 * U], [0, -14.0 * U]], 0.25 * U, BLACK);
    fin.rotation.z = Math.PI / 2 + sx * 0.26; fin.position.set(x, 1.1 * U, 0); g.add(fin);
    exh.push(new THREE.Vector3(x, 0, -14.8 * U));
  }
  const cp = new THREE.Mesh(new THREE.SphereGeometry(0.62 * U, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), MAT.glass); cp.scale.set(1, 0.7, 3.2); cp.position.set(0, R * 0.75, 9.4 * U); g.add(cp);
  navLights(g, new THREE.Vector3(-8.47 * U, 0, -11 * U), new THREE.Vector3(8.47 * U, 0, -11 * U), new THREE.Vector3(0, 0.9 * R, -15.4 * U));
  g.userData.exhausts = exh; g.userData.name = "SR-71";
  return g;
}

// ---------- contrails ----------
function contrailTex() {
  const c = document.createElement("canvas"); c.width = 32; c.height = 256;
  const g = c.getContext("2d");
  for (let y = 0; y < 256; y++) {
    const a = Math.pow(1 - y / 256, 1.4) * Math.min(1, y / 10) * 0.85;
    const grd = g.createLinearGradient(0, 0, 32, 0);
    grd.addColorStop(0, "rgba(255,255,255,0)"); grd.addColorStop(0.5, `rgba(255,250,245,${a})`); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, y, 32, 1);
  }
  return new THREE.CanvasTexture(c);
}
const CT = contrailTex();
function contrail(len, width) {
  const geo = new THREE.PlaneGeometry(width, len); geo.translate(0, -len / 2, 0);
  const mk = () => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: CT, transparent: true, depthWrite: false, opacity: 0.55, side: THREE.DoubleSide, fog: true }));
  const g = new THREE.Group(); const a = mk(), b = mk(); a.rotation.x = Math.PI / 2; b.rotation.set(Math.PI / 2, Math.PI / 2, 0); b.rotation.order = "YXZ";
  // two crossed planes so the trail reads from any angle
  a.rotation.set(-Math.PI / 2, 0, 0); b.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  g.add(a, b); return g;
}

// ---------- traffic ----------
export function createTraffic(scene, opts = {}) {
  const fleet = [
    { make: concorde, x: -85, y: 10, z: 140, rel: 0.12, bank: 0.0, trail: 0 },
    { make: b747, x: 105, y: -6, z: -60, rel: 0.32, bank: 0.0, trail: 1 },
    { make: a380, x: -125, y: 24, z: 40, rel: 0.25, bank: 0.0, trail: 1 },
    { make: sr71, x: 32, y: 9, z: -120, rel: -0.75, bank: 0.0, trail: 1 },
  ];
  const planes = fleet.map((f) => {
    const g = f.make();
    for (const e of g.userData.exhausts) {
      if (!f.trail) continue;
      const c = contrail(90, 0.9); c.position.copy(e); g.add(c);
    }
    g.position.set(f.x, f.y, f.z); g.userData.f = f; scene.add(g);
    return g;
  });
  if (opts.static) return { planes, update() {} };
  return {
    planes,
    update(dt, speed, t) {
      for (const p of planes) {
        const f = p.userData.f;
        p.position.z -= speed * f.rel * dt;
        if (p.position.z < -260) p.position.z += 520;
        if (p.position.z > 260) p.position.z -= 520; // faster-than-us traffic (the Blackbird) loops back behind
        p.position.y = f.y + Math.sin(t * 0.21 + f.x) * 0.4;
        p.rotation.z = Math.sin(t * 0.17 + f.x) * 0.02;
        const on = (t % 1.2) < 0.06;
        for (const s of p.userData.strobes || []) s.visible = on;
      }
    },
  };
}

export const MODELS = { concorde, b747, a380, sr71 };
