// Volumetric cloud deck, sky and sea. The clouds are ray marched through 3D noise into a small
// off-screen picture, then laid over a full-resolution sky. The deck always sits below the jet,
// so it can be drawn first, behind everything else.
import * as THREE from "three";

// A tileable 3D noise volume: puffy (Worley) in red, smooth (value fbm) in green.
function noiseVolume(N) {
  const rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const data = new Uint8Array(N * N * N * 2);
  const worley = (cells) => {
    const p = new Float32Array(cells ** 3 * 3).map(() => rnd());
    return (x, y, z) => {
      const X = x * cells, Y = y * cells, Z = z * cells, ix = Math.floor(X), iy = Math.floor(Y), iz = Math.floor(Z);
      let best = 9;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) {
        const cx = ix + a, cy = iy + b, cz = iz + c, w = (v) => (v + cells) % cells;
        const k = (w(cx) + w(cy) * cells + w(cz) * cells * cells) * 3;
        const dx = cx + p[k] - X, dy = cy + p[k + 1] - Y, dz = cz + p[k + 2] - Z, d = dx * dx + dy * dy + dz * dz;
        if (d < best) best = d;
      }
      return Math.max(0, 1 - Math.sqrt(best));
    };
  };
  const value = (cells) => {
    const p = new Float32Array(cells ** 3).map(() => rnd()), f = (t) => t * t * (3 - 2 * t);
    const at = (x, y, z) => p[(x % cells) + (y % cells) * cells + (z % cells) * cells * cells];
    return (x, y, z) => {
      const X = x * cells, Y = y * cells, Z = z * cells, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z);
      const u = f(X - i), v = f(Y - j), w = f(Z - k), m = (a, b, t) => a + (b - a) * t;
      return m(m(m(at(i, j, k), at(i + 1, j, k), u), m(at(i, j + 1, k), at(i + 1, j + 1, k), u), v),
        m(m(at(i, j, k + 1), at(i + 1, j, k + 1), u), m(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u), v), w);
    };
  };
  const w1 = worley(4), w2 = worley(9), v1 = value(4), v2 = value(8), v3 = value(16);
  let o = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = x / N, b = y / N, c = z / N;
    data[o++] = 255 * Math.min(1, w1(a, b, c) * 0.68 + w2(a, b, c) * 0.42);
    data[o++] = 255 * (v1(a, b, c) * 0.55 + v2(a, b, c) * 0.3 + v3(a, b, c) * 0.15);
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGFormat; t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

export const SKY = /* glsl */ `
  vec3 skyColor(vec3 rd, vec3 sun){
    float h = rd.y, d = max(dot(rd, sun), 0.0);
    vec3 col = mix(vec3(0.80,0.35,0.14), vec3(0.34,0.19,0.26), smoothstep(0.0, 0.13, h));
    col = mix(col, vec3(0.065,0.095,0.23), smoothstep(0.08, 0.32, h));
    col = mix(col, vec3(0.014,0.028,0.085), smoothstep(0.3, 0.85, h));
    col = mix(col, vec3(0.30,0.20,0.24), (1.0 - smoothstep(-0.12, 0.0, h)) * 0.8);
    col += vec3(1.0,0.50,0.20) * pow(d, 5.0) * 0.34;
    col += vec3(1.0,0.58,0.24) * pow(d, 60.0) * 0.42;
    return col;
  }`;

const CLOUDS = /* glsl */ `
  precision highp float; precision highp sampler3D;
  uniform sampler3D noise; uniform vec3 eye, sun; uniform mat4 unproject; uniform float travel, time;
  varying vec2 vUv;
  const float TOP = -11.0, BOTTOM = -31.0;
  ${SKY}
  float shape(vec3 p, float soft){
    p.z += travel;
    float h = (p.y - BOTTOM) / (TOP - BOTTOM);
    float where = texture(noise, vec3(p.xz * 0.0034, 0.37)).g * 0.62 + texture(noise, vec3(p.zx * 0.0093, 0.71)).g * 0.38;
    float cover = smoothstep(0.36, 0.66, where);
    float top = mix(0.35, 1.0, cover);
    float profile = smoothstep(0.0, 0.16, h) * (1.0 - smoothstep(top * 0.55, top, h));
    float puff = texture(noise, p * vec3(0.019, 0.026, 0.019) + vec3(0.0, time * 0.002, 0.0)).r;
    float d = cover * 1.12 + puff * 0.95 - 1.02;
    d *= profile;
    if (d <= 0.0) return 0.0;
    float fine = texture(noise, p * 0.071 + vec3(time * 0.004)).r;
    float finer = texture(noise, p * 0.17).g;
    d -= ((1.0 - fine) * 0.34 + finer * 0.17) * soft * (1.0 - d);
    return clamp(d * 4.2, 0.0, 1.0);
  }
  void main(){
    vec4 far = unproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec3 rd = normalize(far.xyz / far.w - eye);
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    if (rd.y > -0.004) return;
    float near = max((TOP - eye.y) / rd.y, 0.0), end = min((BOTTOM - eye.y) / rd.y, near + 130.0);
    if (near > 900.0) return;
    // the first step is shifted a little in every pixel, so the steps never show as bands
    float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float stepLen = (end - near) / float(STEPS), t = near + stepLen * shift;
    float mu = dot(rd, sun), through = 1.0; vec3 light = vec3(0.0);
    float phase = 0.62 + 1.5 * pow(max(mu, 0.0), 6.0) + 0.35 * pow(max(-mu, 0.0), 2.0);
    float soft = 1.0 - smoothstep(150.0, 420.0, near);
    vec3 toSun = normalize(sun + vec3(0.0, 0.30, 0.0));
    for (int i = 0; i < STEPS; i++) {
      vec3 p = eye + rd * t;
      float d = shape(p, soft);
      if (d > 0.01) {
        float h = clamp((p.y - BOTTOM) / (TOP - BOTTOM), 0.0, 1.0);
        float shade = shape(p + toSun * 2.2, 0.0) * 2.2 + shape(p + toSun * 6.5, 0.0) * 4.5;
        float sunIn = exp(-shade * 0.62) * 0.88 + exp(-shade * 0.10) * 0.12;
        float powder = 1.0 - exp(-d * 3.5);
        vec3 c = vec3(1.62,0.80,0.40) * sunIn * phase * mix(0.6, 1.0, powder)
               + mix(vec3(0.045,0.042,0.085), vec3(0.135,0.145,0.26), h);
        float a = 1.0 - exp(-d * stepLen * 0.62);
        light += through * a * c; through *= 1.0 - a;
        if (through < 0.02) break;
      }
      t += stepLen;
    }
    // far clouds melt into the haze of the horizon
    float haze = 1.0 - exp(-pow(near / 330.0, 1.6));
    light = mix(light, skyColor(normalize(vec3(rd.x, 0.012, rd.z)), sun) * (1.0 - through), haze);
    gl_FragColor = vec4(light, through);
  }`;

const BACKDROP = /* glsl */ `
  uniform sampler2D clouds; uniform vec3 eye, sun; uniform mat4 unproject; uniform vec2 texel; uniform float travel, time;
  uniform highp sampler3D noise; varying vec2 vUv;
  ${SKY}
  void main(){
    vec4 far = unproject * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec3 rd = normalize(far.xyz / far.w - eye);
    vec3 col = skyColor(rd, sun);
    float d = max(dot(rd, sun), 0.0);
    col += vec3(1.0,0.60,0.26) * smoothstep(0.99955, 0.99985, d) * 4.0;
    if (rd.y > 0.02) {
      // thin ice clouds, high above
      vec2 q = rd.xz / (rd.y + 0.09);
      float c = texture(noise, vec3(q.x * 0.10, q.y * 0.034 + travel * 0.00006, 0.2)).g * 0.6 + texture(noise, vec3(q.x * 0.34, q.y * 0.09, 0.6)).g * 0.4;
      c = smoothstep(0.47, 0.78, c) * smoothstep(0.02, 0.16, rd.y);
      col = mix(col, vec3(0.92,0.42,0.30) * (0.7 + pow(d, 8.0)), c * 0.45);
    } else if (rd.y < 0.0) {
      // the sea, far under the clouds, with the glitter of the sun
      vec3 p = eye + rd * ((-60.0 - eye.y) / rd.y); p.z += travel;
      // waves of four sizes, each turned another way, so no pattern repeats; the small ones fade with distance
      float away = length(p - eye), fadeOut = exp(-away * 0.0035); vec2 slope = vec2(0.0), q = p.xz * 0.011;
      for (int i = 0; i < 4; i++) {
        q = mat2(0.80, 0.60, -0.60, 0.80) * q * 1.93 + 0.37;
        vec2 w = vec2(texture(noise, vec3(q, time * 0.012 + float(i) * 0.23)).g, texture(noise, vec3(q.yx + 0.41, time * 0.012 + float(i) * 0.31)).g) - 0.5;
        slope += w * (i < 1 ? 0.10 : 0.13 * fadeOut);
      }
      vec3 n = normalize(vec3(slope.x, 1.0, slope.y)), r = reflect(rd, n);
      vec3 sea = mix(vec3(0.016,0.028,0.055), skyColor(normalize(vec3(r.x, abs(r.y), r.z)), sun), 0.10 + 0.6 * pow(clamp(1.0 + rd.y, 0.0, 1.0), 5.0));
      sea += vec3(1.0,0.55,0.26) * pow(max(dot(r, sun), 0.0), 40.0) * 0.9;
      col = mix(sea, col, smoothstep(-0.16, 0.0, rd.y));
    }
    vec4 c = (texture2D(clouds, vUv + texel * vec2(0.5,0.25)) + texture2D(clouds, vUv + texel * vec2(-0.5,-0.25))
            + texture2D(clouds, vUv + texel * vec2(-0.25,0.5)) + texture2D(clouds, vUv + texel * vec2(0.25,-0.5))) * 0.25;
    gl_FragColor = vec4(col * c.a + c.rgb, 1.0);
  }`;

const FULL = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`;

export function createClouds(scene, sun, { steps, size }) {
  const shared = { noise: { value: noiseVolume(size) }, eye: { value: new THREE.Vector3() }, sun: { value: sun }, unproject: { value: new THREE.Matrix4() }, travel: { value: 0 }, time: { value: 0 } };
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const quad = new THREE.PlaneGeometry(2, 2);
  const march = new THREE.ShaderMaterial({ uniforms: shared, vertexShader: FULL, fragmentShader: CLOUDS, defines: { STEPS: steps }, depthTest: false, depthWrite: false });
  const own = new THREE.Scene(); const m = new THREE.Mesh(quad, march); m.frustumCulled = false; own.add(m);
  const texel = new THREE.Vector2();
  const backdrop = new THREE.Mesh(quad, new THREE.ShaderMaterial({ uniforms: { ...shared, clouds: { value: target.texture }, texel: { value: texel } }, vertexShader: FULL, fragmentShader: BACKDROP, depthTest: false, depthWrite: false, fog: false }));
  backdrop.frustumCulled = false; backdrop.renderOrder = -100; scene.add(backdrop);
  return {
    resize(w, h) { target.setSize(Math.max(4, Math.round(w)), Math.max(4, Math.round(h))); texel.set(1 / target.width, 1 / target.height); },
    render(renderer, camera, travel, time) {
      camera.updateMatrixWorld();
      shared.eye.value.copy(camera.position); shared.travel.value = travel; shared.time.value = time;
      shared.unproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      renderer.setRenderTarget(target); renderer.render(own, camera); renderer.setRenderTarget(null);
    },
  };
}
