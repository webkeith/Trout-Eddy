import * as THREE from "three";
import type { EnvironmentState } from "../animation";
import type { QualitySettings } from "../quality";
import {
  createBubbles,
  createLightRays,
  createParticles,
  createSurface,
  createWaterDome,
  type BubbleSystem,
  type LightRays,
  type ParticleField,
  type WaterUniforms,
} from "./environment";
import { createFish, type FishSystem, type SchoolConfig } from "./fish";
import { createLakeScenery } from "./lake";
import { createLand, createSky, createTrees } from "./landscape";
import { createRockBanks, createRockField } from "./rocks";
import { SURFACE_Y } from "../timeline";
import { sharedUniforms } from "./materials";
import { createTerrain, groundHeight } from "./terrain";
import { createTroutSystem, disposeTroutGeometry, type TroutHandle, type TroutSystem } from "./trout";
import { TROUT_ROSTER } from "../roster";
import type { TroutSpecies } from "@/lib/content";
import { disposeTroutTextures } from "./troutTextures";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const onBottom = (x: number, z: number, lift: number) => v(x, groundHeight(x, z) + lift, z);

function baitfish(perSchool: number): SchoolConfig[] {
  const silver = ["#c9d4cf", "#aebdb7", "#d8dfd6", "#9fae9e"];
  return [
    { center: v(4, 8.6, 16), radius: v(2.2, 0.3, 1.8), count: Math.round(perSchool * 0.8), palette: ["#b8b392", "#a7a688", "#c7c4a6"], speed: 1.6, scale: [0.09, 0.13], wander: 0.6 },
    { center: v(-4, 3.5, -62), radius: v(4, 1.2, 3), count: Math.round(perSchool * 1.6), palette: silver, speed: 2.4, scale: [0.12, 0.17], wander: 1.2 },
    { center: v(7, -3, -96), radius: v(3.5, 1, 3), count: Math.round(perSchool * 1.2), palette: silver, speed: 2.2, scale: [0.12, 0.17], wander: 1 },
  ];
}

export interface World {
  scene: THREE.Scene;
  fog: THREE.FogExp2;
  trout: TroutHandle[];
  setSelectedTrout: (id: string | null) => void;
  update: (args: { time: number; dt: number; camera: THREE.PerspectiveCamera; env: EnvironmentState; motion: number; activeSpecies: TroutSpecies | null }) => void;
  /** Renders the frame; splits into an underwater and an air pass while the camera is at the waterline. */
  render: (renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) => void;
  /** Compiles every shader variant (with and without the waterline clip) up front. */
  warmup: (renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) => void;
  dispose: () => void;
}

const AIR_FOG = new THREE.Color("#c9dbdb");
const AIR_DENSITY = 0.0032;
const KEEP_BELOW = [new THREE.Plane(new THREE.Vector3(0, -1, 0), SURFACE_Y)];
const KEEP_ABOVE = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -SURFACE_Y)];
const NO_CLIP: THREE.Plane[] = [];

export function createWorld(quality: QualitySettings): World {
  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2("#4f9f8e", 0.03);
  scene.fog = fog;

  const dome = createWaterDome();
  scene.add(dome.mesh);
  const surface = createSurface();
  scene.add(surface.mesh);

  scene.add(createTerrain({ segments: quality.terrainSegments }));
  const rocks = createRockField(quality.sceneryDensity);
  scene.add(rocks.group);
  const banks = createRockBanks(quality.sceneryDensity);
  scene.add(banks.group, banks.outcrops);
  const scenery = createLakeScenery(quality.sceneryDensity);
  scene.add(scenery.shoreline, scenery.lakebed);

  // Above the waterline: sky, wooded hills and trees along the gorge rims.
  const sky = createSky();
  const land = createLand();
  const trees = createTrees(quality.sceneryDensity);
  scene.add(sky, land, trees);

  const trout: TroutSystem = createTroutSystem(TROUT_ROSTER);
  scene.add(trout.group);
  const bait: FishSystem = createFish(baitfish(quality.fishPerSchool));
  scene.add(bait.mesh);

  const rays: LightRays = createLightRays(quality.rays);
  scene.add(rays.group);
  const silt: ParticleField = createParticles({ count: quality.particles, box: 42, size: 1, color: "#e4f2dc", seed: 9, jitter: 0, additive: true });
  scene.add(silt.points);
  const insects: ParticleField = createParticles({
    count: Math.round(quality.particles * 0.09),
    box: 24,
    size: 1.2,
    color: "#3a3a22",
    seed: 17,
    jitter: 1,
    additive: false,
  });
  scene.add(insects.points);

  // A thin thread of gas bubbles from the soft lakebed — quiet, not a reef vent.
  const seep: BubbleSystem = createBubbles(Math.round(quality.bubbles * 0.15), { radius: 0.25, height: 34, seed: 50, size: 1.1 });
  seep.uniforms.uOrigin.value.copy(onBottom(-9, -170, 0));
  scene.add(seep.object);

  const domeU: WaterUniforms = dome.uniforms;
  const waterFog = { color: new THREE.Color(), density: 0 };
  const underwaterOnly: THREE.Object3D[] = [dome.mesh, rays.group, silt.points, insects.points, seep.object];
  const airOnly: THREE.Object3D[] = [sky, land, trees];
  // Fully submerged content is skipped in the air pass instead of being drawn and clipped.
  const submerged: THREE.Object3D[] = [rocks.group, banks.outcrops, scenery.lakebed, trout.group, bait.mesh];
  const submergedVisible = new Map<THREE.Object3D, boolean>();
  let surfaceWanted = true;

  const setPass = (pass: "under" | "air", cameraAbove: boolean) => {
    const air = pass === "air";
    underwaterOnly.forEach((o) => (o.visible = !air));
    if (air) {
      submerged.forEach((o) => {
        submergedVisible.set(o, o.visible);
        o.visible = false;
      });
    } else if (submergedVisible.size) {
      submergedVisible.forEach((v, o) => (o.visible = v));
      submergedVisible.clear();
    }
    airOnly.forEach((o) => (o.visible = air));
    surface.mesh.visible = air ? true : !cameraAbove && surfaceWanted;
    if (air) {
      fog.color.copy(AIR_FOG);
      fog.density = AIR_DENSITY;
    } else {
      fog.color.copy(waterFog.color);
      fog.density = waterFog.density;
    }
  };

  return {
    scene,
    fog,
    trout: trout.fish,
    setSelectedTrout: trout.setSelected,
    update({ time, dt, camera, env, motion, activeSpecies }) {
      sharedUniforms.uTime.value = time;
      sharedUniforms.uCausticStrength.value = env.caustics;

      waterFog.color.copy(env.fogColor);
      waterFog.density = env.fogDensity;
      domeU.uTop.value.copy(env.top);
      domeU.uBottom.value.copy(env.bottom);
      domeU.uHorizon.value.copy(env.fogColor);
      domeU.uGlow.value = env.rays;
      dome.mesh.position.copy(camera.position);

      surface.mesh.position.x = camera.position.x;
      surface.mesh.position.z = camera.position.z;
      surface.uniforms.uVisibility.value = env.surface;
      surface.uniforms.uFogColor.value.copy(env.fogColor);
      surfaceWanted = env.surface > 0.01;

      rays.update(camera, env.rays);
      silt.uniforms.uCamera.value.copy(camera.position);
      silt.uniforms.uOpacity.value = env.particles;
      silt.uniforms.uMotion.value = motion;
      insects.uniforms.uCamera.value.copy(camera.position);
      insects.uniforms.uOpacity.value = env.insects;
      insects.uniforms.uMotion.value = Math.max(0.3, motion);
      insects.uniforms.uOpacity.value = env.insects;
      seep.uniforms.uMotion.value = Math.max(0.3, motion);

      const z = camera.position.z;
      scenery.shoreline.visible = z > -110;
      scenery.lakebed.visible = z < -70;
      rocks.update(z);
      banks.group.visible = z > -75;
      banks.outcrops.visible = z < -100;

      trout.update({ time, dt, camera, motion, activeSpecies });
      bait.update(time, dt, camera.position, Math.max(0.35, motion));
    },
    render(renderer, camera) {
      const above = camera.position.y > SURFACE_Y + 0.02;
      if (!above) {
        setPass("under", false);
        renderer.clippingPlanes = NO_CLIP;
        renderer.render(scene, camera);
        return;
      }
      renderer.autoClear = false;
      renderer.clear();
      setPass("under", true);
      renderer.clippingPlanes = KEEP_BELOW;
      renderer.render(scene, camera);
      setPass("air", true);
      renderer.clippingPlanes = KEEP_ABOVE;
      renderer.render(scene, camera);
      renderer.clippingPlanes = NO_CLIP;
      renderer.autoClear = true;
    },
    warmup(renderer, camera) {
      const all = [...underwaterOnly, ...airOnly, surface.mesh];
      all.forEach((o) => (o.visible = true));
      for (const planes of [NO_CLIP, KEEP_BELOW]) {
        renderer.clippingPlanes = planes;
        renderer.compile(scene, camera);
      }
      renderer.clippingPlanes = NO_CLIP;
    },
    dispose() {
      disposeScene(scene);
      disposeTroutGeometry();
      disposeTroutTextures();
    },
  };
}

export function disposeScene(scene: THREE.Scene): void {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else mat?.dispose();
  });
}
