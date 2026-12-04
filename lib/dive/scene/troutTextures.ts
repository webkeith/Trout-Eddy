import * as THREE from "three";
import type { TroutSpecies } from "@/lib/content";
import { mulberry32 } from "../math";

/**
 * Procedural trout markings.
 * Body texture: x = length (0 tail → 1 snout), y = around the body
 * (0 = dorsal line, 0.25 = one flank, 0.5 = belly, 0.75 = other flank, 1 = dorsal line).
 * "d" below is dorsal-ness: 0 at the belly, 1 along the back.
 */

const BW = 512;
const BH = 256;
const FW = 128;

type Rand = () => number;
type Ctx = CanvasRenderingContext2D;

export interface TroutTextures {
  body: THREE.Texture;
  upperFin: THREE.Texture;
  lowerFin: THREE.Texture;
}

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  return [c, ctx];
}

function toTexture(c: HTMLCanvasElement): THREE.Texture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, Math.min(1, Math.max(0, t)));
const ss = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

interface Palette {
  back: string;
  flank: string;
  low: string;
  belly: string;
  backEdge?: number;
}

function paintBase(ctx: Ctx, p: Palette) {
  const back = new THREE.Color(p.back);
  const flank = new THREE.Color(p.flank);
  const low = new THREE.Color(p.low);
  const belly = new THREE.Color(p.belly);
  const edge = p.backEdge ?? 0.62;
  for (let y = 0; y < BH; y++) {
    const v = y / BH;
    const d = Math.abs(v - 0.5) * 2;
    let c = mix(belly, low, ss(0.05, 0.3, d));
    c = mix(c, flank, ss(0.25, 0.5, d));
    c = mix(c, back, ss(edge - 0.12, edge + 0.18, d));
    ctx.fillStyle = `#${c.getHexString()}`;
    ctx.fillRect(0, y, BW, 1);
  }
  // Darker head top, pale throat, and the gill-cover edge.
  const head = ctx.createLinearGradient(BW * 0.78, 0, BW, 0);
  head.addColorStop(0, "rgba(0,0,0,0)");
  head.addColorStop(1, "rgba(10,14,8,0.25)");
  ctx.fillStyle = head;
  ctx.fillRect(0, 0, BW, BH * 0.3);
  ctx.fillRect(0, BH * 0.7, BW, BH * 0.3);
  // Tail-end darkening along the caudal peduncle.
  const ped = ctx.createLinearGradient(0, 0, BW * 0.12, 0);
  ped.addColorStop(0, "rgba(10,14,8,0.18)");
  ped.addColorStop(1, "rgba(10,14,8,0)");
  ctx.fillStyle = ped;
  ctx.fillRect(0, 0, BW * 0.12, BH);
  ctx.strokeStyle = "rgba(20,24,16,0.35)";
  ctx.lineWidth = 2;
  for (const side of [0.25, 0.75]) {
    ctx.beginPath();
    ctx.moveTo(BW * 0.83, BH * (side - 0.16));
    ctx.quadraticCurveTo(BW * 0.79, BH * side, BW * 0.83, BH * (side + 0.16));
    ctx.stroke();
  }
}

/** Places a mark on both flanks at the same length and dorsal-ness. */
function mirrored(u: number, d: number, draw: (x: number, y: number) => void) {
  const v1 = (1 - d) / 2;
  draw(u * BW, v1 * BH);
  draw(u * BW, (1 - v1) * BH);
}

function dot(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();
}

function spots(
  ctx: Ctx,
  rand: Rand,
  n: number,
  opts: { d: [number, number]; u: [number, number]; r: [number, number]; color: string; halo?: string; haloScale?: number; bias?: number },
) {
  for (let i = 0; i < n; i++) {
    const u = opts.u[0] + rand() * (opts.u[1] - opts.u[0]);
    const t = Math.pow(rand(), opts.bias ?? 1);
    const d = opts.d[0] + t * (opts.d[1] - opts.d[0]);
    const r = opts.r[0] + rand() * (opts.r[1] - opts.r[0]);
    mirrored(u, d, (x, y) => {
      if (opts.halo) dot(ctx, x, y, r * (opts.haloScale ?? 1.8), opts.halo);
      dot(ctx, x, y, r, opts.color);
    });
  }
}

function vermiculation(ctx: Ctx, rand: Rand, n: number, d: [number, number], color: string) {
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const u = 0.05 + rand() * 0.82;
    const dd = d[0] + rand() * (d[1] - d[0]);
    const w = 1.6 + rand() * 1.4;
    const segs = 2 + Math.floor(rand() * 3);
    const pts: Array<[number, number]> = [];
    let x = 0;
    let y = 0;
    for (let k = 0; k <= segs; k++) {
      pts.push([x, y]);
      x += (rand() - 0.3) * 14;
      y += (rand() - 0.5) * 12;
    }
    mirrored(u, dd, (ox, oy) => {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(ox + pts[0][0], oy + pts[0][1]);
      for (let k = 1; k < pts.length - 1; k++) {
        const mx = (pts[k][0] + pts[k + 1][0]) / 2;
        const my = (pts[k][1] + pts[k + 1][1]) / 2;
        ctx.quadraticCurveTo(ox + pts[k][0], oy + pts[k][1], ox + mx, oy + my);
      }
      ctx.stroke();
    });
  }
}

function lateralStripe(ctx: Ctx, color: [number, number, number], strength: number) {
  for (let y = 0; y < BH; y++) {
    const v = y / BH;
    const d = Math.abs(v - 0.5) * 2;
    const a = ss(0.3, 0.42, d) * (1 - ss(0.52, 0.64, d)) * strength;
    if (a <= 0.001) continue;
    const g = ctx.createLinearGradient(0, 0, BW, 0);
    const c = `${color[0]},${color[1]},${color[2]}`;
    g.addColorStop(0, `rgba(${c},0)`);
    g.addColorStop(0.08, `rgba(${c},${a * 0.8})`);
    g.addColorStop(0.5, `rgba(${c},${a})`);
    g.addColorStop(0.86, `rgba(${c},${a * 0.9})`);
    g.addColorStop(0.95, `rgba(${c},${a * 0.3})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, y, BW, 1);
  }
}

function finBase(color: string, edge?: { white: boolean; dark?: string; tint?: string }): [HTMLCanvasElement, Ctx] {
  const [c, ctx] = canvas(FW, FW);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, FW, FW);
  // Soft translucent-looking tips.
  const g = ctx.createLinearGradient(0, 0, 0, FW);
  g.addColorStop(0, "rgba(255,255,255,0.08)");
  g.addColorStop(1, "rgba(0,0,0,0.12)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FW, FW);
  if (edge?.tint) {
    ctx.fillStyle = edge.tint;
    ctx.fillRect(0, 0, FW, FW);
  }
  if (edge?.white) {
    // Leading edge sits on the side of the fin nearest the head (high u).
    if (edge.dark) {
      ctx.fillStyle = edge.dark;
      ctx.fillRect(FW * 0.74, 0, FW * 0.1, FW);
    }
    ctx.fillStyle = "#f4f1e6";
    ctx.fillRect(FW * 0.84, 0, FW * 0.16, FW);
  }
  return [c, ctx];
}

function finSpots(ctx: Ctx, rand: Rand, n: number, r: [number, number], color: string) {
  for (let i = 0; i < n; i++) dot(ctx, rand() * FW, rand() * FW, r[0] + rand() * (r[1] - r[0]), color);
}

function brook(): TroutTextures {
  const rand = mulberry32(101);
  const [c, ctx] = canvas(BW, BH);
  paintBase(ctx, { back: "#323d24", flank: "#59613a", low: "#b8743c", belly: "#e9cfa4", backEdge: 0.6 });
  vermiculation(ctx, rand, 150, [0.62, 1], "rgba(214,206,150,0.85)");
  spots(ctx, rand, 70, { d: [0.34, 0.66], u: [0.08, 0.86], r: [2.6, 4.2], color: "#ddd486" });
  spots(ctx, rand, 24, { d: [0.34, 0.56], u: [0.12, 0.8], r: [2.6, 3.4], color: "#cf3328", halo: "#6a98dc", haloScale: 1.8 });
  const [uc, uctx] = finBase("#4a5230");
  uctx.strokeStyle = "rgba(24,26,16,0.75)";
  uctx.lineWidth = 3;
  for (let i = 0; i < 14; i++) {
    uctx.beginPath();
    const y = rand() * FW;
    uctx.moveTo(0, y);
    uctx.bezierCurveTo(FW * 0.3, y + 10, FW * 0.6, y - 10, FW, y + (rand() - 0.5) * 12);
    uctx.stroke();
  }
  const [lc] = finBase("#c9603a", { white: true, dark: "#1d1a16" });
  return { body: toTexture(c), upperFin: toTexture(uc), lowerFin: toTexture(lc) };
}

function brown(): TroutTextures {
  const rand = mulberry32(202);
  const [c, ctx] = canvas(BW, BH);
  paintBase(ctx, { back: "#4f4220", flank: "#a9883f", low: "#cfb06a", belly: "#efe0b0", backEdge: 0.64 });
  spots(ctx, rand, 90, { d: [0.38, 1], u: [0.08, 0.9], r: [3, 5], color: "#24180e", halo: "rgba(233,220,180,0.55)", haloScale: 1.55, bias: 0.8 });
  spots(ctx, rand, 22, { d: [0.36, 0.55], u: [0.15, 0.78], r: [2.8, 3.8], color: "#c4452b", halo: "rgba(240,228,196,0.85)", haloScale: 1.75 });
  const [uc, uctx] = finBase("#8a7036");
  finSpots(uctx, rand, 10, [2.5, 4], "#2f2214");
  const [lc] = finBase("#b98a45", { white: false, tint: "rgba(220,140,60,0.15)" });
  return { body: toTexture(c), upperFin: toTexture(uc), lowerFin: toTexture(lc) };
}

function rainbow(): TroutTextures {
  const rand = mulberry32(303);
  const [c, ctx] = canvas(BW, BH);
  paintBase(ctx, { back: "#4d5f4a", flank: "#c3cdc8", low: "#dfe4e0", belly: "#f4f5f1", backEdge: 0.66 });
  lateralStripe(ctx, [214, 112, 132], 0.75);
  spots(ctx, rand, 190, { d: [0.5, 1], u: [0.05, 0.9], r: [1.2, 2.3], color: "#23292a", bias: 0.7 });
  spots(ctx, rand, 30, { d: [0.4, 0.55], u: [0.05, 0.6], r: [1, 1.8], color: "#2a2f30" });
  const [uc, uctx] = finBase("#7f8a84");
  finSpots(uctx, rand, 70, [1.6, 3], "#1f2526");
  const [lc] = finBase("#cdb7b6", { white: true, tint: "rgba(214,112,132,0.12)" });
  return { body: toTexture(c), upperFin: toTexture(uc), lowerFin: toTexture(lc) };
}

function lake(): TroutTextures {
  const rand = mulberry32(404);
  const [c, ctx] = canvas(BW, BH);
  paintBase(ctx, { back: "#2f3a35", flank: "#5f6d66", low: "#a9aea4", belly: "#ecebe2", backEdge: 0.55 });
  spots(ctx, rand, 260, { d: [0.3, 1], u: [0.04, 0.9], r: [2.2, 3.8], color: "#d9dccb", bias: 0.85 });
  const [uc, uctx] = finBase("#46514b");
  finSpots(uctx, rand, 40, [2, 3.5], "#cfd3c3");
  const [lc] = finBase("#8f7a60", { white: true, tint: "rgba(200,120,60,0.12)" });
  return { body: toTexture(c), upperFin: toTexture(uc), lowerFin: toTexture(lc) };
}

const cache = new Map<TroutSpecies, TroutTextures>();

export function troutTextures(species: TroutSpecies): TroutTextures {
  let t = cache.get(species);
  if (!t) {
    t = { brook, brown, rainbow, lake }[species]();
    cache.set(species, t);
  }
  return t;
}

export function disposeTroutTextures(): void {
  cache.forEach((t) => {
    t.body.dispose();
    t.upperFin.dispose();
    t.lowerFin.dispose();
  });
  cache.clear();
}
