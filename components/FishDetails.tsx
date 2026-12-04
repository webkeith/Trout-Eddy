"use client";

import { useEffect, useRef } from "react";
import type { SpeciesInfo } from "@/lib/content";

export interface FishDetailsProps {
  info: SpeciesInfo;
  /** Where the panel sits, chosen to stay clear of the fish and the chapter card. */
  side: "left" | "right";
  edge: "top" | "bottom";
  onClose: () => void;
}

/** Species detail panel: a small, non-modal dialog that is easy to dismiss. */
export default function FishDetails({ info, side, edge, onClose }: FishDetailsProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, info.id]);

  return (
    <aside id="fish-details" className="fish-details" data-side={side} data-edge={edge} role="dialog" aria-labelledby="fish-details-title">
      <header className="fish-details__head">
        <span className={`species__swatch species__swatch--${info.id}`} aria-hidden="true" />
        <div>
          <h3 id="fish-details-title" className="fish-details__name">
            {info.name}
          </h3>
          <p className="fish-details__sci">
            <i lang="la">{info.scientific}</i>
          </p>
        </div>
        <button ref={closeRef} type="button" className="fish-details__close" onClick={onClose} aria-label={`Close ${info.name} details`}>
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <dl className="fish-details__list">
        <div>
          <dt>Appearance</dt>
          <dd>{info.appearance}</dd>
        </div>
        <div>
          <dt>Markings &amp; colour</dt>
          <dd>{info.markings}</dd>
        </div>
        <div>
          <dt>Habitat &amp; behaviour</dt>
          <dd>{info.habitat}</dd>
        </div>
      </dl>
      <a className="fish-details__more" href={info.href}>
        Full {info.name.toLowerCase()} guide <span aria-hidden="true">→</span>
      </a>
    </aside>
  );
}
