import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { cameraLaneX } from "../camera";
import { fbm2, fbm3, mulberry32, smoothstep, valueNoise2 } from "../math";
import { buildInstanced, type InstanceSpec, type Rand } from "./builders";
import { underwaterLambert } from "./materials";
import { groundHeight } from "./terrain";

/* ————————————————————————————————————————————————————————————————
 * Stone geometry. Every variant is a welded, smooth-shaded mesh so edges
 * read as soft, water-worn rock rather than low-poly facets.
 * ———————————————————————————————————————————————————————————————— */

function weldedSphere(detail: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  return mergeVertices(g, 1e-4);
}

/** Bakes subtle colour: darker crevices and undersides, lighter crowns, faint two-tone mottling. */
function bakeStoneColor(g: THREE.BufferGeometry, rand: Rand, minY: number, maxY: number): THREE.BufferGeometry {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const k = rand() * 50;
  const warm = new THREE.Color(1.04, 0.98, 0.9);
  const cool = new THREE.Color(0.94, 0.98, 1.02);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const h = THREE.MathUtils.clamp((y - minY) / (maxY - minY), 0, 1);
    const crevice = fbm3(x * 2.2 + k, y * 2.2, z * 2.2, 2);
    const shade = (0.58 + 0.42 * Math.sqrt(h)) * (0.8 + 0.35 * crevice);
    c.copy(warm).lerp(cool, fbm3(x * 0.9 - k, y * 0.9, z * 0.9, 2)).multiplyScalar(shade);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Rounded, river-worn stone: lumpy, slightly elongated and flattened. */
export function roundedStone(rand: Rand, detail: number): THREE.BufferGeometry {
  const g = weldedSphere(detail);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const k = rand() * 40;
  const flat = 0.55 + rand() * 0.35;
  const stretch = 1 + rand() * 0.5;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm3(v.x * 1.2 + k, v.y * 1.2, v.z * 1.2, 3);
    v.multiplyScalar(1 + (n - 0.5) * 0.42);
    v.x *= stretch;
    v.y *= v.y < 0 ? flat * 0.6 : flat;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return bakeStoneColor(g, rand, -0.3, flat);
}

/** Angular, broken rock: lumpy core sliced by random planes into blunt facets. */
export function angularRock(rand: Rand, detail: number, cuts = 7): THREE.BufferGeometry {
  const g = weldedSphere(detail);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const k = rand() * 40;
  const planes = Array.from({ length: cuts }, () => {
    const n = new THREE.Vector3(rand() - 0.5, (rand() - 0.25) * 1.2, rand() - 0.5).normalize();
    return { n, d: 0.5 + rand() * 0.32 };
  });
  const flat = 0.6 + rand() * 0.35;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(1 + (fbm3(v.x * 1.6 + k, v.y * 1.6, v.z * 1.6, 2) - 0.5) * 0.35);
    for (const p of planes) {
      const d = v.dot(p.n);
      if (d > p.d) v.addScaledVector(p.n, -(d - p.d) * 0.9);
    }
    v.multiplyScalar(1 + (fbm3(v.x * 6 + k, v.y * 6, v.z * 6, 2) - 0.5) * 0.05);
    v.y *= v.y < 0 ? 0.55 : flat;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return bakeStoneColor(g, rand, -0.4, flat);
}

/**
 * Layered, weathered rock shelf: stacked slabs stepping back as they rise.
 * Local: front face looks toward +x, base at y=0, roughly 8 (z) × 4 (x) × 6 (y).
 */
export function rockShelf(rand: Rand): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const layers = 6 + Math.floor(rand() * 5);
  let y = 0;
  let back = 0;
  for (let i = 0; i < layers; i++) {
    // Mostly thin beds with the odd thick one, like slabby sedimentary rock.
    const h = rand() < 0.25 ? 0.9 + rand() * 0.8 : 0.28 + rand() * 0.4;
    const blocks = 1 + Math.floor(rand() * 2);
    let z0 = -4.5 + rand();
    for (let b = 0; b < blocks; b++) {
      const w = (8.5 - i * 0.5) / blocks - 0.2 - rand() * 0.6;
      const d = 3.2 + rand() * 2.2;
      const slab = new THREE.BoxGeometry(d, h, w, 4, 1, 6);
      slab.deleteAttribute("normal");
      slab.deleteAttribute("uv");
      const welded = mergeVertices(slab, 1e-4);
      slab.dispose();
      welded.rotateZ((rand() - 0.5) * 0.05);
      welded.rotateX((rand() - 0.5) * 0.04);
      welded.translate(-back - d / 2 + 2 + (rand() - 0.5) * 1.1, y + h / 2, z0 + w / 2);
      parts.push(welded);
      z0 += w + 0.15 + rand() * 0.5;
    }
    y += h * (0.9 + rand() * 0.08);
    back += (rand() - 0.25) * 0.7;
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error("rock shelf merge failed");
  const g = mergeVertices(merged, 0.02);
  merged.dispose();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const k = rand() * 40;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const n = fbm3(px * 0.38 + k, py * 0.38, pz * 0.38, 3) - 0.5;
    const m = fbm3(px * 0.9 - k, py * 0.9, pz * 0.9, 3) - 0.5;
    const fine = fbm3(px * 2.6, py * 2.6 + k, pz * 2.6, 2) - 0.5;
    const strata = Math.sin(py * 4.2 + fbm3(px * 0.3, py * 0.2, pz * 0.3 + k, 2) * 5) * 0.09;
    pos.setXYZ(i, px + n * 1.1 + m * 0.45 + fine * 0.2 + strata, py + n * 0.22 + m * 0.1 + fine * 0.05, pz + n * 0.9 + m * 0.4 + fine * 0.18);
  }
  g.computeVertexNormals();
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const bands = [new THREE.Color(0.8, 0.78, 0.74), new THREE.Color(0.6, 0.57, 0.53), new THREE.Color(0.9, 0.82, 0.7), new THREE.Color(0.52, 0.53, 0.52), new THREE.Color(0.7, 0.62, 0.52)];
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    const band = bands[Math.abs(Math.floor(py * 3.4 + fbm3(pos.getX(i) * 0.2, 0, pos.getZ(i) * 0.2, 2) * 2)) % bands.length];
    const cr = 0.72 + 0.4 * fbm3(pos.getX(i) * 1.5 + k, py * 1.5, pos.getZ(i) * 1.5, 2);
    c.copy(band).multiplyScalar(cr);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

/* ————————————————————————————————————————————————————————————————
 * Placement
 * ———————————————————————————————————————————————————————————————— */

const STONE_COLORS = ["#7f9093", "#6f8488", "#b3a48c", "#9aa3a0", "#8b8a85", "#76777a", "#5c5e61", "#47494b", "#93785e", "#7d6652", "#ad9b80", "#a09078", "#7c7962", "#838a8e", "#9b9389", "#665e55"];

interface Zone {
  name: string;
  x: [number, number];
  z: [number, number];
  counts: { small: number; medium: number; angular: number; boulder: number };
  /** Fraction of cluster coverage: higher → fewer gaps. */
  coverage: number;
  boulderSize: [number, number];
  /** Heaps of large broken rock — structure trout hold beside. */
  piles: number;
}

export interface RockField {
  group: THREE.Group;
  update: (cameraZ: number) => void;
}

/** Stones are bucketed into slices along the route so only nearby slices are drawn. */
const CHUNK = 24;
const AHEAD = 66;
const BEHIND = 14;

export function createRockField(density: number): RockField {
  const rand = mulberry32(8080);
  const group = new THREE.Group();
  group.name = "rock-field";

  // Shared geometry variants and one stone material for every loose rock.
  const small = [roundedStone(rand, 0), roundedStone(rand, 0), angularRock(rand, 1, 5)];
  const medium = [roundedStone(rand, 1), roundedStone(rand, 1), roundedStone(rand, 1)];
  // Only the larger cobbles get the finer mesh.
  const mediumHi = [roundedStone(rand, 2), roundedStone(rand, 2)];
  const angular = [angularRock(rand, 2), angularRock(rand, 1, 8), angularRock(rand, 1, 6)];
  const big = [angularRock(rand, 2, 6), angularRock(rand, 2, 8)];
  const boulders = [angularRock(rand, 2, 5), roundedStone(rand, 2)];
  const stoneMat = underwaterLambert({ vertexColors: true }, { causticBoost: 1.3, mottle: 1, algae: 0.9 });

  const zones: Zone[] = [
    {
      name: "shore",
      x: [-24, 26],
      z: [-16, 58],
      counts: { small: 2600, medium: 3600, angular: 420, boulder: 34 },
      coverage: 0.72,
      boulderSize: [0.9, 2.1],
      piles: 2,
    },
    {
      name: "dropoff",
      x: [-30, 30],
      z: [-66, -16],
      counts: { small: 700, medium: 1300, angular: 380, boulder: 30 },
      coverage: 0.55,
      boulderSize: [1.2, 3],
      piles: 5,
    },
    {
      name: "basin",
      x: [-30, 30],
      z: [-138, -66],
      counts: { small: 250, medium: 700, angular: 160, boulder: 14 },
      coverage: 0.35,
      boulderSize: [1.4, 3.2],
      piles: 3,
    },
    {
      name: "lakebed",
      x: [-30, 30],
      z: [-246, -138],
      counts: { small: 2000, medium: 3200, angular: 380, boulder: 44 },
      coverage: 0.72,
      boulderSize: [1.2, 3.4],
      piles: 9,
    },
  ];

  const chunks: Array<{ group: THREE.Group; z0: number; z1: number }> = [];
  zones.forEach((zone, zi) => {
    const seed = zi * 13.7;
    // Clustered density field: stones gather in patches with gravel gaps between.
    const cluster = (x: number, z: number) => {
      const field = fbm2(x * 0.09 + seed, z * 0.09 - seed, 3);
      const fine = valueNoise2(x * 0.5 + seed, z * 0.5);
      return smoothstep(1 - zone.coverage - 0.15, 1 - zone.coverage + 0.25, field) * (0.7 + 0.3 * fine);
    };
    const place = (n: number, accept: (x: number, z: number) => boolean) => {
      const out: Array<{ x: number; z: number }> = [];
      let guard = 0;
      while (out.length < n && guard++ < n * 120) {
        const x = zone.x[0] + rand() * (zone.x[1] - zone.x[0]);
        const z = zone.z[0] + rand() * (zone.z[1] - zone.z[0]);
        // Bias toward the visitor's route so the foreground is richest.
        const toLane = Math.abs(x - cameraLaneX(z));
        // Packed almost solid along the route; thinning to patches further out, where the
        // cobble shader on the floor carries the look.
        const corridor = 1 - smoothstep(5, 15, toLane);
        const chance = Math.max(corridor * 0.95, cluster(x, z) * (1 - smoothstep(10, 26, toLane) * 0.75));
        if (rand() < chance && accept(x, z)) out.push({ x, z });
      }
      return out;
    };
    const color = () => {
      const a = new THREE.Color(STONE_COLORS[Math.floor(rand() * STONE_COLORS.length)]);
      const b = new THREE.Color(STONE_COLORS[Math.floor(rand() * STONE_COLORS.length)]);
      return a.lerp(b, rand() * 0.5).multiplyScalar(0.62 + rand() * 0.22);
    };
    const spec = (x: number, z: number, s: number, flat: number, tilt: number): InstanceSpec => ({
      position: new THREE.Vector3(x, groundHeight(x, z) - s * flat * 0.32, z),
      rotation: new THREE.Euler((rand() - 0.5) * tilt, rand() * Math.PI * 2, (rand() - 0.5) * tilt),
      scale: new THREE.Vector3(s * (0.8 + rand() * 0.45), s * (0.75 + rand() * 0.5), s * (0.8 + rand() * 0.45)),
      color: color(),
    });
    const sized = (min: number, max: number, power: number) => min * Math.pow(max / min, Math.pow(rand(), power));
    const above = (x: number, z: number) => groundHeight(x, z) < 12.4;
    const laneClear = (w: number) => (x: number, z: number) => Math.abs(x - cameraLaneX(z)) > w;
    // Stone counts fall faster than density so low-tier devices get a much lighter bed.
    const n = (v: number) => Math.round(v * Math.pow(density, 1.5));

    // Every geometry variant collects placements in a bucket → one InstancedMesh per variant.
    const buckets = new Map<string, { geo: THREE.BufferGeometry; chunk: number; specs: InstanceSpec[] }>();
    const geoId = new Map<THREE.BufferGeometry, number>();
    const put = (geo: THREE.BufferGeometry, sp: InstanceSpec) => {
      if (!geoId.has(geo)) geoId.set(geo, geoId.size);
      const chunk = Math.floor((sp.position.z - zone.z[0]) / CHUNK);
      const key = `${geoId.get(geo)}:${chunk}`;
      const b = buckets.get(key) ?? { geo, chunk, specs: [] };
      b.specs.push(sp);
      buckets.set(key, b);
    };
    const pickGeo = (geos: THREE.BufferGeometry[], size: number, i: number) =>
      geos === medium && size > 0.5 ? mediumHi[i % mediumHi.length] : geos[i % geos.length];
    const addSet = (geos: THREE.BufferGeometry[], count: number, size: [number, number], power: number, tilt: number, accept: (x: number, z: number) => boolean) => {
      place(count, accept).forEach(({ x, z }, i) => {
        const sz = sized(size[0], size[1], power);
        put(pickGeo(geos, sz, i), spec(x, z, sz, 1, tilt));
      });
    };

    addSet(small, n(zone.counts.small), [0.1, 0.26], 1.6, 0.6, above);
    addSet(medium, n(zone.counts.medium * 0.7), [0.26, 0.85], 1.5, 0.3, above);
    addSet(angular, n(zone.counts.angular), [0.3, 1.2], 1.6, 0.5, above);
    addSet(boulders, Math.max(4, n(zone.counts.boulder)), zone.boulderSize, 1.5, 0.25, (x, z) => above(x, z) && laneClear(3)(x, z));

    // Packed cobble patches: stones of mixed size jostled together, some leaning on each other.
    for (const c of place(zone.piles, (x, z) => above(x, z) && laneClear(3.5)(x, z))) {
      const rocks = 3 + Math.floor(rand() * 4);
      for (let i = 0; i < rocks; i++) {
        const a = rand() * Math.PI * 2;
        const r = rand() * 2.2;
        const size = 1.1 + rand() * 1.6;
        const sp = spec(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, size, 1, 0.7);
        sp.position.y += i > 2 ? size * 0.5 : 0;
        put(big[i % big.length], sp);
      }
    }

    const patchCount = n(zone.counts.medium / 30);
    for (const c of place(patchCount, above)) {
      const radius = 0.8 + rand() * 1.8;
      const stones = 6 + Math.floor(rand() * 9);
      for (let i = 0; i < stones; i++) {
        const a = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * radius;
        const x = c.x + Math.cos(a) * r;
        const z = c.z + Math.sin(a) * r;
        if (!above(x, z)) continue;
        const roll = rand();
        const geos = roll < 0.55 ? medium : roll < 0.8 ? small : angular.slice(1);
        const size = roll < 0.55 ? sized(0.18, 0.62, 1.4) : roll < 0.8 ? sized(0.08, 0.22, 1.5) : sized(0.25, 0.7, 1.5);
        const sp = spec(x, z, size, 1, 0.5);
        sp.position.y += (1 - r / radius) * size * 0.25;
        put(pickGeo(geos, size, Math.floor(rand() * 6)), sp);
      }
    }

    const byChunk = new Map<number, THREE.Group>();
    buckets.forEach(({ geo, chunk, specs }) => {
      let g = byChunk.get(chunk);
      if (!g) {
        g = new THREE.Group();
        g.name = `rocks-${zone.name}-${chunk}`;
        byChunk.set(chunk, g);
        const z0 = zone.z[0] + chunk * CHUNK;
        chunks.push({ group: g, z0: z0 - 3, z1: z0 + CHUNK + 3 });
        group.add(g);
      }
      g.add(buildInstanced(geo, stoneMat, specs, { name: `${g.name}-${geoId.get(geo)}` }));
    });
  });

  group.traverse((o) => {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });

  return {
    group,
    update(cameraZ) {
      for (const c of chunks) c.group.visible = c.z1 > cameraZ - AHEAD && c.z0 < cameraZ + BEHIND;
    },
  };
}

/* ————————————————————————————————————————————————————————————————
 * Banks and ledges: layered rock faces framing the shallows like a gorge,
 * a submerged lip along the drop-off, and outcrops on the deep lakebed.
 * ———————————————————————————————————————————————————————————————— */

export interface RockBanks {
  /** Gorge walls and ledges around the shallows. */
  group: THREE.Group;
  /** Deep outcrops on the lakebed. */
  outcrops: THREE.Group;
}

export function createRockBanks(density: number): RockBanks {
  const rand = mulberry32(5150);
  const group = new THREE.Group();
  group.name = "rock-banks";
  const shelves = [rockShelf(rand), rockShelf(rand), rockShelf(rand)];
  const mat = underwaterLambert({ color: "#6a655d", vertexColors: true }, { causticBoost: 1.1, growth: 0.5, growthColor: "#66722a", mottle: 0.9 });
  const specs: InstanceSpec[][] = shelves.map(() => []);
  const deepSpecs: InstanceSpec[][] = shelves.map(() => []);
  let k = 0;
  let target = specs;
  const push = (x: number, z: number, yaw: number, s: [number, number, number], sink: number) => {
    target[k++ % shelves.length].push({
      position: new THREE.Vector3(x, groundHeight(x, z) - sink, z),
      rotation: new THREE.Euler((rand() - 0.5) * 0.08, yaw, (rand() - 0.5) * 0.08),
      scale: new THREE.Vector3(...s),
    });
  };

  // Left bank: tall, stepped faces rising out of the water.
  for (let z = 62; z > -24; z -= 5 + rand() * 2.5) {
    const x = -11.5 - rand() * 3 - Math.max(0, z - 30) * 0.05;
    const tall = 1.1 + rand() * 0.9;
    push(x, z, (rand() - 0.5) * 0.4, [1 + rand() * 0.4, tall, 0.9 + rand() * 0.4], 1.2);
    if (rand() > 0.7) push(x - 4 - rand() * 3, z + (rand() - 0.5) * 3, (rand() - 0.5) * 0.6, [1.2, tall * 1.3, 1], 0.5);
  }
  // Right bank: the far wall of the gorge.
  for (let z = 62; z > -14; z -= 5.5 + rand() * 2.5) {
    const x = 23 + rand() * 3;
    const tall = 1.2 + rand() * 1;
    push(x, z, Math.PI + (rand() - 0.5) * 0.4, [1.1 + rand() * 0.4, tall, 0.9 + rand() * 0.4], 1.2);
    if (rand() > 0.7) push(x + 5 + rand() * 3, z + (rand() - 0.5) * 3, Math.PI + (rand() - 0.5) * 0.6, [1.2, tall * 1.25, 1], 0.5);
  }
  // Submerged shelf along the drop-off lip.
  for (let i = 0; i < Math.round(5 * Math.max(0.6, density)); i++) {
    const x = (rand() > 0.5 ? 1 : -1) * (14 + rand() * 12);
    const z = -14 - rand() * 12;
    push(x, z, -Math.PI / 2 + (rand() - 0.5) * 0.6, [0.8 + rand() * 0.5, 0.35 + rand() * 0.3, 0.7 + rand() * 0.4], 0.4);
  }
  // Low, moss-topped ledges stepping into the pool on either side of the route.
  for (const [z, side] of [[27, -1], [20, 1], [8, -1], [-2, 1], [-12, -1]] as const) {
    const x = cameraLaneX(z) + side * (8.5 + rand() * 2);
    push(x, z, (side < 0 ? 0 : Math.PI) + (rand() - 0.5) * 0.5, [1 + rand() * 0.3, 0.4 + rand() * 0.2, 0.9 + rand() * 0.5], 0.5);
  }
  target = deepSpecs;
  for (const [z, side] of [[-158, -1], [-176, 1], [-197, -1], [-214, 1]] as const) {
    const x = cameraLaneX(z) + side * (10 + rand() * 3);
    push(x, z, (side < 0 ? 0 : Math.PI) + (rand() - 0.5) * 0.5, [1.1, 0.4 + rand() * 0.25, 1 + rand() * 0.4], 0.6);
  }

  const outcrops = new THREE.Group();
  outcrops.name = "rock-outcrops";
  shelves.forEach((geo, i) => {
    if (specs[i].length) group.add(buildInstanced(geo, mat, specs[i], { name: `rock-shelf-${i}` }));
    if (deepSpecs[i].length) outcrops.add(buildInstanced(geo, mat, deepSpecs[i], { name: `rock-outcrop-${i}` }));
  });
  [group, outcrops].forEach((g) =>
    g.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    }),
  );
  return { group, outcrops };
}
