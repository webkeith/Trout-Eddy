import type { TroutSpecies } from "@/lib/content";

/**
 * Every trout in the lake. Pure data, shared by the 3D scene and the HTML hit targets.
 *
 * Only one species is ever in view:
 *  - shoreline fish are brook trout (seen before the species sequence starts),
 *  - "stage" fish appear one species at a time through Open Water,
 *  - lakebed fish are lake trout (seen after the sequence ends).
 */
export type TroutBehaviour =
  /**
   * Resident fish: roams at random inside a box around a fixed spot.
   * `y` is absolute, or use `lift` above the lake floor. extent = box half-size.
   */
  | { kind: "roam"; x: number; z: number; y?: number; lift?: number; extent: [number, number, number]; speed: number; restless: number }
  /**
   * Species-sequence fish: wanders on its own inside a territory that keeps pace with the visitor.
   * offset = [right, up, ahead] of the camera in metres; extent = territory half-size.
   */
  | { kind: "stage"; offset: [number, number, number]; extent: [number, number, number]; speed: number; restless: number };

export interface TroutEntry {
  id: string;
  species: TroutSpecies;
  /** 1-based index among fish of the same species in the same zone, for accessible names. */
  ordinal: number;
  scale: number;
  zone: "shoreline" | "stage" | "lakebed";
  behaviour: TroutBehaviour;
}

const stage = (
  species: TroutSpecies,
  ordinal: number,
  scale: number,
  offset: [number, number, number],
  speed: number,
  restless: number,
  extent: [number, number, number] = [1.8, 0.75, 1.3],
): TroutEntry => ({ id: `${species}-${ordinal}`, species, ordinal, scale, zone: "stage", behaviour: { kind: "stage", offset, extent, speed, restless } });

export const TROUT_ROSTER: TroutEntry[] = [
  // Shoreline — brook trout near cover in the cool shallows.
  { id: "shore-brook-1", species: "brook", ordinal: 1, scale: 0.72, zone: "shoreline", behaviour: { kind: "roam", x: -5.5, z: 22, lift: 1.6, extent: [2.5, 0.6, 3], speed: 0.36, restless: 0.4 } },
  { id: "shore-brook-2", species: "brook", ordinal: 2, scale: 0.8, zone: "shoreline", behaviour: { kind: "roam", x: 5, z: 10, y: 8.6, extent: [3, 0.8, 4], speed: 0.42, restless: 0.6 } },
  { id: "shore-brook-3", species: "brook", ordinal: 3, scale: 0.7, zone: "shoreline", behaviour: { kind: "roam", x: 3.5, z: -4, y: 7.6, extent: [3, 0.8, 4], speed: 0.4, restless: 0.5 } },

  // Open Water — one species at a time, each fish with its own territory, pace and temperament.
  stage("brook", 1, 1.0, [1.7, 1.0, 5.4], 0.42, 0.45),
  stage("brook", 2, 0.86, [3.5, -0.1, 6.6], 0.36, 0.3),
  stage("brook", 3, 0.92, [2.2, -1.25, 5.9], 0.4, 0.6),

  stage("brown", 1, 1.12, [1.8, 0.75, 5.5], 0.34, 0.25),
  stage("brown", 2, 0.98, [3.3, -0.95, 6.7], 0.38, 0.4),

  stage("rainbow", 1, 1.05, [1.7, 1.05, 5.5], 0.58, 0.8),
  stage("rainbow", 2, 0.95, [3.5, 0.0, 6.9], 0.52, 0.7),
  stage("rainbow", 3, 0.88, [2.3, -1.2, 6.1], 0.62, 0.9),

  stage("lake", 1, 1.45, [2.6, 0.6, 6.6], 0.32, 0.35),
  stage("lake", 2, 1.3, [3.7, -1.1, 7.8], 0.28, 0.25),

  // Lakebed — lake trout holding by rock and timber, and patrolling the deep.
  { id: "bed-lake-1", species: "lake", ordinal: 1, scale: 1.4, zone: "lakebed", behaviour: { kind: "roam", x: -3.6, z: -158, lift: 2.4, extent: [3, 0.9, 4], speed: 0.3, restless: 0.3 } },
  { id: "bed-lake-2", species: "lake", ordinal: 2, scale: 1.5, zone: "lakebed", behaviour: { kind: "roam", x: -5.5, z: -173, lift: 3.2, extent: [3.5, 1.2, 4], speed: 0.34, restless: 0.5 } },
  { id: "bed-lake-3", species: "lake", ordinal: 3, scale: 1.45, zone: "lakebed", behaviour: { kind: "roam", x: -5, z: -188, lift: 2.4, extent: [3, 0.9, 4], speed: 0.28, restless: 0.35 } },
  { id: "bed-lake-4", species: "lake", ordinal: 4, scale: 1.55, zone: "lakebed", behaviour: { kind: "roam", x: -3.5, z: -203, lift: 3.4, extent: [4, 1.2, 4], speed: 0.36, restless: 0.55 } },
];
