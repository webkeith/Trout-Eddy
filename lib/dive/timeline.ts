import type { ChapterId, TroutSpecies } from "@/lib/content";

export interface ChapterRange {
  id: ChapterId;
  label: string;
  weight: number;
  start: number;
  end: number;
  depthLabel: string;
}

const RAW: Array<Pick<ChapterRange, "id" | "label" | "weight" | "depthLabel">> = [
  { id: "shoreline", label: "Shoreline", weight: 300, depthLabel: "2 m" },
  { id: "openwater", label: "Open Water", weight: 580, depthLabel: "12 m" },
  { id: "lakebed", label: "Lakebed", weight: 340, depthLabel: "36 m" },
  { id: "next", label: "Plan a day", weight: 140, depthLabel: "Surface" },
];

/** Section heights are in vh; the pinned stage is one viewport tall. */
const VIEWPORT = 100;
const TOTAL = RAW.reduce((sum, c) => sum + c.weight, 0);
const TRAVEL = TOTAL - VIEWPORT;

/**
 * A chapter starts when its section's top edge reaches the middle of the viewport,
 * so the 3D scene and the HTML copy change together.
 */
export const CHAPTER_RANGES: ChapterRange[] = (() => {
  let offset = 0;
  const starts = RAW.map((c) => {
    const start = offset === 0 ? 0 : Math.min(1, (offset - VIEWPORT / 2) / TRAVEL);
    offset += c.weight;
    return start;
  });
  return RAW.map((c, i) => ({ ...c, start: starts[i], end: i < RAW.length - 1 ? starts[i + 1] : 1 }));
})();

export const DIVE_HEIGHT_VH = TOTAL;

export function chapterIndexAt(progress: number): number {
  for (let i = CHAPTER_RANGES.length - 1; i >= 0; i--) {
    if (progress >= CHAPTER_RANGES[i].start - 1e-4) return i;
  }
  return 0;
}

export function chapterProgress(progress: number, index: number): number {
  const c = CHAPTER_RANGES[index];
  return Math.min(1, Math.max(0, (progress - c.start) / (c.end - c.start)));
}

export const SURFACE_Y = 12;
export const MAX_DEPTH_M = 40;

export function depthAtCameraY(y: number): number {
  return Math.max(0, SURFACE_Y - y);
}

/**
 * Camera and environment keyframes are authored on a fixed "story time" (0–1).
 * This maps scroll progress onto it chapter by chapter, so a chapter's scroll length
 * can change without re-timing every keyframe.
 */
const STORY_STARTS = [0, 0.2451, 0.5784, 0.9118, 1];

export function storyTime(progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  const i = chapterIndexAt(p);
  const c = CHAPTER_RANGES[i];
  const u = c.end > c.start ? (p - c.start) / (c.end - c.start) : 0;
  return STORY_STARTS[i] + (STORY_STARTS[i + 1] - STORY_STARTS[i]) * Math.min(1, Math.max(0, u));
}

/** The species sequence: consecutive slices of the Open Water chapter (in chapter progress, 0–1). */
export interface SpeciesStage {
  species: TroutSpecies;
  from: number;
  to: number;
}

export const SPECIES_STAGES: SpeciesStage[] = [
  { species: "brook", from: 0.1, to: 0.32 },
  { species: "brown", from: 0.32, to: 0.54 },
  { species: "rainbow", from: 0.54, to: 0.76 },
  { species: "lake", from: 0.76, to: 0.985 },
];

const OPEN_WATER = CHAPTER_RANGES.findIndex((c) => c.id === "openwater");

/** Index into SPECIES_STAGES for a scroll position, or -1 outside the sequence. */
export function speciesStageAt(progress: number): number {
  const c = CHAPTER_RANGES[OPEN_WATER];
  if (progress < c.start || progress >= c.end) return -1;
  const cp = (progress - c.start) / (c.end - c.start);
  return SPECIES_STAGES.findIndex((s) => cp >= s.from && cp < s.to);
}

/** Vertical offset (in vh, from the top of the dive) that scrolls to a species' slice. */
export function speciesAnchorVh(index: number): number {
  const c = CHAPTER_RANGES[OPEN_WATER];
  const s = SPECIES_STAGES[index];
  const cp = s.from + (s.to - s.from) * 0.35;
  return (c.start + cp * (c.end - c.start)) * TRAVEL;
}
