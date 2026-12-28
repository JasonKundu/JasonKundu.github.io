// Finishing passes: ambient occlusion on the jet, light shafts from the sun, and motion blur.
import * as THREE from "three";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

// Only solid, lit parts take part: glow, sky and vapour would otherwise cast dark halos.
class SolidAO extends GTAOPass {
  overrideVisibility() {
    const seen = this._visibilityCache;
    this.scene.traverse((o) => {
      seen.set(o, o.visible);
      if (o.isSprite || o.isPoints || o.isLine || (o.isMesh && (o.material.transparent || !o.material.isMeshStandardMaterial))) o.visible = false;
    });
  }
}
export function createAO(scene, camera, w, h) {
  const ao = new SolidAO(scene, camera, w, h);
  ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1, scale: 1.25, samples: 12 });
  ao.blendIntensity = 0.95;
  return ao;
}

export function createLens(taps) {
  return new ShaderPass({
    defines: { TAPS: taps },
    uniforms: { tDiffuse: { value: null }, sunAt: { value: new THREE.Vector2() }, shafts: { value: 0 }, goal: { value: new THREE.Vector2() }, blur: { value: 0 }, jetAt: { value: new THREE.Vector2() }, jetSize: { value: 0.2 }, aspect: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform vec2 sunAt, goal, jetAt; uniform float shafts, blur, jetSize, aspect; varying vec2 vUv;
      // one broken dot (not a number) would grow into a black box in the bloom, so none gets through
      vec3 clean(vec2 at){ vec3 c = texture2D(tDiffuse, at).rgb; return any(isnan(c)) || any(isinf(c)) ? vec3(0.0) : clamp(c, 0.0, 60.0); }
      void main(){
        float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        // everything streams away from the point the jet flies to; the jet itself stays sharp
        vec2 away = (vUv - goal) * blur; float len = length(away), most = min(0.004 + blur * 0.45, 0.06); if (len > most) away *= most / len;
        away *= smoothstep(jetSize, jetSize * 2.1, length((vUv - jetAt) * vec2(aspect, 1.0)));
        vec3 col = vec3(0.0);
        if (length(away) > 0.0006) { for (int i = 0; i < TAPS; i++) col += clean(vUv + away * ((float(i) + shift) / float(TAPS) - 0.5)); col /= float(TAPS); }
        else col = clean(vUv);
        if (shafts > 0.001) {
          vec2 s = (sunAt - vUv) * 0.85 / float(TAPS * 2), p = vUv + s * shift; float fade = 1.0; vec3 g = vec3(0.0);
          for (int i = 0; i < TAPS * 2; i++) { vec3 c = min(clean(p), vec3(3.0)); g += c * smoothstep(0.85, 1.9, dot(c, vec3(0.35,0.5,0.15))) * fade; fade *= 0.965; p += s; }
          col += g / float(TAPS * 2) * vec3(1.0,0.56,0.26) * shafts * 0.62;
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// Soft vapour: a pool of particles that leave the engines and the wingtips and stream back.
export function createVapour(scene, count) {
  const pos = new Float32Array(count * 3), info = new Float32Array(count * 3), p = []; // info: age 0..1, size, heat
  for (let i = 0; i < count; i++) p.push({ age: 1, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, size: 1, heat: 0 });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("info", new THREE.BufferAttribute(info, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { px: { value: 800 } },
    vertexShader: `attribute vec3 info; varying vec3 vI; uniform float px; void main(){ vI = info; vec4 v = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * v; gl_PointSize = info.x >= 1.0 ? 0.0 : min(px * info.y / max(-v.z, 0.5), 220.0); }`,
    fragmentShader: `varying vec3 vI; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(1.0 - r, 0.0), 1.6) * smoothstep(0.0, 0.08, vI.x) * pow(max(1.0 - vI.x, 0.0), 1.5);
      vec3 c = mix(vec3(0.92,0.74,0.66), vec3(2.4,1.0,0.35), vI.z * pow(max(1.0 - vI.x, 0.0), 6.0)); gl_FragColor = vec4(c, a * mix(0.10, 0.11, vI.z)); }`,
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.renderOrder = 5; scene.add(points);
  let next = 0, owed = 0; const at = new THREE.Vector3();
  return {
    mat,
    update(dt, speed, sources, matrix) {
      for (const s of sources) {
        owed = count * 0.42 * dt * s.rate + Math.random(); // how many new ones this frame
        for (let n = Math.floor(owed); n > 0; n--) {
          const o = p[next]; next = (next + 1) % count; at.copy(s.at).applyMatrix4(matrix);
          o.age = 0; o.life = s.life * (0.7 + Math.random() * 0.6); o.size = s.size; o.heat = s.heat;
          o.x = at.x; o.y = at.y; o.z = at.z - Math.random() * speed * 0.4 * dt; o.vx = (Math.random() - 0.5) * 0.5; o.vy = (Math.random() - 0.5) * 0.5;
        }
      }
      p.forEach((o, i) => {
        o.age = Math.min(1, o.age + dt / o.life); o.z -= speed * 0.4 * dt; o.x += o.vx * dt; o.y += o.vy * dt;
        pos.set([o.x, o.y, o.z], i * 3); info.set([o.age, o.size * (1 + o.age * 4.5), o.heat], i * 3);
      });
      geo.attributes.position.needsUpdate = geo.attributes.info.needsUpdate = true;
    },
  };
}
