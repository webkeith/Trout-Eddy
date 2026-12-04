"use client";

import { useEffect, useRef } from "react";
import type { DiveEngine } from "@/lib/dive/engine";
import { isWebGLAvailable } from "@/lib/dive/quality";

export interface LakeCanvasProps {
  getProgress: () => number;
  reducedMotion: boolean;
  active: boolean;
  onReady: () => void;
  onUnavailable: (reason: string) => void;
  fishRoot?: HTMLElement | null;
  selectedFish: string | null;
}

/** Owns the Three.js engine lifecycle. Loaded client-side only. */
export default function LakeCanvas({ getProgress, reducedMotion, active, onReady, onUnavailable, fishRoot, selectedFish }: LakeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<DiveEngine | null>(null);
  const reducedRef = useRef(reducedMotion);
  const callbacks = useRef({ onReady, onUnavailable, getProgress });
  const fishRootRef = useRef(fishRoot);
  const selectedRef = useRef(selectedFish);
  useEffect(() => {
    fishRootRef.current = fishRoot;
  });

  useEffect(() => {
    callbacks.current = { onReady, onUnavailable, getProgress };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!isWebGLAvailable()) {
      callbacks.current.onUnavailable("webgl-unavailable");
      return;
    }

    let cancelled = false;
    let engine: DiveEngine | null = null;

    const onLost = (e: Event) => {
      e.preventDefault();
      callbacks.current.onUnavailable("context-lost");
    };
    canvas.addEventListener("webglcontextlost", onLost);

    import("@/lib/dive/engine")
      .then(({ DiveEngine }) => {
        if (cancelled) return;
        engine = new DiveEngine({
          canvas,
          getProgress: () => callbacks.current.getProgress(),
          reducedMotion: reducedRef.current,
          onReady: () => callbacks.current.onReady(),
          fishRoot: fishRootRef.current,
        });
        engineRef.current = engine;
        engine.setSelectedFish(selectedRef.current);
      })
      .catch((err: unknown) => {
        console.error("[dive] failed to start", err);
        callbacks.current.onUnavailable("init-failed");
      });

    return () => {
      cancelled = true;
      canvas.removeEventListener("webglcontextlost", onLost);
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    reducedRef.current = reducedMotion;
    engineRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    selectedRef.current = selectedFish;
    engineRef.current?.setSelectedFish(selectedFish);
  }, [selectedFish]);

  useEffect(() => {
    engineRef.current?.setActive(active);
  }, [active]);

  return <canvas ref={canvasRef} className="lake-canvas" aria-hidden="true" />;
}
