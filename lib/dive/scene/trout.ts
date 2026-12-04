import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { TroutSpecies } from "@/lib/content";
import { clamp, damp, mulberry32 } from "../math";
import type { TroutEntry } from "../roster";
import { SURFACE_Y } from "../timeline";
import { groundHeight } from "./terrain";
import { troutTextures } from "./troutTextures";

/* ————————————————————————————————————————————————————————————————
 * Geometry. Local space: +z is the snout, -z the tail, +y the back.
 * Body length is ~1 unit before per-species stretch.
 * ———————————————————————————————————————————————————————————————— */

interface Shape {
  depth: number;
  girth: number;
  fork: number;
  stretch: number;
  head: number;
}

const SHAPES: Record<TroutSpecies, Shape> = {
  brook: { depth: 1.06, girth: 1, fork: 0.012, stretch: 1, head: 1.04 },
  brown: { depth: 1.04, girth: 1.06, fork: 0.008, stretch: 1, head: 1.02 },
  rainbow: { depth: 1, girth: 0.96, fork: 0.016, stretch: 1, head: 0.98 },
  lake: { depth: 1.14, girth: 1.02, fork: 0.05, stretch: 1.2, head: 1.08 },
};

const Z_PED = -0.36;
const Z_SNOUT = 0.5;

function profile(s: number, shape: Shape): { h: number; w: number; cy: number } {
  const hMax = 0.1 * shape.depth;
  const peak = 0.6;
  let h: number;
  if (s < peak) {
    const t = Math.sin((s / peak) * Math.PI * 0.5);
    h = 0.034 + (hMax - 0.034) * Math.pow(t, 1.25);
  } else {
    const t = (s - peak) / (1 - peak);
    h = hMax * Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.4 / shape.head)));
  }
  const wRatio = 0.52 + 0.18 * Math.max(0, (s - 0.55) / 0.45);
  return { h, w: h * wRatio * shape.girth, cy: -0.012 * Math.max(0, (s - 0.75) / 0.25) };
}

const sAt = (z: number) => (z - Z_PED) / (Z_SNOUT - Z_PED);
const zAt = (s: number) => Z_PED + s * (Z_SNOUT - Z_PED);

function bodyGeometry(shape: Shape): THREE.BufferGeometry {
  const rings = 44;
  const around = 22;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const s = Math.min(0.997, i / rings);
    const { h, w, cy } = profile(s, shape);
    const z = zAt(s);
    for (let j = 0; j <= around; j++) {
      const th = (j / around) * Math.PI * 2;
      const c = Math.cos(th);
      const vy = c > 0 ? c * h * 0.96 : c * h * 1.04;
      pos.push(Math.sin(th) * w, vy + cy, z);
      uv.push(s, 1 - j / around);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j;
      const b = a + around + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Builds a fin from a 2D outline drawn in (z, y), lying in the fish's mid-plane. */
function fin(points: Array<[number, number]>, smooth = true): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const pts = points.map(([z, y]) => new THREE.Vector2(z, y));
  if (smooth) {
    shape.moveTo(pts[0].x, pts[0].y);
    shape.splineThru(pts.slice(1).concat([pts[0]]));
  } else {
    shape.setFromPoints(pts);
  }
  const g = new THREE.ShapeGeometry(shape, 6);
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const p = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, (p.getX(i) - bb.min.x) / (bb.max.x - bb.min.x || 1), (p.getY(i) - bb.min.y) / (bb.max.y - bb.min.y || 1));
  }
  g.rotateY(-Math.PI / 2);
  return g;
}

function topY(z: number, shape: Shape) {
  const { h, cy } = profile(sAt(z), shape);
  return cy + h * 0.96;
}
function bottomY(z: number, shape: Shape) {
  const { h, cy } = profile(sAt(z), shape);
  return cy - h * 1.04;
}

function troutGeometry(species: TroutSpecies): THREE.BufferGeometry {
  const sh = SHAPES[species];
  const body = bodyGeometry(sh);

  // Caudal fin: broad, shallow fork (deeper for lake trout).
  const tipZ = -0.55;
  const caudal = fin(
    [
      [Z_PED + 0.02, 0.03],
      [-0.47, 0.075],
      [tipZ, 0.118],
      [tipZ + 0.035 + sh.fork, 0.03],
      [tipZ + 0.04 + sh.fork, 0],
      [tipZ + 0.035 + sh.fork, -0.03],
      [tipZ, -0.118],
      [-0.47, -0.075],
      [Z_PED + 0.02, -0.03],
    ],
    false,
  );
  // Soft dorsal fin at mid-body.
  const d0 = 0.03;
  const d1 = 0.16;
  const dorsal = fin([
    [d1, topY(d1, sh) - 0.006],
    [0.1, topY(0.1, sh) + 0.06],
    [0.03, topY(0.03, sh) + 0.085],
    [0.0, topY(0.0, sh) + 0.055],
    [d0, topY(d0, sh) - 0.006],
  ]);
  // Small adipose fin between the dorsal and the tail — a trout signature.
  const adipose = fin([
    [-0.17, topY(-0.17, sh) - 0.004],
    [-0.19, topY(-0.19, sh) + 0.026],
    [-0.235, topY(-0.235, sh) + 0.02],
    [-0.24, topY(-0.24, sh) - 0.004],
  ]);
  const anal = fin([
    [-0.08, bottomY(-0.08, sh) + 0.006],
    [-0.12, bottomY(-0.12, sh) - 0.06],
    [-0.18, bottomY(-0.18, sh) - 0.05],
    [-0.19, bottomY(-0.19, sh) + 0.006],
  ]);
  const paired = (z0: number, z1: number, drop: number, yAt: number, splay: number, side: 1 | -1) => {
    const g = fin([
      [z0, 0.004],
      [z0 - 0.03, -drop * 0.7],
      [z1 - 0.02, -drop],
      [z1, 0],
    ]);
    g.rotateZ(side * splay);
    g.translate(0, yAt, 0);
    return g;
  };
  const pelvicY = bottomY(0.06, sh) + 0.012;
  const pectoralY = bottomY(0.33, sh) + 0.03;
  const lowerFins = [
    anal,
    paired(0.09, 0.02, 0.05, pelvicY, 0.5, 1),
    paired(0.09, 0.02, 0.05, pelvicY, 0.5, -1),
    paired(0.35, 0.25, 0.055, pectoralY, 1.0, 1),
    paired(0.35, 0.25, 0.055, pectoralY, 1.0, -1),
  ];
  // Paired fins sit just outside the body wall.
  lowerFins[3].translate(profile(sAt(0.33), sh).w * 0.75, 0, 0);
  lowerFins[4].translate(-profile(sAt(0.33), sh).w * 0.75, 0, 0);

  const eyes: THREE.BufferGeometry[] = [];
  const eyeZ = 0.415;
  const ep = profile(sAt(eyeZ), sh);
  for (const side of [1, -1]) {
    const e = new THREE.SphereGeometry(0.017, 10, 8);
    e.scale(0.55, 1, 1);
    e.translate(side * ep.w * 0.86, ep.cy + ep.h * 0.32, eyeZ);
    eyes.push(e);
  }

  const upper = mergeGeometries([caudal, dorsal, adipose]);
  const lower = mergeGeometries(lowerFins);
  const eyeGeo = mergeGeometries(eyes);
  if (!upper || !lower || !eyeGeo) throw new Error("Trout fin merge failed");
  const merged = mergeGeometries([body, upper, lower, eyeGeo], true);
  if (!merged) throw new Error("Trout merge failed");
  merged.scale(1, 1, sh.stretch);
  merged.computeBoundingSphere();
  return merged;
}

const geometryCache = new Map<TroutSpecies, THREE.BufferGeometry>();
function geometryFor(species: TroutSpecies) {
  let g = geometryCache.get(species);
  if (!g) {
    g = troutGeometry(species);
    geometryCache.set(species, g);
  }
  return g;
}

/* ————————————————————————————————————————————————————————————————
 * Materials: a gentle travelling body wave, stronger toward the tail.
 * ———————————————————————————————————————————————————————————————— */

interface SwimUniforms {
  uSwimTime: { value: number };
  uSwimAmp: { value: number };
  uSwimFreq: { value: number };
  uSwimPhase: { value: number };
  uStretch: { value: number };
}

function swimMaterial(params: THREE.MeshStandardMaterialParameters, u: SwimUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial(params);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uSwimTime; uniform float uSwimAmp; uniform float uSwimFreq; uniform float uSwimPhase; uniform float uStretch;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
float tz = transformed.z / uStretch;
float tailW = 0.1 + 0.9 * smoothstep(0.28, -0.56, tz);
float wave = sin(uSwimTime * uSwimFreq - tz * 6.5 + uSwimPhase);
transformed.x += wave * uSwimAmp * tailW;
transformed.x += sin(uSwimTime * uSwimFreq * 0.5 + uSwimPhase) * uSwimAmp * 0.15 * smoothstep(0.1, 0.5, tz);`,
      );
  };
  m.customProgramCacheKey = () => "trout-swim";
  return m;
}

/* ————————————————————————————————————————————————————————————————
 * Behaviour
 * ———————————————————————————————————————————————————————————————— */

export interface TroutHandle {
  readonly id: string;
  readonly species: TroutSpecies;
  readonly scale: number;
  /** Body length in metres (snout to tail tip). */
  readonly length: number;
  readonly object: THREE.Mesh;
  /** 0 = absent, 1 = fully in the scene. */
  presence: number;
}

interface Wander {
  local: THREE.Vector3;
  way: THREE.Vector3;
  yaw: number;
  speed: number;
  pitch: number;
  state: "cruise" | "hold";
  timer: number;
  /** Speed multiplier for the current leg, re-rolled at every waypoint. */
  gain: number;
  rand: () => number;
}

interface Trout extends TroutHandle {
  entry: TroutEntry;
  materials: THREE.MeshStandardMaterial[];
  uniforms: SwimUniforms;
  phase: number;
  u: number;
  anchor: THREE.Vector3;
  wander?: Wander;
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  target: THREE.Vector3;
  quat: THREE.Quaternion;
  avoid: THREE.Vector3;
  centre: THREE.Vector3;
  swimTime: number;
  amp: number;
  slow: number;
  initialised: boolean;
}

export interface TroutSystem {
  group: THREE.Group;
  fish: TroutHandle[];
  setSelected: (id: string | null) => void;
  update: (args: { time: number; dt: number; camera: THREE.PerspectiveCamera; motion: number; activeSpecies: TroutSpecies | null }) => void;
}

function loopCurve(anchor: THREE.Vector3, radius: [number, number, number], seed: number): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wob = 0.8 + 0.4 * Math.sin(seed * 3.1 + i * 1.7);
    pts.push(
      new THREE.Vector3(
        anchor.x + Math.cos(a) * radius[0] * wob,
        anchor.y + Math.sin(a * 2 + seed) * radius[1],
        anchor.z + Math.sin(a) * radius[2] * wob,
      ),
    );
  }
  return new THREE.CatmullRomCurve3(pts, true, "centripetal");
}

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Camera z-range in which the shoreline and lakebed residents are in the scene. */
const SHORELINE_UNTIL_Z = -22;
const LAKEBED_FROM_Z = -104;

export function createTroutSystem(roster: TroutEntry[]): TroutSystem {
  const group = new THREE.Group();
  group.name = "trout";
  let selected: string | null = null;

  const fish: Trout[] = roster.map((entry, i) => {
    const tex = troutTextures(entry.species);
    const shape = SHAPES[entry.species];
    const uniforms: SwimUniforms = {
      uSwimTime: { value: 0 },
      uSwimAmp: { value: 0.04 },
      uSwimFreq: { value: 7 },
      uSwimPhase: { value: i * 1.7 },
      uStretch: { value: shape.stretch },
    };
    const sheen = entry.species === "rainbow" ? { roughness: 0.38, metalness: 0.22 } : { roughness: 0.55, metalness: 0.06 };
    const materials = [
      swimMaterial({ map: tex.body, ...sheen }, uniforms),
      swimMaterial({ map: tex.upperFin, roughness: 0.7, metalness: 0, side: THREE.DoubleSide }, uniforms),
      swimMaterial({ map: tex.lowerFin, roughness: 0.7, metalness: 0, side: THREE.DoubleSide }, uniforms),
      swimMaterial({ color: "#14110d", roughness: 0.15, metalness: 0.1 }, uniforms),
    ];
    const mesh = new THREE.Mesh(geometryFor(entry.species), materials);
    mesh.name = `${entry.species}-trout`;
    mesh.scale.setScalar(entry.scale);
    mesh.visible = false;
    group.add(mesh);

    const b = entry.behaviour;
    const anchor = new THREE.Vector3();
    let wander: Wander | undefined;
    {
      if (b.kind === "roam") anchor.set(b.x, b.y ?? groundHeight(b.x, b.z) + (b.lift ?? 2), b.z);
      const rand = mulberry32(977 + i * 131);
      const [hx, hy, hz] = b.extent;
      wander = {
        local: new THREE.Vector3((rand() - 0.5) * 2 * hx, (rand() - 0.5) * 2 * hy, (rand() - 0.5) * 2 * hz),
        way: new THREE.Vector3((rand() - 0.5) * 2 * hx, (rand() - 0.5) * 2 * hy, (rand() - 0.5) * 2 * hz),
        yaw: rand() * Math.PI * 2,
        speed: b.speed * 0.6,
        pitch: 0,
        state: rand() < 0.25 ? "hold" : "cruise",
        timer: 1 + rand() * 3,
        gain: 0.7 + rand() * 0.6,
        rand,
      };
    }

    return {
      id: entry.id,
      species: entry.species,
      scale: entry.scale,
      length: 1.05 * shape.stretch * entry.scale,
      object: mesh,
      presence: 0,
      entry,
      materials,
      uniforms,
      phase: i * 2.13,
      u: (i * 0.37) % 1,
      anchor,
      wander,
      pos: new THREE.Vector3(),
      prev: new THREE.Vector3(),
      target: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      avoid: new THREE.Vector3(),
      centre: new THREE.Vector3(),
      swimTime: i,
      amp: 0.04,
      slow: 1,
      initialised: false,
    };
  });

  const fwd = new THREE.Vector3();
  const look = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const away = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const origin = new THREE.Vector3();

  /**
   * Picks where a wandering fish heads next: a random point anywhere in its box, at a random
   * depth and pace. Now and then a staged fish swims out of frame before coming back.
   */
  const nextWaypoint = (w: Wander, extent: [number, number, number], allowExit: boolean) => {
    const [hx, hy, hz] = extent;
    const r = w.rand;
    for (let tries = 0; tries < 4; tries++) {
      w.way.set((r() * 2 - 1) * hx, (r() * 2 - 1) * hy, (r() * 2 - 1) * hz);
      if (w.way.distanceTo(w.local) > Math.min(1.2, hx * 0.6)) break;
    }
    if (allowExit && r() < 0.12) w.way.x = hx + 3;
    w.gain = 0.55 + r() * 0.95;
    w.state = "cruise";
  };

  return {
    group,
    fish,
    setSelected(id) {
      selected = id;
    },
    update({ time, dt, camera, motion, activeSpecies }) {
      const step = Math.max(dt, 1e-4);
      const portrait = camera.aspect < 1;
      const lateral = clamp(camera.aspect / 1.6, 0.32, 1);
      const pace = 0.35 + 0.65 * motion;
      const camZ = camera.position.z;

      // One species at a time: a new species may only start to appear once every other is gone.
      const stageBusy = (species: TroutSpecies) => fish.some((o) => o.entry.zone === "stage" && o.species !== species && o.presence > 0.02);

      for (const f of fish) {
        const b = f.entry.behaviour;
        const zone = f.entry.zone;
        const wanted =
          zone === "shoreline"
            ? camZ > SHORELINE_UNTIL_Z
            : zone === "lakebed"
              ? camZ < LAKEBED_FROM_Z
              : activeSpecies === f.species && !stageBusy(f.species);
        const rate = wanted ? 0.9 : 1.6;
        f.presence = clamp(f.presence + (wanted ? 1 : -1) * rate * step * (dt === 0 ? 0 : 1));
        if (dt === 0 && zone !== "stage") f.presence = wanted ? 1 : 0;
        const shown = f.presence > 0.001;
        f.object.visible = shown;
        if (!shown && f.initialised && zone !== "stage") continue;

        const isSelected = selected === f.id;
        f.slow = damp(f.slow, isSelected ? 0.12 : 1, 2.5, step);
        let effort = 0.4;

        if (f.wander) {
          const w = f.wander;
          const staged = b.kind === "stage";
          if (b.kind === "stage") {
            // The roaming box keeps pace a little ahead of the visitor.
            const [ox, oy, ahead] = b.offset;
            tmp.set(camera.position.x + ox * lateral, camera.position.y + oy * (portrait ? 0.55 : 1) + (portrait ? 1.75 : 0), camera.position.z - ahead);
            tmp.y = Math.min(SURFACE_Y - 1.6, Math.max(groundHeight(tmp.x, tmp.z) + 2, tmp.y));
            if (!f.initialised) f.centre.copy(tmp);
            f.centre.x = damp(f.centre.x, tmp.x, 1.4, step);
            f.centre.y = damp(f.centre.y, tmp.y, 1.4, step);
            f.centre.z = damp(f.centre.z, tmp.z, 1.4, step);
          } else {
            f.centre.copy(f.anchor);
          }

          // Independent wandering: cruise to a waypoint, sometimes pause and hold, turn, move on.
          const squeeze = staged ? 0.4 + 0.6 * lateral : 1;
          const extent: [number, number, number] = [b.extent[0] * squeeze, b.extent[1] * (staged && portrait ? 0.6 : 1), b.extent[2]];
          let desired = b.speed * w.gain * (0.9 + 0.2 * Math.sin(time * 0.37 + f.phase));
          if (w.state === "hold") {
            desired = 0.03;
            w.timer -= step * pace;
            w.yaw += Math.sin(time * 0.3 + f.phase) * 0.05 * step;
            if (w.timer <= 0 && !isSelected) nextWaypoint(w, extent, staged && !portrait);
          } else {
            const dx = w.way.x - w.local.x;
            const dz = w.way.z - w.local.z;
            const dist = Math.hypot(dx, dz);
            const turn = wrapAngle(Math.atan2(dx, dz) - w.yaw);
            const maxTurn = 0.85 * step * pace;
            w.yaw += clamp(turn, -maxTurn, maxTurn);
            desired *= 1 - 0.45 * Math.min(1, Math.abs(turn) / 1.6);
            if (dist < 0.45) {
              if (w.rand() > b.restless) {
                w.state = "hold";
                w.timer = 2 + w.rand() * 4;
              } else {
                nextWaypoint(w, extent, staged && !portrait);
              }
            }
          }
          w.speed = damp(w.speed, desired * pace * f.slow, 1.1, step);
          w.local.x += Math.sin(w.yaw) * w.speed * dt;
          w.local.z += Math.cos(w.yaw) * w.speed * dt;
          const dy = w.way.y - w.local.y;
          w.pitch = damp(w.pitch, clamp(dy * 0.35, -0.3, 0.3) * Math.min(1, w.speed / 0.25), 1.5, step);
          w.local.y += w.pitch * w.speed * dt * 1.3;
          f.target.copy(f.centre).add(w.local);
          // Keep some water between neighbours: if two drift close, the nearer one heads elsewhere.
          for (const o of fish) {
            if (o === f || o.species !== f.species || o.entry.zone !== f.entry.zone || o.presence < 0.2) continue;
            if (o.pos.distanceTo(f.target) < 1.1 && w.state === "cruise" && w.rand() < step * 2) nextWaypoint(w, extent, false);
          }
          fwd.set(Math.sin(w.yaw), w.pitch, Math.cos(w.yaw)).normalize();
          effort = clamp(w.speed / 0.6, 0.12, 1);
        }

        // Ease away from the visitor if the route comes close.
        away.subVectors(f.target, camera.position);
        const d = away.length();
        const push = d < 2.8 ? away.normalize().multiplyScalar((2.8 - d) * 0.8) : away.set(0, 0, 0);
        f.avoid.lerp(push, 1 - Math.exp(-2.5 * step));

        f.prev.copy(f.pos);
        f.pos.copy(f.target).add(f.avoid);
        const first = !f.initialised;
        if (first) {
          f.prev.copy(f.pos);
          f.initialised = true;
        }

        look.lookAt(origin, tmp.copy(fwd).negate(), up);
        q.setFromRotationMatrix(look);
        if (first) f.quat.copy(q);
        else f.quat.slerp(q, 1 - Math.exp(-2.4 * step));
        f.object.quaternion.copy(f.quat);
        f.object.position.copy(f.pos);

        // Slow tail beats: small while holding, a little fuller when cruising.
        f.amp = damp(f.amp, 0.02 + 0.038 * effort, 2, step);
        f.swimTime += dt * pace * (0.55 + effort * 0.75);
        f.uniforms.uSwimTime.value = f.swimTime;
        f.uniforms.uSwimAmp.value = f.amp;

        // Gentle fade as the fish arrives or leaves.
        const fading = f.presence < 0.999;
        const opacity = f.presence * f.presence * (3 - 2 * f.presence);
        for (const m of f.materials) {
          m.transparent = fading;
          m.opacity = fading ? opacity : 1;
        }
      }
    },
  };
}

export function disposeTroutGeometry(): void {
  geometryCache.forEach((g) => g.dispose());
  geometryCache.clear();
}
