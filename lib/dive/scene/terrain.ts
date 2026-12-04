import * as THREE from "three";
import { fbm2, smoothstep, valueNoise2 } from "../math";
import { underwaterLambert } from "./materials";

/**
 * Lake bathymetry along the dive (z axis):
 * a sunlit shelf by the shore, a drop-off into the open basin, and a deep rocky lakebed.
 */
function baseFloor(z: number): number {
  const shelf = 6.6 + (z - 30) * 0.03;
  const basin = -28;
  const drop = smoothstep(-16, -54, z);
  const deepRise = smoothstep(-140, -170, z) * 1.5;
  return shelf + (basin - shelf) * drop + deepRise;
}

/** Height of the lake floor at world (x, z). Every placement uses this so objects sit on the bottom. */
export function groundHeight(x: number, z: number): number {
  const base = baseFloor(z);
  const shallow = 1 - smoothstep(-10, -40, z);
  const rolling = (fbm2(x * 0.04, z * 0.04, 4) - 0.5) * (1.6 + (1 - shallow) * 3.5);
  const hummocks = (fbm2(x * 0.16 + 3, z * 0.16 - 2, 3) - 0.5) * 0.9;
  const detail = (valueNoise2(x * 0.45, z * 0.45) - 0.5) * 0.3;

  // Gorge banks: the shelf climbs steeply out of the water on both sides.
  const rugged = fbm2(x * 0.07, z * 0.07 + 7, 3);
  const bank =
    shallow * smoothstep(-9, -24, x) * (14 + rugged * 8) +
    shallow * smoothstep(19, 34, x) * (12 + rugged * 8) * (1 - smoothstep(-6, -22, z));
  // Gentle bowl walls framing the basin on both sides.
  const side = Math.abs(x);
  const bowl = smoothstep(38, 90, side) * (16 + fbm2(x * 0.02 + 5, z * 0.02, 3) * 20) * (1 - shallow * 0.6);
  return base + rolling + hummocks + detail + bank + bowl;
}

export function createTerrain({ segments }: { segments: number }): THREE.Mesh {
  const width = 240;
  const length = 300;
  const geo = new THREE.PlaneGeometry(width, length, Math.round(segments * 0.75), segments);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -95);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const light = new THREE.Color("#968e7c");
  const mid = new THREE.Color("#857f70");
  const deep = new THREE.Color("#5e6158");
  const earth = new THREE.Color("#4b4840");
  const moss = new THREE.Color("#4f6a2c");
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeight(x, z);
    pos.setY(i, y);
    const n = valueNoise2(x * 0.12, z * 0.12);
    tmp.copy(light).lerp(mid, n * 0.8);
    tmp.lerp(deep, smoothstep(2, -26, y) * 0.75);
    if (y > 12.3) tmp.copy(earth).lerp(moss, smoothstep(13, 16, y) * (0.5 + n * 0.5));
    tmp.multiplyScalar(0.9 + valueNoise2(x * 0.7, z * 0.7) * 0.2);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = underwaterLambert({ vertexColors: true }, { caustics: true, causticBoost: 0.85, gravel: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "lake-floor";
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}
