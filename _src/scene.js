// Scroll-driven flight scene: an original stealth fighter (VX-1) above a sunset cloud deck.
// Source file. Bundled into assets/js/scene.js with esbuild (see README).
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { createTraffic } from "./airliners.js";

const canvas = document.getElementById("scene");
const small = window.innerWidth < 760 || window.matchMedia("(pointer: coarse)").matches; // phones and tablets get a lighter scene
const ready = () => { window.ROBOT_READY = true; window.dispatchEvent(new Event("robot-ready")); };
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) { document.body.classList.add("no-webgl"); ready(); throw e; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 2000);
camera.position.set(0, 20, 40);

// ---------- Sky: dusk gradient with a low sun ----------
const SUN = new THREE.Vector3(0.25, 0.07, 1).normalize();
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { sun: { value: SUN } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform vec3 sun; varying vec3 vDir;
    void main(){
      float h = vDir.y;
      vec3 zenith = vec3(0.025,0.045,0.10);
      vec3 mid = vec3(0.10,0.13,0.25);
      vec3 horizon = vec3(0.95,0.52,0.26);
      vec3 below = vec3(0.10,0.09,0.13);
      vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
      col = mix(col, zenith, smoothstep(0.2, 0.75, h));
      col = mix(col, below, smoothstep(0.0, -0.25, h));
      float d = max(dot(normalize(vDir), sun), 0.0);
      col += vec3(1.0,0.62,0.32) * pow(d, 6.0) * 0.4;
      col += vec3(1.0,0.85,0.6) * pow(d, 500.0) * 2.2;
      gl_FragColor = vec4(col, 1.0);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), skyMat);
scene.add(sky);
// environment reflections come from the same sky
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), skyMat));
scene.environment = pmrem.fromScene(envScene, 0.02).texture;
scene.environmentIntensity = 0.9;
// real sunrise sky (CC0, Poly Haven "Blouberg Sunrise 2", tone-mapped to JPEG) for reflections on the paint and canopy
const envUrl = document.querySelector('meta[name="sky-env"]')?.content;
if (envUrl) new THREE.TextureLoader().load(envUrl, (tex) => { tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace; scene.environment = pmrem.fromEquirectangular(tex).texture; scene.environmentIntensity = 1.1; tex.dispose(); });
scene.fog = new THREE.Fog(0x2a2a40, 60, 260);

// ---------- Lights ----------
const sunLight = new THREE.DirectionalLight(0xffc48a, 3.2);
sunLight.position.copy(SUN).multiplyScalar(50);
scene.add(sunLight);
const fill = new THREE.DirectionalLight(0x8fa6ff, 1.3); fill.position.set(-20, 30, -30); scene.add(fill);
scene.add(new THREE.HemisphereLight(0x7a8cc8, 0x6a4a3a, 0.9));

// ---------- Clouds ----------
function cloudTexture() {
  // cumulus puff: many soft blobs, lit warm from above and shaded cool underneath
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d");
  const blobs = [];
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, rr = Math.pow(Math.random(), 0.7);
    blobs.push([256 + Math.cos(a) * rr * 170, 300 + Math.sin(a) * rr * 70 - Math.random() * 60, 22 + Math.random() * 60]);
  }
  for (const [x, y, r] of blobs) {
    const grd = g.createRadialGradient(x, y - r * 0.35, r * 0.1, x, y, r);
    grd.addColorStop(0, "rgba(255,246,236,0.55)"); grd.addColorStop(0.6, "rgba(222,214,226,0.28)"); grd.addColorStop(1, "rgba(180,176,200,0)");
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // fine wisps
  for (let i = 0; i < 400; i++) { g.fillStyle = "rgba(255,255,255,0.025)"; const x = 80 + Math.random() * 350, y = 220 + Math.random() * 160; g.beginPath(); g.arc(x, y, 3 + Math.random() * 10, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const cloudTex = [cloudTexture(), cloudTexture(), cloudTexture(), cloudTexture()];
const clouds = [];
const CN = small ? 90 : 170;
for (let i = 0; i < CN; i++) {
  const low = i < CN * 0.8;
  const m = new THREE.SpriteMaterial({ map: cloudTex[i % 4], transparent: true, depthWrite: false, fog: true,
    color: low ? new THREE.Color().setHSL(0.07, 0.45, 0.62 + Math.random() * 0.15) : new THREE.Color(0xc9b6c8), opacity: low ? 0.9 : 0.45 });
  const sp = new THREE.Sprite(m);
  const s = low ? 18 + Math.random() * 26 : 10 + Math.random() * 14;
  sp.scale.set(s, s * 0.55, 1);
  sp.position.set((Math.random() - 0.5) * 220, low ? -14 - Math.random() * 10 : 8 + Math.random() * 14, (Math.random() - 0.5) * 400);
  scene.add(sp); clouds.push(sp);
}
// speed streaks close to the camera
const streakN = 160, streakPos = new Float32Array(streakN * 6);
const streakGeo = new THREE.BufferGeometry(); streakGeo.setAttribute("position", new THREE.BufferAttribute(streakPos, 3));
const streakSeed = [];
for (let i = 0; i < streakN; i++) streakSeed.push([(Math.random() - 0.5) * 40, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 120]);
const streaks = new THREE.LineSegments(streakGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
scene.add(streaks);

// ---------- Post ----------
const composer = new EffectComposer(renderer);
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.45, 0.5, 0.93);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- The jet: an original twin-engine stealth fighter, built from lofted sections ----------
// Paint: low-visibility grey with panel lines, rivets and stencils, drawn once into a canvas.
function paintTextures() {
  const W = 2048, H = 2048;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#6c737b"; g.fillRect(0, 0, W, H);
  // soft mottling so the paint is never flat
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * W, y = Math.random() * H, r = 20 + Math.random() * 140;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const d = Math.random() < 0.5 ? "0,0,0" : "255,255,255";
    gr.addColorStop(0, `rgba(${d},${0.018 + Math.random() * 0.02})`); gr.addColorStop(1, `rgba(${d},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // darker edge-treatment panels (sawtooth, like real low-observable jets)
  g.fillStyle = "rgba(40,44,50,0.35)";
  for (let k = 0; k < 14; k++) { const x = 200 + Math.random() * 1600, y = 200 + Math.random() * 1600; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 90, y + 40); g.lineTo(x + 60, y + 140); g.lineTo(x - 30, y + 100); g.closePath(); g.fill(); }
  // panel lines
  g.strokeStyle = "rgba(20,22,26,0.55)"; g.lineWidth = 2;
  const line = (pts) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); g.stroke(); };
  for (let y = 120; y < H; y += 150 + Math.random() * 90) line([[0, y], [W, y + (Math.random() - 0.5) * 30]]);
  for (let x = 80; x < W; x += 120 + Math.random() * 140) {
    let y = 0; while (y < H) { const len = 120 + Math.random() * 300; if (Math.random() < 0.75) line([[x, y], [x + (Math.random() - 0.5) * 8, y + len]]); y += len + 20; }
  }
  // access hatches
  for (let i = 0; i < 40; i++) { const x = Math.random() * W, y = Math.random() * H, w = 30 + Math.random() * 70, h = 20 + Math.random() * 50; g.strokeRect(x, y, w, h); }
  // rivet rows
  g.fillStyle = "rgba(25,27,31,0.45)";
  for (let r = 0; r < 60; r++) { const x0 = Math.random() * W, y0 = Math.random() * H, horiz = Math.random() < 0.5; for (let i = 0; i < 40; i++) g.fillRect(x0 + (horiz ? i * 9 : 0), y0 + (horiz ? 0 : i * 9), 2, 2); }
  // stencils
  g.fillStyle = "rgba(30,33,38,0.55)"; g.font = "600 22px Inter, Arial, sans-serif";
  const words = ["NO STEP", "WALKWAY", "DANGER  INTAKE", "RESCUE", "FUEL 42", "STATIC GROUND", "VX-01"];
  for (let i = 0; i < 30; i++) { g.save(); g.translate(Math.random() * W, Math.random() * H); g.rotate((Math.random() < 0.5 ? 0 : Math.PI / 2)); g.fillText(words[i % words.length], 0, 0); g.restore(); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  // roughness: lines and hatches slightly rougher, paint satin
  const rc = document.createElement("canvas"); rc.width = 512; rc.height = 512;
  const rg = rc.getContext("2d"); rg.fillStyle = "#8a8a8a"; rg.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 300; i++) { rg.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},0.06)`; const x = Math.random() * 512, y = Math.random() * 512, r = 10 + Math.random() * 50; rg.beginPath(); rg.arc(x, y, r, 0, 7); rg.fill(); }
  const rough = new THREE.CanvasTexture(rc);
  return { map, rough };
}
const PAINT = paintTextures();
const M = {
  body: new THREE.MeshPhysicalMaterial({ color: 0xb4b8bd, map: PAINT.map, roughnessMap: PAINT.rough, roughness: 0.7, metalness: 0.12, clearcoat: 0.15, clearcoatRoughness: 0.6, envMapIntensity: 0.55 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1b1e22, metalness: 0.85, roughness: 0.38 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x8d8478, metalness: 1, roughness: 0.32 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x3a2a10, metalness: 0.9, roughness: 0.03, clearcoat: 1, envMapIntensity: 1.6, iridescence: 0.6, iridescenceIOR: 1.4 }),
  white: new THREE.MeshStandardMaterial({ color: 0xd9dbdc, metalness: 0.2, roughness: 0.45 }),
  burner: new THREE.MeshBasicMaterial({ color: 0xff7a2a }),
};
const jet = new THREE.Group(); scene.add(jet);
const body = new THREE.Group(); jet.add(body);
body.userData.flames = [];
const MAXX = 4.4, ZMIN = -4.6, ZMAX = 5.2;
// planar UVs from the top so the paint wraps every part consistently
function topUV(geo, matrix) {
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); if (matrix) v.applyMatrix4(matrix);
    uv[i * 2] = (v.x + MAXX) / (MAXX * 2) + v.y * 0.04; uv[i * 2 + 1] = (v.z - ZMIN) / (ZMAX - ZMIN);
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

// fuselage: smooth superellipse sections with chines, Catmull-Rom between key stations
const KEY = [
  // z, half-width, top, bottom, y-offset, squareness
  [5.2, 0.005, 0.005, 0.005, -0.16, 0.9],
  [4.6, 0.14, 0.1, 0.08, -0.13, 0.85],
  [3.8, 0.34, 0.24, 0.17, -0.07, 0.7],
  [2.8, 0.52, 0.36, 0.25, -0.02, 0.6],
  [1.7, 0.78, 0.4, 0.29, 0, 0.5],
  [0.6, 1.08, 0.4, 0.31, 0, 0.42],
  [-0.8, 1.16, 0.38, 0.3, 0, 0.42],
  [-2.2, 1.06, 0.33, 0.28, 0.01, 0.45],
  [-3.3, 0.9, 0.27, 0.25, 0.01, 0.5],
  [-3.85, 0.8, 0.24, 0.23, 0.01, 0.55],
];
function station(z) {
  const k = KEY; let i = 0; while (i < k.length - 2 && z < k[i + 1][0]) i++;
  const a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], d = k[Math.min(k.length - 1, i + 2)];
  const t = (b[0] - z) / (b[0] - c[0]);
  const cr = (j) => 0.5 * ((2 * b[j]) + (-a[j] + c[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * t * t * t);
  return { w: Math.max(0.004, cr(1)), ht: Math.max(0.004, cr(2)), hb: Math.max(0.004, cr(3)), y: cr(4), p: cr(5) };
}
function fuselage() {
  const SEG = 72, RAD = 40, pos = [], idx = [];
  for (let s = 0; s <= SEG; s++) {
    const z = KEY[0][0] + (KEY[KEY.length - 1][0] - KEY[0][0]) * (s / SEG);
    const st = station(z);
    for (let r = 0; r < RAD; r++) {
      const th = (r / RAD) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
      const x = st.w * Math.sign(cs) * Math.pow(Math.abs(cs), st.p);
      const chine = 1 - 0.18 * Math.exp(-Math.pow(sn * 6, 2)); // pinch at the chine line
      const y = (sn > 0 ? st.ht : st.hb) * Math.sign(sn) * Math.pow(Math.abs(sn), 0.85) * (sn > 0 ? 1 : chine);
      pos.push(x, y + st.y, z);
    }
  }
  for (let s = 0; s < SEG; s++) for (let r = 0; r < RAD; r++) {
    const a = s * RAD + r, b = s * RAD + (r + 1) % RAD, c = (s + 1) * RAD + r, d = (s + 1) * RAD + (r + 1) % RAD;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  topUV(g); return g;
}
const fus = new THREE.Mesh(fuselage(), M.body); body.add(fus);

// thin lifting surfaces with rounded leading edges
function surface(points, thick, mat, place) {
  const sh = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
  const geo = new THREE.ExtrudeGeometry(sh, { depth: thick * 0.3, bevelEnabled: true, bevelThickness: thick * 0.35, bevelSize: thick * 0.6, bevelSegments: 4, curveSegments: 1 });
  geo.rotateX(Math.PI / 2); geo.translate(0, thick * 0.15, 0);
  const m = new THREE.Mesh(geo, mat); place && place(m);
  m.updateMatrix(); topUV(geo, m.matrix); geo.computeVertexNormals();
  body.add(m); return m;
}
const wing = [[0.9, 1.9], [4.25, -1.45], [4.3, -2.05], [3.2, -2.05], [0.9, -2.85]];
const stab = [[0.6, -2.7], [2.25, -3.55], [2.3, -4.1], [0.6, -4.1]];
const fin = [[0, -2.0], [1.65, -3.15], [1.7, -3.65], [0, -3.85]];
for (const sx of [1, -1]) {
  surface(wing, 0.09, M.body, (m) => { m.scale.x = sx; m.position.y = -0.05; });
  surface(stab, 0.06, M.body, (m) => { m.scale.x = sx; m.position.y = -0.06; });
  const f = surface(fin, 0.06, M.body, (m) => { m.rotation.order = "ZYX"; m.rotation.z = Math.PI / 2 - sx * 0.42; m.position.set(sx * 0.7, 0.24, 0); });
  // intakes: tapered boxes with a dark mouth
  const ig = new THREE.BoxGeometry(0.36, 0.4, 2.0, 1, 1, 6);
  const ip = ig.attributes.position; for (let i = 0; i < ip.count; i++) { const z = ip.getZ(i); if (z > 0) ip.setX(i, ip.getX(i) * (1 - z * 0.25)); }
  ig.computeVertexNormals();
  const intake = new THREE.Mesh(ig, M.body); intake.position.set(sx * 0.98, -0.08, 0.9); intake.rotation.y = sx * 0.05; body.add(intake);
  intake.updateMatrix(); topUV(ig, intake.matrix);
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.34), new THREE.MeshBasicMaterial({ color: 0x050506 })); mouth.position.set(sx * 1.0, -0.08, 1.91); body.add(mouth);
  // nozzle: ribbed petals in bare metal
  const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.23, 0.65, 18, 1, true), M.metal);
  noz.rotation.x = Math.PI / 2; noz.position.set(sx * 0.36, 0.0, -4.12); body.add(noz);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.018, 8, 36), M.metal); lip.position.set(sx * 0.36, 0, -4.44); body.add(lip);
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.22, 24), M.burner); core.position.set(sx * 0.36, 0, -4.0); core.rotation.y = Math.PI; body.add(core);
  // afterburner plume with shock diamonds
  const plume = new THREE.Group(); plume.position.set(sx * 0.36, 0, -4.45); body.add(plume);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 2.4, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xff7f3a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  flame.rotation.x = -Math.PI / 2; flame.position.z = -1.2; plume.add(flame);
  const diamonds = [];
  for (let i = 0; i < 5; i++) {
    const dm = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    dm.scale.set(1, 1, 1.8); dm.position.z = -0.35 - i * 0.42; plume.add(dm); diamonds.push(dm);
  }
  body.userData.flames.push({ plume, flame, diamonds });
  // missile on a pylon under each wing
  const mg = new THREE.Group(); mg.position.set(sx * 2.4, -0.28, -0.6); body.add(mg);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 16), M.white); tube.rotation.x = Math.PI / 2; mg.add(tube);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.35, 16), M.dark); nose.rotation.x = Math.PI / 2; nose.position.z = 1.27; mg.add(nose);
  for (let k = 0; k < 4; k++) { const fn = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.16, 0.22), M.white); fn.position.z = -0.95; fn.rotation.z = k * Math.PI / 2 + Math.PI / 4; fn.translateY(0.1); mg.add(fn); }
  const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.9), M.body); pylon.position.set(sx * 2.4, -0.15, -0.6); body.add(pylon);
  // wingtip nav light
  const nav = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 10), new THREE.MeshBasicMaterial({ color: sx > 0 ? 0x3cff8a : 0xff3b3b }));
  nav.position.set(sx * 4.28, 0, -1.75); body.add(nav);
}
// canopy: gold-tinted bubble with a frame bow
const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), M.glass);
canopy.scale.set(0.3, 0.3, 1.25); canopy.position.set(0, 0.27, 2.55); body.add(canopy);
const bow = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 8, 40, Math.PI), M.dark); bow.position.set(0, 0.27, 2.2); bow.scale.set(1, 1, 1); body.add(bow);
const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
strobe.position.set(0, 0.34, -3.7); body.add(strobe);
const burnLight = new THREE.PointLight(0xff8a3a, 0, 10, 2); burnLight.position.set(0, 0, -4.9); body.add(burnLight);

function trail() {
  const c = document.createElement("canvas"); c.width = 16; c.height = 256;
  const g = c.getContext("2d"); const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, "rgba(255,255,255,0.8)"); grd.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = grd; g.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 16), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI / 2; return m;
}
const trails = [1, -1].map((sx) => { const t = trail(); t.position.set(sx * 4.28, 0, -1.75 - 8); body.add(t); return t; });
const ring = new THREE.Group();
const traffic = createTraffic(scene);

// ---------- Animation ----------
const S = () => window.STATE || {};
const KEYS = ["cx", "cy", "cz", "tx", "ty", "tz", "fov", "jx", "jy", "jz", "roll", "pitch", "yaw", "boost"];
const DEF = { cx: 0, cy: 20, cz: 40, tx: 0, ty: 0, tz: 0, fov: 36, jx: 0, jy: 0, jz: 0, roll: 0, pitch: 0, yaw: 0, boost: 0 };
const cur = { ...DEF };
const lerp = (a, b, k) => a + (b - a) * k;
const clock = new THREE.Clock();
let lastScroll = window.scrollY, scrollVel = 0, lastRoll = 0;
const camT = new THREE.Vector3();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  const s = S(), k = 1 - Math.pow(0.004, dt);
  for (const key of KEYS) cur[key] = lerp(cur[key], s[key] ?? DEF[key], key === "roll" ? k * 0.9 : k);

  // scroll speed feeds the sense of speed: clouds and streaks rush past faster
  const sv = Math.abs(window.scrollY - lastScroll) / Math.max(dt, 1e-3); lastScroll = window.scrollY;
  scrollVel = lerp(scrollVel, Math.min(sv / 1500, 1.5), 0.08);
  const speed = 40 + cur.boost * 70 + scrollVel * 160;

  jet.position.set(cur.jx, cur.jy + Math.sin(t * 0.9) * 0.08, cur.jz);
  jet.rotation.set(cur.pitch + Math.sin(t * 0.6) * 0.015, cur.yaw, cur.roll + Math.sin(t * 0.7) * 0.04, "YXZ");
  const rollRate = Math.abs(cur.roll - lastRoll) / Math.max(dt, 1e-3); lastRoll = cur.roll;

  const portrait = (window.innerWidth / window.innerHeight < 0.8 ? 1.5 : 1) * 1.7; // pull back so the whole jet reads
  const tx = window.innerWidth / window.innerHeight < 0.8 ? lerp(cur.tx, cur.jx, 0.65) : cur.tx;
  camT.set(tx, cur.ty, cur.tz);
  camera.position.set(tx + (cur.cx - tx) * portrait, cur.ty + (cur.cy - cur.ty) * portrait, cur.tz + (cur.cz - cur.tz) * portrait);
  const shake = 0.012 + scrollVel * 0.05 + cur.boost * 0.02;
  camera.position.x += (Math.sin(t * 13.1) + Math.sin(t * 7.3)) * shake * 0.5;
  camera.position.y += (Math.sin(t * 11.7) + Math.cos(t * 5.9)) * shake * 0.5;
  camera.fov = cur.fov + scrollVel * 6 + cur.boost * 3; camera.updateProjectionMatrix();
  camera.lookAt(camT);

  for (const c of clouds) {
    c.position.z -= speed * dt;
    if (c.position.z < -200) { c.position.z += 400; c.position.x = (Math.random() - 0.5) * 220; }
  }
  for (let i = 0; i < streakN; i++) {
    const p = streakSeed[i]; p[2] -= speed * 2.2 * dt; if (p[2] < -60) p[2] += 120;
    const len = 0.6 + scrollVel * 5;
    streakPos.set([p[0], p[1], p[2], p[0], p[1], p[2] - len], i * 6);
  }
  streakGeo.attributes.position.needsUpdate = true;
  streaks.material.opacity = Math.min(0.35, scrollVel * 0.4 + cur.boost * 0.1);

  const flick = 0.9 + Math.sin(t * 47) * 0.05 + Math.random() * 0.05;
  const b = cur.boost;
  for (const f of body.userData.flames) {
    f.plume.scale.set(1, 1, 0.15 + b * flick);
    f.flame.material.opacity = 0.08 + b * 0.45;
    f.diamonds.forEach((d, i) => { d.material.opacity = Math.max(0, b - 0.35) * (0.9 - i * 0.15) * flick; });
  }
  M.burner.color.setHSL(0.06, 1, 0.35 + b * 0.3);
  burnLight.intensity = 1 + b * 20;
  strobe.visible = (t % 1.4) < 0.08;
  traffic.update(dt, speed, t);
  const vapor = Math.min(0.8, rollRate * 0.25 + cur.boost * 0.35 + scrollVel * 0.3);
  trails.forEach((tr) => (tr.material.opacity = vapor));


  window.HUD = { spd: 0.78 + cur.boost * 0.5 + scrollVel * 0.35, alt: 32000 + cur.jy * 400 - cur.pitch * 900, hdg: ((cur.yaw * 57.3) % 360 + 360) % 360 };
  composer.render();
  window.ROBOT_CAM = camera.position;
  requestAnimationFrame(frame);
}
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
});
requestAnimationFrame(frame);
ready();
