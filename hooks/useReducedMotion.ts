"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "dive-motion";
type MotionPref = "system" | "reduced" | "full";

function readStored(): MotionPref {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return v === "reduced" || v === "full" ? v : "system";
  } catch {
    return "system";
  }
}

/**
 * Honours prefers-reduced-motion, with a visitor override that persists between visits.
 */
export function useReducedMotion(): { reduced: boolean; toggle: () => void } {
  const [systemReduced, setSystemReduced] = useState(false);
  const [pref, setPref] = useState<MotionPref>("system");

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setSystemReduced(mq.matches);
    setPref(readStored());
    const onChange = (e: MediaQueryListEvent) => setSystemReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const reduced = pref === "system" ? systemReduced : pref === "reduced";

  const toggle = useCallback(() => {
    const next: MotionPref = reduced ? "full" : "reduced";
    setPref(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage unavailable: preference lasts for this visit only */
    }
  }, [reduced]);

  useEffect(() => {
    document.documentElement.dataset.motion = reduced ? "reduced" : "full";
  }, [reduced]);

  return { reduced, toggle };
}
