"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { chapterIndexAt } from "@/lib/dive/timeline";

/** Progress (0–1) of the window scroll through a tall element. */
export function measureProgress(el: HTMLElement | null): number {
  if (!el) return 0;
  const rect = el.getBoundingClientRect();
  const travel = rect.height - window.innerHeight;
  if (travel <= 0) return 0;
  return Math.min(1, Math.max(0, -rect.top / travel));
}

export interface ScrollProgressSource {
  ref: RefObject<HTMLElement | null>;
  /** Cheap, synchronous read used by the render loop every frame. */
  getProgress: () => number;
  /** Throttled React state for UI that only needs chapter-level updates. */
  chapter: number;
  inView: boolean;
}

export function useScrollProgress(onProgress?: (p: number) => void): ScrollProgressSource {
  const ref = useRef<HTMLElement | null>(null);
  const [chapter, setChapter] = useState(0);
  const [inView, setInView] = useState(true);
  const cb = useRef(onProgress);
  useEffect(() => {
    cb.current = onProgress;
  });

  const getProgress = useCallback(() => measureProgress(ref.current), []);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const p = measureProgress(ref.current);
      setChapter(chapterIndexAt(p));
      const rect = ref.current?.getBoundingClientRect();
      setInView(rect ? rect.bottom > window.innerHeight * 0.5 : true);
      cb.current?.(p);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return { ref, getProgress, chapter, inView };
}
