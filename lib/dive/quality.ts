export type QualityTier = "low" | "medium" | "high";

export interface QualitySettings {
  tier: QualityTier;
  maxPixelRatio: number;
  minPixelRatio: number;
  antialias: boolean;
  particles: number;
  bubbles: number;
  fishPerSchool: number;
  sceneryDensity: number;
  terrainSegments: number;
  rays: number;
  kelp: number;
}

const PRESETS: Record<QualityTier, QualitySettings> = {
  low: {
    tier: "low",
    maxPixelRatio: 1.25,
    minPixelRatio: 0.75,
    antialias: false,
    particles: 500,
    bubbles: 90,
    fishPerSchool: 14,
    sceneryDensity: 0.5,
    terrainSegments: 90,
    rays: 5,
    kelp: 40,
  },
  medium: {
    tier: "medium",
    maxPixelRatio: 1.6,
    minPixelRatio: 0.85,
    antialias: true,
    particles: 1100,
    bubbles: 160,
    fishPerSchool: 24,
    sceneryDensity: 0.8,
    terrainSegments: 140,
    rays: 7,
    kelp: 80,
  },
  high: {
    tier: "high",
    maxPixelRatio: 2,
    minPixelRatio: 1,
    antialias: true,
    particles: 1800,
    bubbles: 240,
    fishPerSchool: 34,
    sceneryDensity: 1,
    terrainSegments: 200,
    rays: 9,
    kelp: 120,
  },
};

interface NavigatorWithMemory extends Navigator {
  deviceMemory?: number;
}

export function detectQuality(): QualitySettings {
  if (typeof window === "undefined") return PRESETS.medium;
  const forced = new URLSearchParams(window.location.search).get("diveTier");
  if (forced === "low" || forced === "medium" || forced === "high") return PRESETS[forced];
  const nav = navigator as NavigatorWithMemory;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 4;
  const saveData = (nav as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

  if (saveData || cores <= 4 || memory <= 2 || (coarse && small && cores <= 6)) return PRESETS.low;
  if (coarse || small || cores <= 8 || memory <= 4) return PRESETS.medium;
  return PRESETS.high;
}

export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    return gl !== null;
  } catch {
    return false;
  }
}
