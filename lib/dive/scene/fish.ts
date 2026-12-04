import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mulberry32 } from "../math";
import { underwaterLambert } from "./materials";

export interface SchoolConfig {
  center: THREE.Vector3;
  radius: THREE.Vector3;
  count: number;
  palette: string[];
  speed: number;
  scale: [number, number];
  wander: number;
}

interface FishState {
  school: number;
  theta: number;
  radiusJitter: number;
  yOffset: number;
  speed: number;
  scale: number;
  dir: 1 | -1;
  avoid: THREE.Vector3;
}

export interface FishSystem {
  mesh: THREE.InstancedMesh;
  update: (time: number, dt: number, camera: THREE.Vector3, motion: number) => void;
}

function createFishGeometry(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.5, 10, 7);
  body.scale(0.26, 0.42, 1);
  const tail = new THREE.ConeGeometry(0.3, 0.42, 4, 1);
  tail.rotateX(-Math.PI / 2);
  tail.scale(0.12, 1, 1);
  tail.translate(0, 0, -0.62);
  const fin = new THREE.ConeGeometry(0.14, 0.32, 3, 1);
  fin.scale(0.12, 1, 1.4);
  fin.translate(0, 0.24, -0.05);
  const merged = mergeGeometries([body, tail, fin], false);
  if (!merged) throw new Error("Failed to build fish geometry");
  body.dispose();
  tail.dispose();
  fin.dispose();
  return merged;
}

export function createFish(schools: SchoolConfig[]): FishSystem {
  const rand = mulberry32(1337);
  const total = schools.reduce((n, s) => n + s.count, 0);
  const geo = createFishGeometry();
  const phases = new Float32Array(total);
  const speeds = new Float32Array(total);
  const fish: FishState[] = [];
  const color = new THREE.Color();

  schools.forEach((s, si) => {
    for (let i = 0; i < s.count; i++) {
      fish.push({
        school: si,
        theta: rand() * Math.PI * 2,
        radiusJitter: 0.55 + rand() * 0.6,
        yOffset: (rand() - 0.5) * 2,
        speed: s.speed * (0.85 + rand() * 0.3),
        scale: s.scale[0] + rand() * (s.scale[1] - s.scale[0]),
        dir: si % 2 === 0 ? 1 : -1,
        avoid: new THREE.Vector3(),
      });
    }
  });
  for (let i = 0; i < total; i++) {
    phases[i] = rand() * Math.PI * 2;
    speeds[i] = rand();
  }
  geo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phases, 1));
  geo.setAttribute("aSpeed", new THREE.InstancedBufferAttribute(speeds, 1));

  const mat = underwaterLambert({ color: "#ffffff", emissive: "#0b2a33" }, { caustics: false, swim: true });
  const mesh = new THREE.InstancedMesh(geo, mat, total);
  mesh.name = "fish";
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;

  fish.forEach((f, i) => {
    const palette = schools[f.school].palette;
    color.set(palette[Math.floor(rand() * palette.length)]);
    mesh.setColorAt(i, color);
  });
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const pos = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const away = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const look = new THREE.Matrix4();

  const placeAt = (f: FishState, theta: number, time: number, out: THREE.Vector3) => {
    const s = schools[f.school];
    const w = time * 0.05 * s.wander;
    centre.set(s.center.x + Math.sin(w + f.school) * 3 * s.wander, s.center.y + Math.sin(w * 1.3) * 1.2, s.center.z + Math.cos(w * 0.8) * 3 * s.wander);
    return out.set(
      centre.x + Math.cos(theta) * s.radius.x * f.radiusJitter,
      centre.y + f.yOffset * s.radius.y + Math.sin(theta * 2 + f.yOffset * 3) * 0.6,
      centre.z + Math.sin(theta) * s.radius.z * f.radiusJitter,
    );
  };

  return {
    mesh,
    update(time, dt, camera, motion) {
      for (let i = 0; i < fish.length; i++) {
        const f = fish[i];
        const s = schools[f.school];
        const angular = (f.speed * motion * f.dir) / Math.max(1, s.radius.x * f.radiusJitter);
        f.theta += angular * dt;
        placeAt(f, f.theta, time, pos);
        placeAt(f, f.theta + 0.08 * f.dir, time, ahead);

        away.subVectors(pos, camera);
        const d = away.length();
        const target = d < 7 ? away.normalize().multiplyScalar((7 - d) * 0.9) : away.set(0, 0, 0);
        f.avoid.lerp(target, 1 - Math.exp(-3 * dt));
        pos.add(f.avoid);
        ahead.add(f.avoid);

        look.lookAt(ahead, pos, up);
        q.setFromRotationMatrix(look);
        scl.setScalar(f.scale);
        m.compose(pos, q, scl);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
