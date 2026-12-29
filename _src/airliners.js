// The other aircraft: Boeing 747-400, Airbus A380, Concorde and SR-71, modelled in code from published dimensions.
// Every shape is written in metres: x runs from the nose to the tail, y is up from the middle of the fuselage.
// They share the main jet's paint detail, get their own soft shadows, and leave lit vapour behind them.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const U = 1 / 1.9; // metres to scene units
const TILE = 15; // metres covered by one copy of the shared panel detail
const rad = (d) => (d * Math.PI) / 180, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- curves ----------
// Smooth curve through [x, a, b, ...] rows that never overshoots. It works on sqrt(x), which gives noses a round tip.
function curve(rows) {
  const q = rows.map((r) => Math.sqrt(r[0])), n = rows.length, cols = rows[0].length - 1, M = [];
  for (let c = 1; c <= cols; c++) {
    const d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((rows[i + 1][c] - rows[i][c]) / (q[i + 1] - q[i]));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
    M.push(m);
  }
  return (x) => {
    const s = Math.sqrt(clamp(x, rows[0][0], rows[n - 1][0])); let i = 0; while (i < n - 2 && s > q[i + 1]) i++;
    const h = q[i + 1] - q[i], t = (s - q[i]) / h, t2 = t * t, t3 = t2 * t;
    return M.map((m, c) => (2 * t3 - 3 * t2 + 1) * rows[i][c + 1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * rows[i + 1][c + 1] + (t3 - t2) * h * m[i + 1]);
  };
}
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };

// ---------- cross sections: angle -> [sideways, up] ----------
const oval = (rows) => { const f = curve(rows); return (x, th) => { const [w, top, bot, y] = f(x), s = Math.sin(th); return [w * Math.cos(th), y + (s > 0 ? top - y : y - bot) * s]; }; };
// the 747: a round main deck with a second, narrower circle resting on it for the upper deck
const doubleLobe = (rows) => {
  const f = curve(rows);
  return (x, th) => {
    const [w, top, bot, y, mid] = f(x), c = Math.cos(th), s = Math.sin(th);
    if (w < 0.02) return [0, y];
    const h = s > 0 ? Math.max(mid - y, 0.01) : y - bot; let r = 1 / Math.hypot(c / w, s / h);
    const r2 = Math.max(Math.min(2.35, w * 0.74), (top - y) * 0.505), d = top - r2 - y, disc = r2 * r2 - d * d * c * c;
    if (disc > 0) r = smax(r, Math.max(0, s * d + Math.sqrt(disc)), 0.1 * w);
    return [r * c, y + r * s];
  };
};
// the Blackbird: a slim round body melting into a flat blade on each side
const chined = (rows) => {
  const f = curve(rows);
  return (x, th) => {
    const [W, r, top, bot, y] = f(x), p = Math.abs(Math.cos(th)), s = p * W, H = Math.sin(th) >= 0 ? top - y : y - bot;
    const body = s < r ? H * Math.sqrt(1 - (s / r) ** 2) : 0, blade = Math.min(H, 0.34) * Math.pow(1 - p, 0.75);
    return [Math.cos(th) * W, y + Math.sign(Math.sin(th)) * (p > 0.999 ? 0 : Math.min(smax(body, blade, 0.14), H))];
  };
};

// angle on the right-hand side where the skin is at height y
function angleAt(sec, x, y) { let a = -Math.PI / 2, b = Math.PI / 2; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (sec(x, m)[1] < y) a = m; else b = m; } return (a + b) / 2; }

function geometry(pos, idx, uv, uv1, normal) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("uv1", new THREE.Float32BufferAttribute(uv1, 2));
  g.setIndex(idx); if (normal) g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3)); else g.computeVertexNormals();
  return g;
}
const grid = (rows, cols) => { const idx = []; for (let a = 0; a < rows; a++) for (let b = 0; b < cols; b++) { const i = a * (cols + 1) + b, j = i + cols + 1; idx.push(i, j, i + 1, i + 1, j, j + 1); } return idx; };

// Skin of a body. uv: along the length, and from belly (0) to spine (1) on both sides, for the painted livery.
function hull(len, sec, seg, ring) {
  const P = [], uv = [], uv1 = [], nor = [], at = [];
  for (let i = 0; i <= seg; i++) { const t = i / seg; at.push(len * (t < 0.3 ? Math.pow(t / 0.3, 2) * 0.17 : 0.17 + ((t - 0.3) / 0.7) * 0.83)); }
  for (const x of at) for (let j = 0; j <= ring; j++) {
    const th = -Math.PI / 2 + (j / ring) * Math.PI * 2, [a, b] = sec(x, th), v = j / ring;
    P.push(a, b, -x); uv.push(x / len, v < 0.5 ? v * 2 : 2 - v * 2); uv1.push(v * 1.5, x / TILE);
    const e = Math.min(0.05, len * 0.002), x0 = Math.max(x - e, 0.004), x1 = Math.min(x + e, len), A = sec(Math.max(x0, 0), th), B = sec(x1, th), C = sec(Math.max(x, 0.004), th - 0.02), D = sec(Math.max(x, 0.004), th + 0.02);
    const t1 = [B[0] - A[0], B[1] - A[1], x0 - x1], t2 = [D[0] - C[0], D[1] - C[1]];
    const n = [t2[1] * -t1[2], t1[2] * t2[0], t1[0] * t2[1] - t1[1] * t2[0]], l = Math.hypot(...n);
    if (l < 1e-9) nor.push(0, 0, x > 0.01 ? -1 : 1); else nor.push(n[0] / l, n[1] / l, n[2] / l);
  }
  return geometry(P, grid(seg, ring), uv, uv1, nor);
}

// A wing, tail or fin: airfoil sections [span, leading edge x, chord, height, thickness / chord], joined and capped.
const FOIL = 14;
function foil(stations, place, camber = 0.012, fine = 6) {
  const S = []; for (let i = 0; i < stations.length - 1; i++) for (let k = 0; k < fine; k++) S.push(stations[i].map((v, c) => lerp(v, stations[i + 1][c], k / fine)));
  const last = stations[stations.length - 1]; S.push(last);
  // round the tip off
  const [s, le, ch, up, tk] = last; for (const [ds, sc, th] of [[0.012, 0.97, 0.75], [0.02, 0.9, 0.4], [0.023, 0.8, 0.02]]) S.push([s + ds * ch * 1.6, le + ch * (1 - sc) * 0.75, ch * sc, up, tk * th]);
  const P = [], uv = [], uv1 = [], n = FOIL * 2, span = S[S.length - 1][0], first = S[0][0];
  for (const [s, le, ch, up, tk] of S) for (let j = 0; j <= n; j++) {
    const a = (j / n) * Math.PI * 2, c = (1 + Math.cos(a)) / 2, side = j <= FOIL ? 1 : -1;
    const t = 5 * tk * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
    P.push(...place(s, (side * t + camber * 4 * c * (1 - c)) * ch + up, le + c * ch));
    uv.push((s - first) / (span - first), c); uv1.push(s / TILE + side * 0.13, (le + c * ch) / TILE);
  }
  return geometry(P, grid(S.length - 1, n), uv, uv1);
}
const wingAt = (sx) => (s, n, x) => [sx * s, n, -x];
const finAt = (base, side = 0, lean = 0) => (s, n, x) => [side + n * Math.cos(lean) - Math.sin(lean) * s, base + s * Math.cos(lean) + n * Math.sin(lean), -x];

// Shapes turned on a lathe, axis along the aircraft. rows: [x, radius]
function turned(rows, cx, cy, seg = 40) {
  const P = [], uv = [], uv1 = [], x0 = rows[0][0], L = Math.abs(rows[rows.length - 1][0] - x0) || 1;
  for (const [x, r] of rows) for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2; P.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r, -x); uv.push(j / seg, Math.abs(x - x0) / L); uv1.push((j / seg) * 0.6, x / TILE); }
  return geometry(P, grid(rows.length - 1, seg), uv, uv1);
}
function disc(x, cx, cy, r, seg = 40) { const g = new THREE.CircleGeometry(r, seg); g.translate(cx, cy, -x); g.setAttribute("uv1", g.attributes.uv.clone()); return g; }

// Cockpit glass that follows the skin: each pane is a span of angles around the nose and a band of heights.
function pane(sec, len, x0, a0, a1, y0, y1, slant = 0) {
  const inside = (x, y, z) => { if (x <= 0.02) return false; if (y >= sec(x, Math.PI / 2)[1] || y <= sec(x, -Math.PI / 2)[1]) return false; return Math.abs(z) < sec(x, angleAt(sec, x, y))[0]; };
  const P = [], uv = [], N = 8, K = 4;
  for (let i = 0; i <= N; i++) for (let k = 0; k <= K; k++) {
    const y = lerp(y0, y1 - slant * (i / N), k / K), a = rad(lerp(a0, a1, i / N)); let lo = 0, hi = 12;
    for (let q = 0; q < 24; q++) { const m = (lo + hi) / 2; if (inside(x0 - Math.cos(a) * m, y, Math.sin(a) * m)) lo = m; else hi = m; }
    const r = lo + 0.03; P.push(Math.sin(a) * r, y + 0.012, -(x0 - Math.cos(a) * r)); uv.push(i / N, k / K);
  }
  return geometry(P, grid(N, K), uv, uv);
}

// ---------- pictures ----------
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; };
const picture = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const ORANGE = "#e8501a";

function livery(len, sec, o, small) {
  const W = small ? 2048 : 4096, H = small ? 256 : 512, [c, g] = canvas(W, H), X = (x) => (x / len) * W, V = (x, y) => H - ((angleAt(sec, x, y) + Math.PI / 2) / Math.PI) * H;
  g.fillStyle = "#f0f1f3"; g.fillRect(0, 0, W, H);
  const follow = (y, from, to, draw) => { g.beginPath(); for (let i = 0; i <= 160; i++) { const x = lerp(from, to, i / 160); g[i ? "lineTo" : "moveTo"](X(x), V(x, typeof y === "function" ? y(x) : y)); } draw(); };
  // grey belly with a thin orange line above it
  follow(o.belly, 0.05, len, () => { g.lineTo(W, H); g.lineTo(0, H); g.fillStyle = "#a9aeb6"; g.fill(); });
  follow(o.belly, 0.05, len, () => { g.strokeStyle = ORANGE; g.lineWidth = o.line * (H / 512); g.stroke(); });
  // the colour of the tail runs down onto the body
  if (o.tail) { g.fillStyle = ORANGE; g.beginPath(); g.moveTo(X(o.tail), 0); g.quadraticCurveTo(X(o.tail + 4), H * 0.45, X(len - 1), H * 0.62); g.lineTo(W, H * 0.62); g.lineTo(W, 0); g.fill(); }
  // age: soft stains and streaks pulled back by the wind
  for (let i = 0; i < 260; i++) { const x = Math.random() * W, y = Math.random() * H, l = 60 + Math.random() * 380, d = Math.random() < 0.6 ? "40,36,34" : "255,255,255", gr = g.createLinearGradient(x, 0, x + l, 0); gr.addColorStop(0, `rgba(${d},${0.03 + Math.random() * 0.05})`); gr.addColorStop(1, `rgba(${d},0)`); g.fillStyle = gr; g.fillRect(x, y, l, 1 + Math.random() * 8); }
  // rings where the body sections are joined, and the edge of the radome
  g.fillStyle = "rgba(50,54,60,0.28)"; for (let x = 4; x < len - 3; x += 5.6) g.fillRect(X(x), 0, 1.5, H); g.fillStyle = "rgba(40,44,50,0.5)"; g.fillRect(X(o.radome), 0, 2, H);
  const box = (x, y, w, h) => { const a = V(x, y + h / 2), b = V(x, y - h / 2); return [X(x - w / 2), a, (w / len) * W, b - a]; };
  for (const [x, y, w, h] of o.doors) { g.strokeStyle = "rgba(45,48,54,0.75)"; g.lineWidth = 2; g.strokeRect(...box(x, y, w, h)); }
  for (const [y, from, to, w, h, step] of o.windows) for (let x = from; x < to; x += step) {
    if (o.doors.some(([dx, dy, dw]) => Math.abs(dx - x) < dw / 2 + w * 0.6 && Math.abs(dy - y) < 1.4)) continue;
    const [a, b, e, f] = box(x, y, w, h); g.fillStyle = "rgba(150,155,163,0.9)"; g.beginPath(); g.roundRect(a - 2, b - 2, e + 4, f + 4, 6); g.fill(); g.fillStyle = "#12161d"; g.beginPath(); g.roundRect(a, b, e, f, 5); g.fill();
  }
  return picture(c);
}
// wing seen from root (left) to tip (right), front edge at the bottom of the picture (v = 0)
function wingPicture(small, dark) {
  const W = small ? 512 : 1024, H = W / 2, [c, g] = canvas(W, H), y = (v) => H - v * H;
  g.fillStyle = dark ? "#8d9097" : "#b7bcc3"; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},${Math.random() * 0.05})`; g.fillRect(Math.random() * W, Math.random() * H, 30 + Math.random() * 120, 20 + Math.random() * 90); }
  if (!dark) {
    g.fillStyle = "#e3e6ea"; g.fillRect(0, y(0.075), W, H); // bare metal front edge
    g.strokeStyle = "rgba(35,38,44,0.6)"; g.lineWidth = W / 700;
    const line = (a, b, d, e) => { g.beginPath(); g.moveTo(a * W, y(b)); g.lineTo(d * W, y(e)); g.stroke(); };
    line(0, 0.15, 1, 0.15); for (let i = 1; i < 14; i++) line(i / 14, 0, i / 14, 0.15); // slats
    line(0, 0.7, 0.34, 0.7); line(0.42, 0.7, 0.72, 0.7); line(0.74, 0.76, 0.97, 0.76); for (const s of [0.34, 0.42, 0.72, 0.74, 0.97]) line(s, 0.7, s, 1); // flaps, ailerons
    for (let i = 0; i < 9; i++) g.strokeRect((0.06 + i * 0.072) * W, y(0.69), 0.066 * W, 0.12 * H); // spoilers
  }
  for (let i = 0; i < 90; i++) { const x = Math.random() * W, l = 20 + Math.random() * H * 0.6, b = H * Math.random(), gr = g.createLinearGradient(0, b, 0, b - l); gr.addColorStop(0, "rgba(30,28,28,0.16)"); gr.addColorStop(1, "rgba(30,28,28,0)"); g.fillStyle = gr; g.fillRect(x, b - l, 1 + Math.random() * 4, l); }
  return picture(c);
}
function finPicture() { // orange, with two lighter sweeps
  const [c, g] = canvas(512, 512); g.fillStyle = ORANGE; g.fillRect(0, 0, 512, 512);
  for (const [a, w, col] of [[330, 70, "#f0f1f3"], [430, 26, "#ffb27d"]]) { g.fillStyle = col; g.beginPath(); g.moveTo(0, a); g.quadraticCurveTo(300, a - 40, 512, a - 260); g.lineTo(512, a - 260 + w * 0.5); g.quadraticCurveTo(300, a - 40 + w, 0, a + w); g.fill(); }
  g.strokeStyle = "rgba(60,20,8,0.55)"; g.lineWidth = 2; g.strokeRect(20, -10, 470, 160); g.beginPath(); g.moveTo(240, 0); g.lineTo(240, 150); g.stroke(); // rudder
  return picture(c);
}
function fanPicture() {
  const [c, g] = canvas(256, 256); g.translate(128, 128); g.fillStyle = "#08090b"; g.beginPath(); g.arc(0, 0, 128, 0, 7); g.fill();
  for (let i = 0; i < 24; i++) { g.rotate((Math.PI * 2) / 24); const gr = g.createLinearGradient(0, -14, 0, 14); gr.addColorStop(0, "#7c828b"); gr.addColorStop(1, "#15171b"); g.fillStyle = gr; g.beginPath(); g.moveTo(30, -4); g.quadraticCurveTo(80, -18, 122, -8); g.lineTo(122, 8); g.quadraticCurveTo(80, 0, 30, 6); g.fill(); }
  g.fillStyle = "#3b3f46"; g.beginPath(); g.arc(0, 0, 38, 0, 7); g.fill(); g.strokeStyle = "#e9ebee"; g.lineWidth = 5; g.beginPath(); for (let i = 0; i < 50; i++) { const a = i * 0.13, r = 4 + i * 0.6; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke();
  return picture(c);
}

// ---------- materials, one set per aircraft so each can hold its own shadow picture ----------
function kit(paint, small) {
  const uniforms = { bakeMap: { value: null }, bakeAt: { value: new THREE.Matrix4() }, bakeOn: { value: 0 } };
  const detail = (t) => { if (!t) return null; const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.channel = 1; c.needsUpdate = true; return c; };
  const rough = detail(paint?.rough), normal = detail(paint?.normal);
  // the sun's light is multiplied by a soft shadow, read from a picture of this aircraft taken from the sun
  const shadowed = (m) => {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform mat4 bakeAt; varying vec3 vBake;").replace("#include <project_vertex>", "#include <project_vertex>\nvBake = (bakeAt * modelMatrix * vec4(transformed + objectNormal * 0.09, 1.0)).xyz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
        uniform sampler2D bakeMap; uniform float bakeOn; varying vec3 vBake;
        float bakedSun(){ if (bakeOn < 0.5) return 1.0; float s = 0.0, turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
          for (int i = 0; i < 12; i++) { float a = float(i) * 2.399963 + turn, r = sqrt((float(i) + 0.5) / 12.0) * 0.0032; s += step(vBake.z - 0.0016, texture2D(bakeMap, vBake.xy + vec2(cos(a), sin(a)) * r).r); } return s / 12.0; }`)
        .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight );\n#if UNROLLED_LOOP_INDEX == 0\ndirectLight.color *= bakedSun();\n#endif"));
    };
    m.customProgramCacheKey = () => "baked"; return m;
  };
  const base = { roughnessMap: rough, normalMap: normal, side: THREE.DoubleSide }, V = (n) => new THREE.Vector2(n, n);
  const P = (o) => shadowed(new THREE.MeshPhysicalMaterial({ ...base, ...o })), S = (o) => shadowed(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o }));
  return {
    uniforms,
    skin: (map) => P({ color: 0xffffff, map, roughness: 0.55, metalness: 0.08, normalScale: V(0.4), clearcoat: 0.55, clearcoatRoughness: 0.18, envMapIntensity: 0.9 }),
    wing: P({ map: wingPicture(small), roughness: 0.7, metalness: 0.35, normalScale: V(0.45), clearcoat: 0.15, clearcoatRoughness: 0.4, envMapIntensity: 0.9 }),
    white: P({ color: 0xe9ebee, roughness: 0.6, metalness: 0.1, normalScale: V(0.35), clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.9 }),
    fin: P({ map: finPicture(), roughness: 0.55, metalness: 0.05, normalScale: V(0.35), clearcoat: 0.6, clearcoatRoughness: 0.18, envMapIntensity: 0.9 }),
    black: P({ color: 0x2b2d33, map: wingPicture(small, true), roughness: 0.85, metalness: 0.45, normalScale: V(0.7), clearcoat: 0.18, clearcoatRoughness: 0.45, envMapIntensity: 1 }),
    lip: S({ color: 0xc9ccd0, metalness: 1, roughness: 0.16 }),
    metal: S({ color: 0x8d8478, metalness: 1, roughness: 0.34, roughnessMap: rough }),
    dark: S({ color: 0x08090b, metalness: 0.4, roughness: 0.6 }),
    fan: S({ color: 0xffffff, map: fanPicture(), metalness: 0.6, roughness: 0.4 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1016, metalness: 0.7, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.7, side: THREE.DoubleSide }),
  };
}

// collects parts, then joins everything that shares a material into one mesh
function assemble(len, name, K) {
  const parts = new Map(), g = new THREE.Group(), inner = new THREE.Group(); inner.scale.setScalar(U); inner.position.z = (len / 2) * U; g.add(inner);
  const at = (x, y, z) => new THREE.Vector3(z * U, y * U, (len / 2 - x) * U);
  g.userData = { name, exhausts: [], strobes: [], uniforms: K.uniforms, len };
  return {
    g, at,
    add(mat, ...geos) { if (!parts.has(mat)) parts.set(mat, []); parts.get(mat).push(...geos); },
    both(fn) { fn(1); fn(-1); },
    light(color, x, y, z, blink) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color })); m.material.color.multiplyScalar(2.5); m.position.set(z, y, -x); inner.add(m); if (blink) g.userData.strobes.push(m); },
    done() { for (const [mat, list] of parts) { const m = new THREE.Mesh(mergeGeometries(list.map((q) => { const e = q.index ? q : q.toNonIndexed(); return e; })), mat); inner.add(m); } return g; },
  };
}

// A big turbofan: polished lip, deep intake with a fan, cowling, hot core and cone. (x, y, z) is the middle of the intake.
function turbofan(B, K, x, y, z, r, len) {
  const L = len, R = r;
  B.add(K.white, turned([[0.09, 1.0], [0.22, 1.055], [0.4, 1.07], [0.55, 1.05], [0.68, 0.97], [0.74, 0.92]].map(([a, b]) => [x + a * L, b * R]), z, y));
  B.add(K.lip, turned([[0.1, 0.86], [0.04, 0.85], [0.012, 0.88], [0, 0.92], [0.015, 0.965], [0.045, 0.985], [0.09, 1.0]].map(([a, b]) => [x + a * L, b * R]), z, y));
  B.add(K.dark, turned([[0.1, 0.86], [0.2, 0.89]].map(([a, b]) => [x + a * L, b * R]), z, y), turned([[0.74, 0.91], [0.6, 0.86], [0.6, 0.6]].map(([a, b]) => [x + a * L, b * R]), z, y));
  B.add(K.fan, disc(x + 0.2 * L, z, y, R * 0.89));
  B.add(K.metal, turned([[0.6, 0.64], [0.74, 0.6], [0.88, 0.5], [0.95, 0.44]].map(([a, b]) => [x + a * L, b * R]), z, y), turned([[0.8, 0.34], [0.95, 0.28], [1.12, 0.03]].map(([a, b]) => [x + a * L, b * R]), z, y, 24));
  B.g.userData.exhausts.push(B.at(x + L, y, z));
}

function pylon(B, K, z, yLow, yHigh, xLow, cLow, xHigh, cHigh) { B.add(K.white, foil([[0, xLow, cLow, 0, 0.07], [yHigh - yLow, xHigh, cHigh, 0, 0.07]], finAt(yLow, z), 0, 2)); }
// long pods under the wing that hide the flap tracks
function canoe(B, K, x, y, z, len, r) { B.add(K.wing, turned([0, 0.06, 0.2, 0.42, 0.65, 0.85, 1].map((t) => [x + t * len, r * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.75) + 0.002]), z, y, 14)); }
const wingLookup = (st) => (s) => { let i = 0; while (i < st.length - 2 && s > st[i + 1][0]) i++; const t = (s - st[i][0]) / (st[i + 1][0] - st[i][0]); return st[i].map((v, c) => lerp(v, st[i + 1][c], t)); };

// ---------- Boeing 747-400 ----------
// 70.66 m long, 64.4 m span, 19.4 m tall. Body 6.5 m wide, 7.85 m deep at the upper deck. Wing swept 37.5 degrees.
function b747(o = {}) {
  const K = kit(o.paint, o.small), len = 68.63, B = assemble(len, "747", K), q = o.small ? 0.6 : 1;
  const sec = doubleLobe([
    // x, half width, top, bottom, middle, top of the main deck
    [0, 0.0, -0.95, -0.95, -0.95, -0.95], [0.25, 0.8, -0.16, -1.62, -0.9, -0.2], [0.8, 1.36, 0.5, -2.08, -0.81, 0.36], [1.6, 1.84, 1.2, -2.44, -0.69, 0.9], [2.6, 2.23, 1.95, -2.72, -0.53, 1.42], [3.6, 2.5, 2.64, -2.91, -0.39, 1.86],
    [4.6, 2.67, 3.28, -3.04, -0.27, 2.22], [5.6, 2.86, 3.83, -3.15, -0.17, 2.57], [7.2, 3.07, 4.28, -3.26, -0.07, 2.95], [9.2, 3.21, 4.48, -3.33, 0, 3.18], [12, 3.25, 4.52, -3.35, 0, 3.25],
    [21.5, 3.25, 4.5, -3.35, 0, 3.25], [24.5, 3.25, 4.28, -3.35, 0, 3.25], [27.5, 3.25, 3.75, -3.35, 0, 3.25], [30, 3.25, 3.38, -3.35, 0, 3.25], [33, 3.25, 3.26, -3.35, 0, 3.25],
    [46, 3.25, 3.25, -3.33, 0, 3.24], [51, 3.12, 3.23, -2.85, 0.12, 3.22], [56, 2.72, 3.14, -1.8, 0.55, 3.13], [61, 2.02, 2.95, -0.5, 1.15, 2.94], [65.5, 1.15, 2.62, 0.72, 1.65, 2.61], [68, 0.55, 2.3, 1.42, 1.86, 2.29], [68.63, 0.2, 2.08, 1.7, 1.89, 2.07],
  ]);
  B.add(K.skin(livery(len, sec, { belly: (x) => -1.25 + clamp((x - 50) / 16, 0, 1) * 2.1, line: 5, tail: 50, radome: 1.7, doors: [[8.4, 0.35, 1.1, 2], [18.6, 0.35, 1.1, 2], [30, 0.35, 1.1, 2], [43.2, 0.35, 1.1, 2], [55, 0.75, 1.1, 1.9], [17.6, 3.0, 1, 1.5]], windows: [[0.55, 5.6, 57, 0.27, 0.38, 0.53], [3.05, 8.6, 24.4, 0.27, 0.36, 0.53]] }, o.small)), hull(len, sec, Math.round(150 * q), Math.round(64 * q)));
  // six cockpit panes wrapped around the front of the upper deck
  B.both((s) => { for (const [a, b] of [[1.5, 27], [29, 50], [52, 68]]) B.add(K.glass, pane(sec, len, 8, s * a, s * b, 2.86, 3.5, b > 60 ? 0.12 : 0)); });
  const W = [[0, 18.6, 18.6, -2.35, 0.13], [3.1, 21, 16.4, -2.1, 0.13], [12.2, 29, 9.9, -0.95, 0.105], [21.5, 37.2, 6.9, 0.3, 0.09], [32, 46.5, 4, 1.85, 0.08]], w = wingLookup(W);
  B.add(K.white, hull(24, oval([[0, 0, -2.6, -2.6, -2.6], [2, 1.9, -1.7, -3.45, -2.6], [6, 3.3, -1.2, -3.85, -2.6], [16, 3.45, -1.2, -3.85, -2.6], [21, 2.2, -1.9, -3.45, -2.6], [24, 0, -2.6, -2.6, -2.6]]), 30, 28).translate(0, 0, -17.5)); // fairing where wing meets body
  B.both((s) => {
    B.add(K.wing, foil(W, wingAt(s)), foil([[1, 57.2, 10.2, 1.25, 0.1], [11.08, 65.3, 2.9, 2.35, 0.09]], wingAt(s), 0));
    B.add(K.white, foil([[0, 46.9, 3.4, 0, 0.07], [1.9, 49.3, 1.1, 0, 0.06]], (a, n, x) => [s * (32.05 + a * 0.52 - n), 1.9 + a * 0.9 + n * 0.4, -x], 0, 3)); // winglet
    for (const e of [11.7, 20.8]) { const [, le, ch, up] = w(e), x = le - 4.4, y = up - 2.15; turbofan(B, K, x, y, s * e, 1.36, 5.6); pylon(B, K, s * e, y + 1.1, up - 0.02, x + 1.2, 5.6, le - 0.5, ch * 0.7); }
    for (const e of [6.2, 9.4, 15, 18.4]) { const [, le, ch, up] = w(e); canoe(B, K, le + ch * 0.55, up - 0.42, s * e, ch * 0.62 + 0.9, 0.3); }
    B.light(s > 0 ? 0xff2a2a : 0x2aff6a, 48.6, 1.9, s * 32.1);
  });
  B.add(K.fin, foil([[0, 50.4, 17, 0, 0.05], [1.3, 54.2, 13, 0, 0.09], [10.6, 65.1, 5, 0, 0.085]], finAt(2.75), 0));
  B.light(0xffffff, 68.6, 1.9, 0, true); B.light(0xff3a2a, 24, 4.6, 0, true);
  return B.done();
}

// ---------- Airbus A380 ----------
// 72.72 m long, 79.75 m span, 24.1 m tall. Body 7.14 m wide, 8.41 m deep, two full decks, flat forehead over a low cockpit.
function a380(o = {}) {
  const K = kit(o.paint, o.small), len = 70.4, B = assemble(len, "A380", K), q = o.small ? 0.6 : 1;
  const sec = oval([
    [0, 0, -1.35, -1.35, -1.35], [0.25, 0.85, -0.6, -2.0, -1.3], [0.8, 1.45, 0.08, -2.5, -1.2], [1.6, 1.98, 0.8, -2.92, -1.05], [2.6, 2.44, 1.55, -3.26, -0.85], [3.8, 2.82, 2.35, -3.54, -0.6], [5.5, 3.18, 3.2, -3.78, -0.35], [8, 3.45, 3.95, -3.95, -0.1], [11.5, 3.57, 4.38, -4.02, 0],
    [15, 3.57, 4.41, -4.02, 0], [46, 3.57, 4.41, -4.0, 0], [51, 3.42, 4.38, -3.45, 0.2], [57, 2.85, 4.18, -2.0, 0.95], [62.5, 2.0, 3.75, -0.3, 1.75], [67, 1.1, 3.15, 1.05, 2.1], [69.8, 0.45, 2.6, 1.8, 2.2], [70.4, 0.18, 2.35, 2.05, 2.2],
  ]);
  B.add(K.skin(livery(len, sec, { belly: (x) => -1.95 + clamp((x - 50) / 16, 0, 1) * 3, line: 5, tail: 51, radome: 1.5, doors: [[8, -0.35, 1.1, 2.1], [18.5, -0.35, 1.1, 2.1], [40.5, -0.35, 1.1, 2.1], [55, 0.1, 1.1, 2], [12.5, 2.15, 1.05, 1.9], [30, 2.15, 1.05, 1.9], [50, 2.15, 1.05, 1.9]], windows: [[-0.1, 6.4, 58, 0.28, 0.4, 0.54], [2.4, 9, 56, 0.28, 0.38, 0.54]] }, o.small)), hull(len, sec, Math.round(140 * q), Math.round(60 * q)));
  B.both((s) => { for (const [a, b] of [[1.5, 27], [29, 50], [52, 68]]) B.add(K.glass, pane(sec, len, 6.4, s * a, s * b, 0.92, 1.6, b > 60 ? 0.12 : 0)); });
  const W = [[0, 19.5, 21.6, -2.9, 0.14], [3.4, 22.2, 18.6, -2.75, 0.14], [14.6, 31, 11.4, -0.9, 0.11], [27, 39.4, 7.6, 0.9, 0.09], [39.6, 48, 3.9, 2.9, 0.08]], w = wingLookup(W);
  B.add(K.white, hull(27, oval([[0, 0, -3.2, -3.2, -3.2], [2.5, 2.4, -2, -4.1, -3.2], [7, 3.9, -1.4, -4.6, -3.2], [18, 4, -1.4, -4.6, -3.2], [24, 2.5, -2.3, -4.1, -3.2], [27, 0, -3.2, -3.2, -3.2]]), 30, 28).translate(0, 0, -18));
  B.both((s) => {
    B.add(K.wing, foil(W, wingAt(s)), foil([[1.2, 57, 11.8, 1.9, 0.1], [15.2, 66.9, 3.4, 3.35, 0.09]], wingAt(s), 0));
    B.add(K.white, foil([[0, 48.6, 3, 0, 0.06], [1.25, 50.4, 0.9, 0, 0.05]], finAt(2.95, s * 39.75), 0, 2), foil([[0, 48.6, 3, 0, 0.06], [1.25, 50.4, 0.9, 0, 0.05]], (a, n, x) => [s * 39.75 + n, 2.95 - a, -x], 0, 2)); // wingtip fences
    for (const e of [14.9, 25.7]) { const [, le, ch, up] = w(e), x = le - 4.9, y = up - 2.5; turbofan(B, K, x, y, s * e, 1.62, 6.4); pylon(B, K, s * e, y + 1.3, up, x + 1.4, 6.2, le - 0.5, ch * 0.7); }
    for (const e of [7.5, 11.5, 18.5, 22]) { const [, le, ch, up] = w(e); canoe(B, K, le + ch * 0.55, up - 0.5, s * e, ch * 0.62 + 1, 0.36); }
    B.light(s > 0 ? 0xff2a2a : 0x2aff6a, 50, 2.95, s * 39.8);
  });
  B.add(K.fin, foil([[0, 50.5, 18.4, 0, 0.05], [1.4, 53.4, 15, 0, 0.09], [14.1, 66.6, 5.7, 0, 0.085]], finAt(3.85), 0));
  B.light(0xffffff, 70.4, 2.2, 0, true); B.light(0xff3a2a, 30, 4.5, 0, true);
  return B.done();
}

// ---------- Concorde ----------
// 61.66 m long, 25.6 m span, 12.2 m tall. Body 2.88 m wide and 3.32 m deep, curved (ogival) delta, visor up.
function concorde(o = {}) {
  const K = kit(o.paint, o.small), len = 61.66, B = assemble(len, "Concorde", K), q = o.small ? 0.6 : 1;
  const sec = oval([
    [0, 0, -0.62, -0.62, -0.62], [0.3, 0.09, -0.52, -0.72, -0.62], [1.5, 0.28, -0.27, -0.86, -0.57], [3.5, 0.54, 0.08, -1.05, -0.48], [5.5, 0.78, 0.42, -1.22, -0.38], [7, 0.94, 0.72, -1.33, -0.3], [8.2, 1.06, 1.08, -1.41, -0.23], [9.4, 1.17, 1.36, -1.48, -0.16], [11.5, 1.31, 1.56, -1.58, -0.07], [15, 1.44, 1.66, -1.66, 0],
    [42, 1.44, 1.66, -1.66, 0], [46, 1.38, 1.65, -1.45, 0.08], [51, 1.08, 1.5, -0.72, 0.36], [56, 0.66, 1.22, 0.06, 0.63], [60, 0.27, 0.98, 0.52, 0.75], [61.66, 0.03, 0.8, 0.74, 0.77],
  ]);
  B.add(K.skin(livery(len, sec, { belly: (x) => -0.75 + clamp((x - 46) / 12, 0, 1) * 1.2, line: 3.5, radome: 6.2, doors: [[11.6, 0.15, 0.75, 1.6], [24.6, 0.15, 0.75, 1.6], [40, 0.15, 0.7, 1.4]], windows: [[0.42, 10.6, 44, 0.17, 0.25, 0.52]] }, o.small)), hull(len, sec, Math.round(130 * q), Math.round(48 * q)));
  B.both((s) => { for (const [a, b] of [[2, 26], [29, 50], [53, 70]]) B.add(K.glass, pane(sec, len, 10.6, s * a, s * b, 0.68, 1.05, b > 60 ? 0.1 : 0)); });
  // front edge of the wing: hugs the body, sweeps out, then curves back into the tip
  const LE = curve([[0.6, 13.8], [1.4, 16.8], [2, 21.6], [2.9, 26.8], [4.2, 31.3], [6, 35.2], [8.4, 39], [10.8, 42.3], [12.1, 44.8], [12.65, 46.4], [12.8, 47.5]]);
  const W = []; for (let i = 0; i <= 26; i++) { const s = lerp(0.6, 12.8, 1 - Math.pow(1 - i / 26, 1.35)), le = LE(s)[0], te = 49.3 - (s / 12.8) * 0.5, t = s / 12.8; W.push([s, le, te - le, -0.98 - t * t * 0.75, lerp(0.026, 0.032, t) * (1 + 0.6 * t)]); }
  B.both((s) => {
    B.add(K.white, foil(W, wingAt(s), 0.006, 1));
    // engine pair: a shared box under the wing, wedge intakes, round nozzles behind
    const z = s * 5.35, P = [[36.6, 1.0], [38.5, 1.08], [44, 1.1], [48, 1.06], [50.2, 0.94]], ring = [], uv = [], n = 24;
    for (const [x, h] of P) for (let j = 0; j <= n; j++) { const a = (j / n) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), k = 0.3; ring.push(z + Math.sign(c) * Math.pow(Math.abs(c), k) * 1.92, -2.05 + Math.sign(d) * Math.pow(Math.abs(d), k) * h, -(x + (x < 37 ? (d < 0 ? 1.1 : 0) : 0))); uv.push(x / TILE, j / n); }
    B.add(K.white, geometry(ring, grid(P.length - 1, n), uv, uv));
    for (const e of [-0.92, 0.92]) {
      const m = new THREE.PlaneGeometry(1.6, 1.7); m.translate(z + e, -2.05, -37.75); m.setAttribute("uv1", m.attributes.uv.clone()); B.add(K.dark, m);
      B.add(K.metal, turned([[49.8, 0.86], [51, 0.82], [52.1, 0.7]], z + e, -2.0, 28)); B.add(K.dark, turned([[52.1, 0.68], [51, 0.62], [50.6, 0.05]], z + e, -2.0, 28));
      B.g.userData.exhausts.push(B.at(52.2, -2, z + e));
    }
    B.light(s > 0 ? 0xff2a2a : 0x2aff6a, 48.3, -1.7, s * 12.8);
  });
  B.add(K.fin, foil([[0, 41.6, 13.4, 0, 0.022], [1.9, 46.2, 8.9, 0, 0.034], [6, 52, 4, 0, 0.034]], finAt(1.35), 0));
  B.light(0xffffff, 61.6, 0.8, 0, true);
  return B.done();
}

// ---------- Lockheed SR-71 ----------
// 32.74 m long, 16.94 m span, 5.64 m tall. Knife-edged body, engines in the middle of each wing, inward-leaning fins.
function sr71(o = {}) {
  const K = kit(o.paint, o.small), len = 32.2, B = assemble(len, "SR-71", K), q = o.small ? 0.6 : 1;
  const sec = chined([
    // x, half width with the blades, half width of the round body, top, bottom, height of the blades
    [0, 0.01, 0.01, 0.01, -0.01, 0], [0.6, 0.17, 0.12, 0.12, -0.1, 0], [2, 0.5, 0.36, 0.36, -0.28, 0], [3.6, 0.82, 0.58, 0.6, -0.44, 0], [4.6, 1.0, 0.68, 0.76, -0.52, 0], [5.5, 1.13, 0.74, 1.02, -0.57, 0], [6.6, 1.27, 0.78, 1.12, -0.62, 0], [8.5, 1.45, 0.81, 1.04, -0.66, 0], [11, 1.62, 0.82, 0.95, -0.7, 0],
    [15, 1.75, 0.82, 0.88, -0.72, 0], [18, 1.85, 0.82, 0.85, -0.72, 0], [24, 1.7, 0.78, 0.8, -0.66, 0], [28, 1.25, 0.66, 0.66, -0.48, 0.02], [30.5, 0.62, 0.42, 0.42, -0.24, 0.05], [32.2, 0.04, 0.03, 0.12, 0.05, 0.08],
  ]);
  B.add(K.black, hull(len, sec, Math.round(120 * q), Math.round(72 * q)));
  B.both((s) => {
    for (const [a, b, d] of [[3, 34, 0], [40, 78, 0.1]]) B.add(K.glass, pane(sec, len, 6.5, s * a, s * b, 0.72, 0.97, d));
    B.add(K.black, foil([[0.4, 14.6, 15.6, 0, 0.028], [1.8, 17, 13, 0, 0.032], [4.6, 21.8, 8.2, 0, 0.035], [7.6, 26.9, 3, 0, 0.04], [8.35, 28.5, 1.25, 0, 0.05]], wingAt(s), 0));
    const z = s * 4.35;
    B.add(K.black, turned([[17.9, 0.8], [18.1, 0.85], [19.2, 0.94], [21.5, 1.0], [26, 1.0], [28.6, 0.94], [29.6, 0.86]], z, 0, 44));
    B.add(K.dark, turned([[17.9, 0.8], [18.2, 0.77], [20.4, 0.72]], z, 0), disc(20.3, z, 0, 0.74));
    B.add(K.black, turned([[15.5, 0.012], [16.5, 0.2], [18, 0.5], [19, 0.6], [20.4, 0.5]], z, 0, 32)); // inlet spike
    B.add(K.metal, turned([[29.5, 0.87], [30.4, 0.8], [30.9, 0.72]], z, 0, 36)); B.add(K.dark, turned([[30.9, 0.7], [30, 0.62], [29.6, 0.02]], z, 0, 36));
    B.add(K.black, foil([[0, 24.9, 5.3, 0, 0.045], [0.5, 25.2, 5, 0, 0.045], [2.95, 27.5, 2.3, 0, 0.045]], finAt(0.85, z, s * rad(15)), 0));
    B.g.userData.exhausts.push(B.at(30.9, 0, z)); B.light(s > 0 ? 0xff2a2a : 0x2aff6a, 29, 0, s * 8.42);
  });
  B.g.userData.burn = 0.7 * U;
  B.light(0xffffff, 32, 0.1, 0, true);
  return B.done();
}

// ---------- soft shadows: each aircraft is photographed once from the direction of the sun ----------
function bake(g, renderer, sun, size) {
  const R = (g.userData.len * U) * 0.68, cam = new THREE.OrthographicCamera(-R, R, R, -R, 0, R * 4), own = new THREE.Scene(), old = g.parent, was = g.position.clone();
  g.position.set(0, 0, 0); own.add(g); own.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  cam.position.copy(sun).normalize().multiplyScalar(R * 2); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  const t = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType) });
  t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter;
  renderer.setRenderTarget(t); renderer.clear(); renderer.render(own, cam); renderer.setRenderTarget(null);
  g.userData.toSun = new THREE.Matrix4().makeTranslation(0.5, 0.5, 0.5).scale(new THREE.Vector3(0.5, 0.5, 0.5)).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  const u = g.userData.uniforms; u.bakeMap.value = t.depthTexture; u.bakeOn.value = 1; u.bakeAt.value.copy(g.userData.toSun);
  own.remove(g); g.position.copy(was); if (old) old.add(g);
}
const back = new THREE.Matrix4();
const aim = (g) => { if (g.userData.toSun) { g.updateMatrixWorld(); g.userData.uniforms.bakeAt.value.multiplyMatrices(g.userData.toSun, back.copy(g.matrixWorld).invert()); } };

// ---------- vapour trails: a ribbon that always faces the camera, eaten away by noise and lit by the sun ----------
const trailMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: { value: 0 }, haze: { value: new THREE.Color(0xa06a55) } },
  vertexShader: `attribute float seed; varying vec2 vP; varying float vSeed, vFar; void main(){ vP = vec2(position.x, position.y); vSeed = seed;
    float len = 120.0, w = 0.28 + 2.1 * sqrt(position.y); vec4 p = modelViewMatrix * vec4(0.0, 0.0, -position.y * len, 1.0);
    vec3 along = normalize((modelViewMatrix * vec4(0.0, 0.0, -1.0, 0.0)).xyz), side = normalize(cross(along, p.xyz)); p.xyz += side * position.x * w; vFar = -p.z; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform float time; uniform vec3 haze; varying vec2 vP; varying float vSeed, vFar;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    void main(){ vec2 q = vec2(vP.x * 1.7 + vSeed, vP.y * 46.0 - time * 3.0); float f = n(q) * 0.55 + n(q * 2.3) * 0.3 + n(q * 5.1) * 0.15;
      float body = exp(-vP.x * vP.x * 5.0) - smoothstep(0.25, 1.0, abs(vP.x)) * 0.2; float d = clamp(body - (f * 0.75 - 0.1) * smoothstep(0.0, 0.25, vP.y), 0.0, 1.0);
      d *= smoothstep(0.008, 0.045, vP.y) * pow(1.0 - vP.y, 1.3);
      vec3 c = mix(vec3(0.42,0.36,0.46), vec3(1.25,0.86,0.66), clamp(body * 0.7 + f * 0.5, 0.0, 1.0)); c = mix(c, haze, smoothstep(90.0, 420.0, vFar) * 0.8);
      gl_FragColor = vec4(c, d * 0.62); }`,
});
const ribbon = (() => { let g; return () => { if (g) return g; g = new THREE.PlaneGeometry(2, 1, 6, 48); g.translate(0, 0.5, 0); return g; }; })();
function contrail() { const g = ribbon().clone(); g.setAttribute("seed", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(Math.random() * 40), 1)); const m = new THREE.Mesh(g, trailMat); m.frustumCulled = false; m.renderOrder = 4; return m; }

// afterburner with its bright shock rings, same recipe as the main jet
function burner(r, flame) {
  const g = new THREE.Group(), m = flame.clone(); m.uniforms.power.value = 1.1; m.uniforms.time = flame.uniforms.time;
  const f = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.3, r, r * 11, 28, 12, true), m); f.rotation.x = -Math.PI / 2; f.position.z = -r * 5.5; g.add(f);
  for (let i = 0; i < 5; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd9b0, transparent: true, opacity: 0.6 - i * 0.1, blending: THREE.AdditiveBlending, depthWrite: false })); d.scale.z = 1.8; d.position.z = -r * (1.6 + i * 1.9); g.add(d); }
  return g;
}

// ---------- traffic ----------
export function createTraffic(scene, opts = {}) {
  const fleet = [
    { make: concorde, x: -85, y: 10, z: 140, rel: 0.12, trail: 1 },
    { make: b747, x: 105, y: -6, z: -60, rel: 0.32, trail: 1 },
    { make: a380, x: -125, y: 24, z: 40, rel: 0.25, trail: 1 },
    { make: sr71, x: 32, y: 9, z: -120, rel: -0.75, trail: 1 },
  ];
  const planes = fleet.map((f) => {
    const g = f.make(opts);
    if (opts.renderer && opts.sun) bake(g, opts.renderer, opts.sun, opts.small ? 768 : 1536);
    for (const e of g.userData.exhausts) {
      if (f.trail) { const c = contrail(); c.position.copy(e); g.add(c); }
      if (g.userData.burn && opts.flame) { const b = burner(g.userData.burn * 0.95, opts.flame); b.position.copy(e); g.add(b); }
    }
    g.position.set(f.x, f.y, f.z); g.userData.f = f; scene.add(g);
    return g;
  });
  return {
    planes,
    update(dt, speed, t) {
      trailMat.uniforms.time.value = t;
      for (const p of planes) {
        const f = p.userData.f;
        p.position.z -= speed * f.rel * dt;
        if (p.position.z < -260) p.position.z += 520;
        if (p.position.z > 260) p.position.z -= 520; // faster-than-us traffic (the Blackbird) loops back behind
        p.position.y = f.y + Math.sin(t * 0.21 + f.x) * 0.4;
        p.rotation.z = Math.sin(t * 0.17 + f.x) * 0.02;
        aim(p);
        for (const s of p.userData.strobes) s.visible = (t % 1.2) < 0.06;
      }
    },
  };
}

export const MODELS = { concorde, b747, a380, sr71 };
export { bake, burner };
