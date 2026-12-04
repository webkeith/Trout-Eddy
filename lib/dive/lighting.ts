import * as THREE from "three";
import type { EnvironmentState } from "./animation";

export interface Lighting {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  apply: (env: EnvironmentState, camera: THREE.Camera) => void;
}

/** Sky light filtered through the water, plus a low sun angled across the lake. */
export function createLighting(scene: THREE.Scene): Lighting {
  const hemi = new THREE.HemisphereLight("#eafff2", "#6f6a46", 2);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight("#fff6dc", 2.6);
  scene.add(sun);
  scene.add(sun.target);
  const sunOffset = new THREE.Vector3(18, 60, 14);

  return {
    hemi,
    sun,
    apply(env, cam) {
      hemi.color.copy(env.hemiSky);
      hemi.groundColor.copy(env.hemiGround);
      hemi.intensity = env.hemiIntensity;
      sun.intensity = env.sunIntensity;
      sun.position.copy(cam.position).add(sunOffset);
      sun.target.position.copy(cam.position);
    },
  };
}
