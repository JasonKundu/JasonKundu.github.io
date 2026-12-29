import * as THREE from "three";

// Paint: low-visibility grey with panel lines, rivets and stencils, drawn once into a canvas.
export function paintTextures(small) {
  const W = 2048, H = 2048;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  // the same lines are drawn into a height picture (which becomes the normal map) and a roughness picture
  const Q = small ? 1024 : 2048, pic = (fill) => { const e = document.createElement("canvas"); e.width = e.height = Q; const x = e.getContext("2d", { willReadFrequently: true }); x.scale(Q / W, Q / H); x.fillStyle = fill; x.fillRect(0, 0, W, H); return x; };
  const hg = pic("#808080"), rg = pic("#9c9c9c");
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
  hg.strokeStyle = "#303030"; hg.lineWidth = 4; rg.strokeStyle = "#d8d8d8"; rg.lineWidth = 7;
  // every panel sits a hair higher or lower than the next, and takes the light differently
  for (let i = 0; i < 90; i++) { const x = Math.random() * W, y = Math.random() * H, w = 90 + Math.random() * 260, h = 90 + Math.random() * 320, v = Math.round(120 + Math.random() * 16), q = Math.round(120 + Math.random() * 70); hg.fillStyle = `rgb(${v},${v},${v})`; hg.fillRect(x, y, w, h); rg.fillStyle = `rgba(${q},${q},${q},0.55)`; rg.fillRect(x, y, w, h); g.fillStyle = `rgba(${Math.random() < 0.5 ? "255,255,255" : "0,0,0"},${Math.random() * 0.05})`; g.fillRect(x, y, w, h); }
  const line = (pts) => { for (const q of [g, hg, rg]) { q.beginPath(); q.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) q.lineTo(p[0], p[1]); q.stroke(); } };
  for (let y = 120; y < H; y += 150 + Math.random() * 90) line([[0, y], [W, y + (Math.random() - 0.5) * 30]]);
  for (let x = 80; x < W; x += 120 + Math.random() * 140) {
    let y = 0; while (y < H) { const len = 120 + Math.random() * 300; if (Math.random() < 0.75) line([[x, y], [x + (Math.random() - 0.5) * 8, y + len]]); y += len + 20; }
  }
  // access hatches
  for (let i = 0; i < 40; i++) { const x = Math.random() * W, y = Math.random() * H, w = 30 + Math.random() * 70, h = 20 + Math.random() * 50; g.strokeRect(x, y, w, h); hg.strokeRect(x, y, w, h); }
  // rivet rows
  g.fillStyle = "rgba(25,27,31,0.45)"; hg.fillStyle = "#c8c8c8";
  for (let r = 0; r < 60; r++) { const x0 = Math.random() * W, y0 = Math.random() * H, horiz = Math.random() < 0.5; for (let i = 0; i < 40; i++) for (const q of [g, hg]) q.fillRect(x0 + (horiz ? i * 9 : 0), y0 + (horiz ? 0 : i * 9), q === g ? 2 : 3.2, q === g ? 2 : 3.2); }
  // stencils
  g.fillStyle = "rgba(30,33,38,0.55)"; g.font = "600 22px Inter, Arial, sans-serif";
  const words = ["NO STEP", "WALKWAY", "DANGER  INTAKE", "RESCUE", "FUEL 42", "STATIC GROUND", "VX-01"];
  for (let i = 0; i < 30; i++) { g.save(); g.translate(Math.random() * W, Math.random() * H); g.rotate((Math.random() < 0.5 ? 0 : Math.PI / 2)); g.fillText(words[i % words.length], 0, 0); g.restore(); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  // streaks of oil and soot, pulled back by the wind
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * W, y = Math.random() * H, len = 60 + Math.random() * 360, w = 2 + Math.random() * 9;
    for (const [q, col, a] of [[g, "18,17,18", 0.16], [rg, "255,255,255", 0.22]]) { const gr = q.createLinearGradient(0, y, 0, y - len); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`); q.fillStyle = gr; q.fillRect(x, y - len, w, len); }
  }
  // height to normals: the slope between neighbouring dots
  const src = hg.getImageData(0, 0, Q, Q).data, out = hg.createImageData(Q, Q), o = out.data, at = (x, y) => src[(((y + Q) % Q) * Q + ((x + Q) % Q)) * 4];
  for (let y = 0; y < Q; y++) for (let x = 0; x < Q; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) / 90, dy = (at(x, y + 1) - at(x, y - 1)) / 90, l = 1 / Math.hypot(dx, dy, 1), k = (y * Q + x) * 4;
    o[k] = (dx * l * 0.5 + 0.5) * 255; o[k + 1] = (dy * l * 0.5 + 0.5) * 255; o[k + 2] = (l * 0.5 + 0.5) * 255; o[k + 3] = 255;
  }
  hg.putImageData(out, 0, 0);
  const normal = new THREE.CanvasTexture(hg.canvas), rough = new THREE.CanvasTexture(rg.canvas);
  normal.anisotropy = rough.anisotropy = 8;
  return { map, rough, normal };
}
