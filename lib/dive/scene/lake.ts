import * as THREE from "three";
import { cameraLaneX } from "../camera";
import { mulberry32, valueNoise2 } from "../math";
import { SURFACE_Y } from "../timeline";
import { buildInstanced, type InstanceSpec, type Rand } from "./builders";
import { charaClump, lilyPad, milfoil, pondweed, reedStem, sunkenTree, tapeGrassTuft } from "./flora";
import { underwaterLambert } from "./materials";
import { groundHeight } from "./terrain";

interface Area {
  x: [number, number];
  z: [number, number];
}

function scatter(rand: Rand, n: number, area: Area, accept: (x: number, z: number) => boolean = () => true) {
  const out: Array<{ x: number; z: number }> = [];
  let guard = 0;
  while (out.length < n && guard++ < n * 40) {
    const x = area.x[0] + rand() * (area.x[1] - area.x[0]);
    const z = area.z[0] + rand() * (area.z[1] - area.z[0]);
    if (accept(x, z)) out.push({ x, z });
  }
  return out;
}

/** Clustered scatter: plants and stones grow in patches, not evenly. */
function clumps(rand: Rand, centres: number, perClump: number, spread: number, area: Area, accept: (x: number, z: number) => boolean) {
  const out: Array<{ x: number; z: number }> = [];
  for (const c of scatter(rand, centres, area, accept)) {
    for (let i = 0; i < perClump; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * spread;
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      if (accept(x, z)) out.push({ x, z });
    }
  }
  return out;
}

const laneClear = (width: number) => (x: number, z: number) => Math.abs(x - cameraLaneX(z)) > width;
const depthAt = (x: number, z: number) => SURFACE_Y - groundHeight(x, z);
const inWater = (min: number, max = 99) => (x: number, z: number) => {
  const d = depthAt(x, z);
  return d > min && d < max;
};

export interface LakeScenery {
  shoreline: THREE.Group;
  lakebed: THREE.Group;
}

export function createLakeScenery(density: number): LakeScenery {
  const rand = mulberry32(31);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const ground = (x: number, z: number, sink = 0.05) => new THREE.Vector3(x, groundHeight(x, z) - sink, z);
  const n = (v: number) => Math.max(1, Math.round(v * density));

  const shoreline = new THREE.Group();
  shoreline.name = "shoreline";
  const lakebed = new THREE.Group();
  lakebed.name = "lakebed";

  const plantMat = (amount: number, speed: number, side: THREE.Side = THREE.DoubleSide) =>
    underwaterLambert({ vertexColors: true, side }, { causticBoost: 0.5, sway: { amount, speed, height: 1 } });
  const woodMat = underwaterLambert({ color: "#6a5440", vertexColors: true }, { causticBoost: 0.7, growth: 0.45, growthColor: "#5d6538", mottle: 0.6 });

  const shoreArea: Area = { x: [-22, 24], z: [-16, 56] };
  const nearBank = (x: number) => x < -6 || x > 16;
  // Plants sit in small pockets, leaving most of the stone bed open.
  const pocket = (x: number, z: number) => valueNoise2(x * 0.11 + 9, z * 0.11 - 4) > 0.6;

  // ——— Shoreline: a few reed stands at the bank edges only ———
  const reedSpots = clumps(rand, n(7), 9, 1.2, { x: [-16, 26], z: [4, 58] }, (x, z) => nearBank(x) && inWater(0.2, 1.8)(x, z) && laneClear(7)(x, z));
  shoreline.add(
    buildInstanced(
      reedStem(),
      plantMat(0.04, 0.6),
      reedSpots.map(({ x, z }) => ({
        position: ground(x, z, 0.1),
        rotation: new THREE.Euler((rand() - 0.5) * 0.15, rand() * Math.PI, (rand() - 0.5) * 0.15),
        scale: new THREE.Vector3(0.8, depthAt(x, z) + 0.3 + rand() * 0.8, 0.8),
        color: pick(["#8a9448", "#76843c", "#9aa055", "#a7a05a"]),
      })),
      { name: "reeds", phases: true, seed: 1 },
    ),
  );

  // A couple of small lily-pad patches tucked against the banks.
  const padSpots = clumps(rand, n(4), 5, 1.2, { x: [-15, 24], z: [8, 52] }, (x, z) => nearBank(x) && inWater(0.6, 3.5)(x, z));
  shoreline.add(
    buildInstanced(
      lilyPad(),
      underwaterLambert({ vertexColors: true, side: THREE.DoubleSide }, { caustics: false }),
      padSpots.map(({ x, z }) => ({
        position: new THREE.Vector3(x, SURFACE_Y + 0.01, z),
        rotation: new THREE.Euler(0, rand() * Math.PI * 2, 0),
        scale: 0.28 + rand() * 0.22,
        color: pick(["#5a7a33", "#6b8a3a", "#4f6d2e"]),
      })),
      { name: "lily-pads" },
    ),
  );

  // Varied low plants between rocks: two tape-grass forms, quillwort-like rosettes, milfoil and pondweed.
  const lowPlant = (geo: THREE.BufferGeometry, count: number, per: number, spread: number, h: [number, number], w: number, colors: string[], sway: number, name: string, seed: number, area = shoreArea) => {
    const specs: InstanceSpec[] = clumps(rand, n(count), per, spread, area, (x, z) => inWater(0.8, 40)(x, z) && pocket(x, z) && laneClear(1.2)(x, z)).map(({ x, z }) => ({
      position: ground(x, z, 0.05),
      rotation: new THREE.Euler((rand() - 0.5) * 0.2, rand() * Math.PI * 2, (rand() - 0.5) * 0.2),
      scale: new THREE.Vector3(w * (0.8 + rand() * 0.4), h[0] + rand() * (h[1] - h[0]), w * (0.8 + rand() * 0.4)),
      color: pick(colors),
    }));
    shoreline.add(buildInstanced(geo, plantMat(sway, 0.7), specs, { name, phases: true, seed }));
  };
  lowPlant(tapeGrassTuft(rand), 14, 3, 0.9, [0.35, 0.8], 0.8, ["#7aa040", "#6c9238", "#8aac4c"], 0.1, "tape-grass-a", 4);
  lowPlant(tapeGrassTuft(rand), 10, 3, 0.8, [0.5, 1.0], 0.6, ["#5f8a35", "#83a04a", "#94a34f"], 0.1, "tape-grass-b", 5);
  lowPlant(tapeGrassTuft(rand), 18, 4, 1.1, [0.12, 0.22], 0.45, ["#a3ae54", "#8d9f45", "#b2b462"], 0.02, "rosettes", 6);
  lowPlant(milfoil(rand), 7, 3, 0.9, [0.6, 1.5], 1.1, ["#5f8836", "#4f7a30", "#6d9440"], 0.12, "milfoil", 7, { x: [-26, 26], z: [-26, 30] });
  lowPlant(pondweed(rand), 7, 3, 0.8, [0.5, 1.2], 1.4, ["#7d9038", "#8d7f3a", "#6c8a34", "#93803f"], 0.09, "pondweed", 8, { x: [-26, 26], z: [-26, 30] });

  // A fallen tree lying down the drop-off — the first piece of structure trout use.
  const dropTree = new THREE.Mesh(sunkenTree(rand), woodMat);
  const tx = 9;
  const tz = -28;
  dropTree.position.set(tx, groundHeight(tx, tz) + 0.35, tz);
  dropTree.rotation.set(-0.55, 0.35, 0.08);
  shoreline.add(dropTree);

  // ——— Lakebed: sunken timber and sparse low vegetation among the stones ———
  const bedArea: Area = { x: [-30, 30], z: [-224, -132] };
  const logs: Array<[number, number, number]> = [
    [-4.5, -164, 0.5],
    [6, -176, -0.9],
    [-6.5, -193, 2.1],
    [4.5, -203, 1.3],
    [12, -158, 0.2],
  ];
  const logGeos = [sunkenTree(rand), sunkenTree(rand)];
  logs.forEach(([x, z, yaw], i) => {
    const log = new THREE.Mesh(logGeos[i % 2], woodMat);
    log.position.set(x, groundHeight(x, z) + 0.3, z);
    log.rotation.set((rand() - 0.5) * 0.12, yaw, (rand() - 0.5) * 0.1);
    lakebed.add(log);
  });

  const charaSpecs: InstanceSpec[] = clumps(rand, n(10), 4, 1.6, bedArea, (x, z) => pocket(x, z) && laneClear(0.8)(x, z)).map(({ x, z }) => ({
    position: ground(x, z),
    rotation: new THREE.Euler(0, rand() * Math.PI * 2, 0),
    scale: 0.6 + rand() * 0.9,
    color: pick(["#6a8a52", "#5c7a4a", "#7a9258"]),
  }));
  lakebed.add(
    buildInstanced(charaClump(rand), underwaterLambert({ vertexColors: true }, { causticBoost: 0.3, sway: { amount: 0.03, speed: 0.4, height: 0.5 } }), charaSpecs, {
      name: "chara",
      phases: true,
      seed: 9,
    }),
  );

  [shoreline, lakebed].forEach((g) =>
    g.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    }),
  );

  return { shoreline, lakebed };
}
