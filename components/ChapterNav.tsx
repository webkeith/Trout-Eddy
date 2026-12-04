"use client";

import { useEffect, useRef } from "react";
import { CAMERA_KEYS } from "@/lib/dive/camera";
import { CHAPTER_RANGES, depthAtCameraY, storyTime } from "@/lib/dive/timeline";

function depthAt(scroll: number): number {
  const progress = storyTime(scroll);
  let i = 0;
  while (i < CAMERA_KEYS.length - 2 && progress > CAMERA_KEYS[i + 1].t) i++;
  const a = CAMERA_KEYS[i];
  const b = CAMERA_KEYS[i + 1];
  const u = Math.min(1, Math.max(0, (progress - a.t) / (b.t - a.t)));
  return depthAtCameraY(a.pos[1] + (b.pos[1] - a.pos[1]) * u);
}

export interface ChapterNavProps {
  active: number;
  visible: boolean;
  subscribe: (fn: (p: number) => void) => () => void;
}

/** Dive gauge: chapter links, a progress rail and a live depth readout. */
export default function ChapterNav({ active, visible, subscribe }: ChapterNavProps) {
  const fillRef = useRef<HTMLSpanElement>(null);
  const depthRef = useRef<HTMLSpanElement>(null);

  useEffect(
    () =>
      subscribe((p) => {
        if (fillRef.current) fillRef.current.style.transform = `scaleY(${p})`;
        if (depthRef.current) depthRef.current.textContent = `${Math.round(depthAt(p))}`;
      }),
    [subscribe],
  );

  return (
    <nav className="dive-nav" data-visible={visible} aria-label="Dive chapters">
      <div className="dive-nav__depth" aria-hidden="true">
        <span className="dive-nav__depth-label">Depth</span>
        <span className="dive-nav__depth-value">
          <span ref={depthRef}>0</span>
          <small>m</small>
        </span>
      </div>
      <div className="dive-nav__rail" aria-hidden="true">
        <span ref={fillRef} className="dive-nav__fill" />
      </div>
      <ol className="dive-nav__list">
        {CHAPTER_RANGES.map((c, i) => (
          <li key={c.id}>
            <a href={`#chapter-${c.id}`} aria-current={i === active ? "step" : undefined} className="dive-nav__link">
              <span className="dive-nav__dot" aria-hidden="true" />
              <span className="dive-nav__label">{c.label}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
