import * as THREE from "three";
import { fbm2, mulberry32, smoothstep, valueNoise2 } from "../math";
import { SURFACE_Y } from "../timeline";
import { buildInstanced, merge, type InstanceSpec, type Rand } from "./builders";
import { groundHeight } from "./terrain";

/**
 * Everything above the waterline: sky, wooded gorge slopes and distant hills.
 * Only drawn in the "air" pass, while the camera is at or above the surface.
 */

export function createSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color("#5f9fcf") },
      uHorizon: { value: new THREE.Color("#d6e6e6") },
      uSunDir: { value: new THREE.Vector3(0.35, 0.55, -0.75).normalize() },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir;
      varying vec3 vDir;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main() {
        vec3 d = normalize(vDir);
        if (d.y < -0.02) discard;
        vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.7, d.y), 0.7));
        float sun = max(dot(d, uSunDir), 0.0);
        col += vec3(1.0, 0.95, 0.82) * (pow(sun, 8.0) * 0.25 + pow(sun, 200.0) * 0.8);
        vec2 uv = d.xz / max(d.y + 0.15, 0.05);
        float cloud = smoothstep(0.55, 0.8, n(uv * 1.3) * 0.65 + n(uv * 3.1) * 0.35) * smoothstep(0.02, 0.25, d.y);
        col = mix(col, vec3(0.96, 0.97, 0.97), cloud * 0.55);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(390, 32, 16), mat);
  mesh.name = "sky";
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/** Lake outline as an ellipse; land rises beyond it into wooded hills. */
function lakeDistance(x: number, z: number): number {
  const dx = x / 62;
  const dz = (z + 115) / 205;
  return Math.sqrt(dx * dx + dz * dz);
}

export function landHeight(x: number, z: number): number {
  const r = lakeDistance(x, z);
  if (r < 0.96) return -80;
  const rise = smoothstep(0.96, 1.35, r);
  const ridge = fbm2(x * 0.008 + 3, z * 0.008, 4);
  return SURFACE_Y - 1 + rise * (22 + ridge * 70) + (fbm2(x * 0.04, z * 0.04, 3) - 0.5) * 5;
}

export function createLand(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1000, 1000, 140, 140);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -120);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const forest = new THREE.Color("#2f5226");
  const forestLight = new THREE.Color("#55782f");
  const rock = new THREE.Color("#57534d");
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = landHeight(x, z);
    pos.setY(i, y);
    const slope = Math.abs(landHeight(x + 2, z) - y) + Math.abs(landHeight(x, z + 2) - y);
    c.copy(forest).lerp(forestLight, valueNoise2(x * 0.05, z * 0.05));
    c.lerp(rock, smoothstep(2.5, 6, slope) * 0.7 + smoothstep(12.5, 11, y));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = "distant-land";
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

function conifer(rand: Rand): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.08, 0.14, 1.4, 5);
  trunk.translate(0, 0.7, 0);
  parts.push(trunk);
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const r = 1.25 * (1 - t * 0.7) * (0.9 + rand() * 0.2);
    const h = 2.4 * (1 - t * 0.35);
    const cone = new THREE.ConeGeometry(r, h, 7, 1);
    cone.rotateY(rand() * Math.PI);
    cone.translate((rand() - 0.5) * 0.1, 1.2 + i * 1.35 + h / 2, (rand() - 0.5) * 0.1);
    parts.push(cone);
  }
  return shadeTree(merge(parts), 7.5);
}

function broadleaf(rand: Rand): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.1, 0.18, 2.4, 5);
  trunk.translate(0, 1.2, 0);
  parts.push(trunk);
  for (let i = 0; i < 5; i++) {
    const b = new THREE.IcosahedronGeometry(1 + rand() * 0.6, 0);
    b.scale(1, 0.85, 1);
    b.translate((rand() - 0.5) * 1.8, 2.8 + rand() * 1.8, (rand() - 0.5) * 1.8);
    parts.push(b);
  }
  return shadeTree(merge(parts), 5.5);
}

function shadeTree(g: THREE.BufferGeometry, h: number): THREE.BufferGeometry {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / h, 0, 1);
    const v = 0.55 + 0.55 * t;
    colors.set([v, v, v], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export function createTrees(density: number): THREE.Group {
  const rand = mulberry32(777);
  const group = new THREE.Group();
  group.name = "trees";
  const conifers: InstanceSpec[] = [];
  const broad: InstanceSpec[] = [];
  const n = Math.round(760 * Math.max(0.5, density));
  let guard = 0;
  while (conifers.length + broad.length < n && guard++ < n * 20) {
    // Near gorge rims (terrain) and distant hillsides (land), denser toward the start of the dive.
    const near = rand() < 0.45;
    const x = near ? (rand() > 0.5 ? -1 : 1) * (14 + rand() * 50) : (rand() - 0.5) * 700;
    const z = near ? -30 + rand() * 110 : -460 + rand() * 600;
    const ground = near ? groundHeight(x, z) : landHeight(x, z);
    if (ground < SURFACE_Y + 1.2) continue;
    if (!near && lakeDistance(x, z) > 2.4) continue;
    const s = (near ? 1 : 1.5) * (0.8 + rand() * 0.7);
    const spec: InstanceSpec = {
      position: new THREE.Vector3(x, ground - 0.3, z),
      rotation: new THREE.Euler((rand() - 0.5) * 0.08, rand() * Math.PI * 2, (rand() - 0.5) * 0.08),
      scale: new THREE.Vector3(s, s * (0.85 + rand() * 0.4), s),
      color: ["#3f6a2a", "#4d7a2e", "#5c8a33", "#35602a", "#6f9438", "#467030"][Math.floor(rand() * 6)],
    };
    (rand() < 0.3 ? conifers : broad).push(spec);
  }
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  group.add(buildInstanced(conifer(rand), mat, conifers, { name: "conifers" }));
  group.add(buildInstanced(broadleaf(rand), mat, broad, { name: "broadleaf" }));
  group.traverse((o) => {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });
  return group;
}
