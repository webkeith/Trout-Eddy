import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32 } from "../math";

export type Rand = () => number;

export interface InstanceSpec {
  position: THREE.Vector3;
  rotation?: THREE.Euler;
  scale: THREE.Vector3 | number;
  color?: THREE.ColorRepresentation;
}

/** Build a single InstancedMesh (one draw call) from a list of placements. */
export function buildInstanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  specs: InstanceSpec[],
  opts: { name: string; phases?: boolean; seed?: number } = { name: "instanced" },
): THREE.InstancedMesh {
  const count = Math.max(1, specs.length);
  if (opts.phases) {
    const rand = mulberry32(opts.seed ?? 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) phases[i] = rand() * Math.PI * 2;
    geometry.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phases, 1));
  }
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = opts.name;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  specs.forEach((spec, i) => {
    q.setFromEuler(spec.rotation ?? new THREE.Euler());
    if (typeof spec.scale === "number") s.setScalar(spec.scale);
    else s.copy(spec.scale);
    m.compose(spec.position, q, s);
    mesh.setMatrixAt(i, m);
    if (spec.color !== undefined) mesh.setColorAt(i, c.set(spec.color));
  });
  if (specs.length === 0) {
    mesh.count = 0;
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Darken geometry towards its base with a vertex-colour gradient (fake occlusion). */
export function addHeightShade(geo: THREE.BufferGeometry, minY: number, maxY: number, low = 0.45, high = 1): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) - minY) / (maxY - minY), 0, 1);
    const v = low + (high - low) * Math.sqrt(t);
    colors[i * 3] = v;
    colors[i * 3 + 1] = v;
    colors[i * 3 + 2] = v;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function merge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  prepared.forEach((g) => {
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  });
  const merged = mergeGeometries(prepared, false);
  if (!merged) throw new Error("Geometry merge failed");
  geos.forEach((g) => g.dispose());
  prepared.forEach((g) => g.dispose());
  return merged;
}

/** Cylinder segment oriented from a to b. */
export function segment(a: THREE.Vector3, b: THREE.Vector3, rA: number, rB: number, radial = 5): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(rB, rA, len, radial, 1, false);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  return g;
}

export function displacedRock(rand: Rand, detail = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const k1 = rand() * 10;
  const k2 = rand() * 10;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = 1 + Math.sin(v.x * 2.3 + k1) * 0.14 + Math.sin(v.z * 3.1 + v.y * 1.7 + k2) * 0.12;
    v.multiplyScalar(n);
    if (v.y < -0.2) v.y = -0.2 + (v.y + 0.2) * 0.3;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
