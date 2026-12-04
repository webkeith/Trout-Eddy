import * as THREE from "three";
import { catmullVec3, clamp, damp, lerp, smoothstep } from "./math";
import { groundHeight } from "./scene/terrain";

export interface CameraKey {
  t: number;
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
}

/** The dive route. `t` is global scroll progress (0–1); chapter ranges live in timeline.ts. */
export const CAMERA_KEYS: CameraKey[] = [
  { t: 0.0, pos: [3, 12.55, 40], target: [-1, 11.3, 6], fov: 58 },
  { t: 0.035, pos: [2.8, 11.2, 33], target: [-2, 10, 10], fov: 56 },
  { t: 0.08, pos: [1.5, 9.6, 19], target: [-4, 8.8, 2], fov: 55 },
  { t: 0.16, pos: [-2, 9.2, 6], target: [2, 7.6, -14], fov: 55 },
  { t: 0.25, pos: [1, 8.4, -10], target: [0, 4, -36], fov: 56 },
  { t: 0.33, pos: [0, 5.5, -30], target: [1, 2, -58], fov: 57 },
  { t: 0.42, pos: [-2, 2.5, -56], target: [3, 0.5, -84], fov: 57 },
  { t: 0.5, pos: [1, 0.5, -78], target: [4, -1, -100], fov: 56 },
  { t: 0.58, pos: [0, -3, -100], target: [0, -12, -130], fov: 56 },
  { t: 0.66, pos: [-3, -10, -126], target: [1, -19, -154], fov: 55 },
  { t: 0.75, pos: [3, -18.5, -150], target: [-2, -24, -172], fov: 54 },
  { t: 0.84, pos: [-1.5, -22, -170], target: [1, -25, -190], fov: 54 },
  { t: 0.92, pos: [1, -22.5, -186], target: [0, -19, -210], fov: 55 },
  { t: 1.0, pos: [0, -22, -194], target: [0, -4, -220], fov: 56 },
];

const KEYS = CAMERA_KEYS.map((k) => ({
  t: k.t,
  pos: new THREE.Vector3(...k.pos),
  target: new THREE.Vector3(...k.target),
  fov: k.fov,
}));

/** x of the camera route at depth z — used to keep a clear swim lane through props. */
export function cameraLaneX(z: number): number {
  const sorted = [...CAMERA_KEYS].sort((a, b) => b.pos[2] - a.pos[2]);
  if (z >= sorted[0].pos[2]) return sorted[0].pos[0];
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (z <= a.pos[2] && z >= b.pos[2]) {
      const u = (z - a.pos[2]) / (b.pos[2] - a.pos[2]);
      return lerp(a.pos[0], b.pos[0], u);
    }
  }
  return sorted[sorted.length - 1].pos[0];
}

function sample(progress: number, outPos: THREE.Vector3, outTarget: THREE.Vector3): number {
  const p = clamp(progress);
  let i = 0;
  while (i < KEYS.length - 2 && p > KEYS[i + 1].t) i++;
  const k0 = KEYS[Math.max(0, i - 1)];
  const k1 = KEYS[i];
  const k2 = KEYS[i + 1];
  const k3 = KEYS[Math.min(KEYS.length - 1, i + 2)];
  const u = clamp((p - k1.t) / (k2.t - k1.t));
  catmullVec3(outPos, k0.pos, k1.pos, k2.pos, k3.pos, u);
  catmullVec3(outTarget, k0.target, k1.target, k2.target, k3.target, u);
  return lerp(k1.fov, k2.fov, smoothstep(0, 1, u));
}

export interface CameraInput {
  progress: number;
  dt: number;
  time: number;
  pointer: THREE.Vector2;
  motion: number;
}

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private pos = new THREE.Vector3();
  private target = new THREE.Vector3();
  private smoothTarget = new THREE.Vector3();
  private prevPos = new THREE.Vector3();
  private parallax = new THREE.Vector2();
  private roll = 0;
  private lift = 0;
  private initialised = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(52, aspect, 0.1, 420);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    const portrait = width < height;
    this.camera.userData.fovBoost = portrait ? 12 : 0;
    this.camera.updateProjectionMatrix();
  }

  update({ progress, dt, time, pointer, motion }: CameraInput): void {
    const fov = sample(progress, this.pos, this.target);

    if (!this.initialised) {
      this.smoothTarget.copy(this.target);
      this.prevPos.copy(this.pos);
      this.initialised = true;
    }
    this.smoothTarget.x = damp(this.smoothTarget.x, this.target.x, 6, dt);
    this.smoothTarget.y = damp(this.smoothTarget.y, this.target.y, 6, dt);
    this.smoothTarget.z = damp(this.smoothTarget.z, this.target.z, 6, dt);

    this.parallax.x = damp(this.parallax.x, pointer.x * motion, 2.5, dt);
    this.parallax.y = damp(this.parallax.y, pointer.y * motion, 2.5, dt);

    // Keep a comfortable clearance over the sea floor wherever the spline dips.
    const floor = groundHeight(this.pos.x, this.pos.z) + 2.4;
    const needed = Math.max(0, floor - this.pos.y);
    this.lift = this.initialised && dt < 0.5 ? damp(this.lift, needed, 5, dt) : needed;
    this.lift = Math.max(this.lift, needed - 1.2);
    this.pos.y += this.lift;

    const bob = motion * 0.14;
    const cam = this.camera;
    cam.position.set(
      this.pos.x + this.parallax.x * 0.9 + Math.sin(time * 0.31) * bob,
      this.pos.y + this.parallax.y * 0.5 + Math.sin(time * 0.43) * bob * 0.8,
      this.pos.z,
    );

    const lateral = (cam.position.x - this.prevPos.x) / Math.max(dt, 1e-3);
    this.prevPos.copy(cam.position);
    this.roll = damp(this.roll, clamp(-lateral * 0.012, -0.06, 0.06) * motion, 2, dt);

    cam.lookAt(this.smoothTarget.x + this.parallax.x * 1.6, this.smoothTarget.y + this.parallax.y * 1.0, this.smoothTarget.z);
    cam.rotateZ(this.roll);

    const boost = (cam.userData.fovBoost as number | undefined) ?? 0;
    const nextFov = fov + boost;
    if (Math.abs(cam.fov - nextFov) > 0.01) {
      cam.fov = nextFov;
      cam.updateProjectionMatrix();
    }
  }
}
