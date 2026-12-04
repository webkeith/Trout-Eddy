import * as THREE from "three";
import { createEnvironmentState, sampleEnvironment } from "./animation";
import { CameraRig } from "./camera";
import { createLighting, type Lighting } from "./lighting";
import { clamp, damp } from "./math";
import { detectQuality, type QualitySettings } from "./quality";
import { createWorld, type World } from "./scene/world";
import { depthAtCameraY, SPECIES_STAGES, speciesStageAt, storyTime, SURFACE_Y } from "./timeline";
import type { TroutHandle } from "./scene/trout";

export interface FrameInfo {
  progress: number;
  depth: number;
}

export interface DiveEngineOptions {
  canvas: HTMLCanvasElement;
  /** Scroll-progress source (0–1). Read once per frame; never triggers React renders. */
  getProgress: () => number;
  reducedMotion: boolean;
  quality?: QualitySettings;
  onFrame?: (info: FrameInfo) => void;
  onReady?: () => void;
  /** Element holding a `[data-fish="<id>"]` button per trout; the engine keeps each one over its fish. */
  fishRoot?: HTMLElement | null;
}

export class DiveEngine {
  private renderer: THREE.WebGLRenderer;
  private rig: CameraRig;
  private world: World;
  private lighting: Lighting;
  private env = createEnvironmentState();
  private quality: QualitySettings;
  private opts: DiveEngineOptions;

  private raf = 0;
  private last = 0;
  private time = 0;
  private progress = 0;
  private motion = 1;
  private reducedMotion: boolean;
  private active = true;
  private pageVisible = true;
  private disposed = false;
  private readyFired = false;
  private pointer = new THREE.Vector2();
  private pixelRatio: number;
  private frameSamples: number[] = [];
  private resizeObserver: ResizeObserver;
  private hits: Array<{ el: HTMLElement; fish: TroutHandle; shown: boolean }> = [];
  private projected = new THREE.Vector3();

  constructor(opts: DiveEngineOptions) {
    this.opts = opts;
    this.quality = opts.quality ?? detectQuality();
    this.reducedMotion = opts.reducedMotion;
    this.motion = opts.reducedMotion ? 0 : 1;

    this.renderer = new THREE.WebGLRenderer({
      canvas: opts.canvas,
      antialias: this.quality.antialias,
      alpha: false,
      powerPreference: "high-performance",
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.quality.maxPixelRatio);
    this.renderer.setPixelRatio(this.pixelRatio);

    const { width, height } = this.size();
    this.rig = new CameraRig(width / height);
    this.world = createWorld(this.quality);
    this.world.scene.add(this.rig.camera);
    this.lighting = createLighting(this.world.scene);
    this.bindFish(opts.fishRoot ?? null);

    this.progress = clamp(opts.getProgress());
    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(opts.canvas.parentElement ?? opts.canvas);

    window.addEventListener("pointermove", this.onPointer, { passive: true });
    document.addEventListener("visibilitychange", this.onVisibility);

    // Warm up shaders before the first visible frame to avoid hitches mid-dive.
    this.step(0);
    this.world.warmup(this.renderer, this.rig.camera);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  get tier(): QualitySettings["tier"] {
    return this.quality.tier;
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  /** Pause rendering while the dive is scrolled off-screen. */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.kick();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    window.removeEventListener("pointermove", this.onPointer);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.hits.forEach((h) => (h.el.style.visibility = "hidden"));
    this.world.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private size(): { width: number; height: number } {
    const el = this.opts.canvas.parentElement ?? this.opts.canvas;
    return { width: Math.max(1, el.clientWidth), height: Math.max(1, el.clientHeight) };
  }

  private resize = (): void => {
    const { width, height } = this.size();
    this.renderer.setSize(width, height, false);
    this.rig.resize(width, height);
    this.renderFrame();
  };

  private onPointer = (e: PointerEvent): void => {
    if (e.pointerType !== "mouse") return;
    this.pointer.set((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
  };

  private onVisibility = (): void => {
    this.pageVisible = document.visibilityState === "visible";
    this.kick();
  };

  private kick(): void {
    if (this.disposed) return;
    cancelAnimationFrame(this.raf);
    if (this.active && this.pageVisible) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  private loop = (now: number): void => {
    if (this.disposed || !this.active || !this.pageVisible) return;
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.step(dt);
    this.renderFrame();
    this.adaptResolution(dt);
    if (!this.readyFired) {
      this.readyFired = true;
      this.opts.onReady?.();
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private step(dt: number): void {
    const target = clamp(this.opts.getProgress());
    // Reduced motion: follow scroll directly instead of gliding, and calm the environment.
    const follow = this.reducedMotion ? 14 : 3.2;
    this.progress = dt === 0 ? target : damp(this.progress, target, follow, dt);
    if (Math.abs(this.progress - target) < 1e-5) this.progress = target;

    this.motion = damp(this.motion, this.reducedMotion ? 0 : 1, 3, Math.max(dt, 1 / 60));
    const envSpeed = 0.15 + 0.85 * this.motion;
    this.time += dt * envSpeed;

    const story = storyTime(this.progress);
    sampleEnvironment(story, this.env);
    this.rig.update({
      progress: story,
      dt: Math.max(dt, 1 / 120),
      time: this.time,
      pointer: this.pointer,
      motion: this.motion,
    });
    const camera = this.rig.camera;
    camera.updateMatrixWorld();
    this.lighting.apply(this.env, camera);
    this.renderer.toneMappingExposure = this.env.exposure;
    const stage = speciesStageAt(this.progress);
    const activeSpecies = stage >= 0 ? SPECIES_STAGES[stage].species : null;
    this.world.update({ time: this.time, dt, camera, env: this.env, motion: this.motion, activeSpecies });
    this.updateFishTargets();
    this.opts.onFrame?.({ progress: this.progress, depth: depthAtCameraY(camera.position.y) });
  }

  /** Tell the scene which trout the visitor has selected, so it slows for a closer look. */
  setSelectedFish(id: string | null): void {
    this.world.setSelectedTrout(id);
  }

  private bindFish(root: HTMLElement | null): void {
    if (!root) return;
    for (const fish of this.world.trout) {
      const el = root.querySelector<HTMLElement>(`[data-fish="${fish.id}"]`);
      if (el) this.hits.push({ el, fish, shown: false });
    }
  }

  /**
   * Keeps an HTML button over every trout that is clearly in view, sized to the fish,
   * so each one can be hovered, focused, clicked or tapped. Hidden fish leave the tab order.
   */
  private updateFishTargets(): void {
    if (!this.hits.length) return;
    const { width, height } = this.size();
    const cam = this.rig.camera;
    const underwater = cam.position.y < SURFACE_Y - 0.1;
    const pxPerMetreAt1 = height / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    for (const h of this.hits) {
      const p = this.projected.copy(h.fish.object.position);
      const dist = p.distanceTo(cam.position);
      p.project(cam);
      const visible = underwater && h.fish.presence > 0.6 && p.z < 1 && Math.abs(p.x) < 0.97 && Math.abs(p.y) < 0.94 && dist < 24;
      if (visible !== h.shown) {
        h.shown = visible;
        h.el.style.visibility = visible ? "visible" : "hidden";
      }
      if (!visible) continue;
      const x = (p.x * 0.5 + 0.5) * width;
      const y = (-p.y * 0.5 + 0.5) * height;
      const w = Math.max(56, (h.fish.length * pxPerMetreAt1) / dist + 20);
      const hgt = Math.max(48, w * 0.42);
      h.el.style.width = `${w.toFixed(0)}px`;
      h.el.style.height = `${hgt.toFixed(0)}px`;
      h.el.style.transform = `translate3d(${(x - w / 2).toFixed(1)}px, ${(y - hgt / 2).toFixed(1)}px, 0)`;
      h.el.dataset.flip = x > width * 0.72 ? "true" : "false";
    }
  }

  private debug = typeof window !== "undefined" && window.location.search.includes("diveDebug");

  private renderFrame(): void {
    if (this.disposed) return;
    if (this.debug) this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    this.world.render(this.renderer, this.rig.camera);
    if (this.debug) {
      const { calls, triangles } = this.renderer.info.render;
      const parts: Record<string, number> = {};
      this.world.scene.traverseVisible((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const g = m.geometry;
        const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
        const inst = (m as unknown as THREE.InstancedMesh).isInstancedMesh ? (m as unknown as THREE.InstancedMesh).count : 1;
        const key = (m.parent?.name || m.name || "?").replace(/-\d+$/, "");
        parts[key] = (parts[key] ?? 0) + Math.round(tris * inst);
      });
      document.documentElement.dataset.diveStats = JSON.stringify({ calls, triangles, tier: this.quality.tier, dpr: this.pixelRatio, parts });
    }
  }

  /** Nudge the pixel ratio to hold a smooth frame rate on weaker GPUs. */
  private adaptResolution(dt: number): void {
    if (dt <= 0) return;
    this.frameSamples.push(dt);
    if (this.frameSamples.length < 45) return;
    const avg = this.frameSamples.reduce((a, b) => a + b, 0) / this.frameSamples.length;
    this.frameSamples.length = 0;
    const max = Math.min(window.devicePixelRatio || 1, this.quality.maxPixelRatio);
    let next = this.pixelRatio;
    if (avg > 1 / 40) next = Math.max(this.quality.minPixelRatio, this.pixelRatio - 0.2);
    else if (avg < 1 / 58) next = Math.min(max, this.pixelRatio + 0.1);
    if (Math.abs(next - this.pixelRatio) > 0.01) {
      this.pixelRatio = next;
      this.renderer.setPixelRatio(next);
      const { width, height } = this.size();
      this.renderer.setSize(width, height, false);
      // Resizing clears the canvas; redraw straight away so no blank frame shows.
      this.renderFrame();
    }
  }
}
