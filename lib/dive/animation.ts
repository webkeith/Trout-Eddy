import * as THREE from "three";
import { clamp, smoothstep } from "./math";

/** Everything about the lake's mood that changes with depth. */
export interface EnvironmentState {
  fogColor: THREE.Color;
  fogDensity: number;
  top: THREE.Color;
  bottom: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  sunIntensity: number;
  rays: number;
  caustics: number;
  surface: number;
  exposure: number;
  particles: number;
  insects: number;
  labels: number;
}

type Scalar = "fogDensity" | "hemiIntensity" | "sunIntensity" | "rays" | "caustics" | "surface" | "exposure" | "particles" | "insects" | "labels";
type ColorKey = "fogColor" | "top" | "bottom" | "hemiSky" | "hemiGround";
type EnvKey = { t: number } & Record<Scalar, number> & Record<ColorKey, string>;

/**
 * Shallow water is bright and green-tinged; open water turns blue-green;
 * the lakebed is calm, dim and teal-blue. Particles and light thin out with depth.
 */
export const ENV_KEYS: EnvKey[] = [
  { t: 0.0, fogColor: "#27a7a2", fogDensity: 0.017, top: "#b6f2e4", bottom: "#12706f", hemiSky: "#e9fff6", hemiGround: "#6f7a52", hemiIntensity: 1.8, sunIntensity: 2.5, rays: 1.0, caustics: 1.15, surface: 1.0, exposure: 1.02, particles: 0.75, insects: 0.6, labels: 0 },
  { t: 0.18, fogColor: "#22a2a4", fogDensity: 0.018, top: "#a8eee4", bottom: "#106a70", hemiSky: "#e2fff6", hemiGround: "#687650", hemiIntensity: 1.75, sunIntensity: 2.4, rays: 1.0, caustics: 1.1, surface: 1.0, exposure: 1.02, particles: 0.8, insects: 0.7, labels: 0 },
  { t: 0.3, fogColor: "#1c94a4", fogDensity: 0.019, top: "#86e0e0", bottom: "#0d5a70", hemiSky: "#d6f8f4", hemiGround: "#4f5e4c", hemiIntensity: 1.75, sunIntensity: 2.3, rays: 0.95, caustics: 0.7, surface: 0.75, exposure: 1.04, particles: 0.9, insects: 1, labels: 0 },
  { t: 0.37, fogColor: "#1989a2", fogDensity: 0.02, top: "#70d2dc", bottom: "#0b4f6a", hemiSky: "#cdf4f2", hemiGround: "#44574a", hemiIntensity: 1.7, sunIntensity: 2.1, rays: 0.9, caustics: 0.5, surface: 0.6, exposure: 1.05, particles: 0.9, insects: 1, labels: 1 },
  { t: 0.52, fogColor: "#14729a", fogDensity: 0.022, top: "#4ab4cc", bottom: "#0b3b56", hemiSky: "#b0e6ee", hemiGround: "#34463f", hemiIntensity: 1.55, sunIntensity: 1.7, rays: 0.7, caustics: 0.3, surface: 0.3, exposure: 1.08, particles: 0.85, insects: 0.7, labels: 1 },
  { t: 0.6, fogColor: "#126488", fogDensity: 0.022, top: "#3f9bb2", bottom: "#08304a", hemiSky: "#98d6e2", hemiGround: "#2d3d39", hemiIntensity: 1.4, sunIntensity: 1.4, rays: 0.5, caustics: 0.2, surface: 0.15, exposure: 1.1, particles: 0.7, insects: 0.4, labels: 0 },
  { t: 0.76, fogColor: "#10566f", fogDensity: 0.021, top: "#2c7d96", bottom: "#05253a", hemiSky: "#7fc2d2", hemiGround: "#2a3632", hemiIntensity: 1.55, sunIntensity: 1.15, rays: 0.28, caustics: 0.1, surface: 0, exposure: 1.16, particles: 0.5, insects: 0.1, labels: 0 },
  { t: 0.9, fogColor: "#0e4e66", fogDensity: 0.022, top: "#2a7891", bottom: "#042033", hemiSky: "#72b8c9", hemiGround: "#27322f", hemiIntensity: 1.5, sunIntensity: 1.05, rays: 0.25, caustics: 0.08, surface: 0, exposure: 1.18, particles: 0.38, insects: 0, labels: 0 },
  { t: 1.0, fogColor: "#13506a", fogDensity: 0.025, top: "#4aa0b8", bottom: "#05253a", hemiSky: "#8acbd8", hemiGround: "#27322f", hemiIntensity: 1.3, sunIntensity: 1.1, rays: 0.5, caustics: 0.08, surface: 0.1, exposure: 1.16, particles: 0.35, insects: 0, labels: 0 },
];

const COLOR_KEYS: ColorKey[] = ["fogColor", "top", "bottom", "hemiSky", "hemiGround"];
const SCALARS: Scalar[] = ["fogDensity", "hemiIntensity", "sunIntensity", "rays", "caustics", "surface", "exposure", "particles", "insects", "labels"];

const PARSED = ENV_KEYS.map((k) => ({
  ...k,
  colors: Object.fromEntries(COLOR_KEYS.map((c) => [c, new THREE.Color(k[c])])) as Record<ColorKey, THREE.Color>,
}));

export function createEnvironmentState(): EnvironmentState {
  return {
    fogColor: new THREE.Color(),
    fogDensity: 0,
    top: new THREE.Color(),
    bottom: new THREE.Color(),
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 0,
    sunIntensity: 0,
    rays: 0,
    caustics: 0,
    surface: 0,
    exposure: 1,
    particles: 1,
    insects: 0,
    labels: 0,
  };
}

/** Blend environment keys for a scroll position, with eased transitions between keys. */
export function sampleEnvironment(progress: number, out: EnvironmentState): EnvironmentState {
  const p = clamp(progress);
  let i = 0;
  while (i < PARSED.length - 2 && p > PARSED[i + 1].t) i++;
  const a = PARSED[i];
  const b = PARSED[i + 1];
  const u = smoothstep(a.t, b.t, p);
  for (const c of COLOR_KEYS) out[c].copy(a.colors[c]).lerp(b.colors[c], u);
  for (const s of SCALARS) out[s] = a[s] + (b[s] - a[s]) * u;
  return out;
}
