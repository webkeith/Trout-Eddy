"use client";

import dynamic from "next/dynamic";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import ChapterNav from "@/components/ChapterNav";
import FishDetails from "@/components/FishDetails";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScrollProgress } from "@/hooks/useScrollProgress";
import { chapters, destinations, methods, species, type ChapterCopy, type TroutSpecies } from "@/lib/content";
import { TROUT_ROSTER } from "@/lib/dive/roster";
import { CHAPTER_RANGES, SPECIES_STAGES, speciesAnchorVh, speciesStageAt } from "@/lib/dive/timeline";

const LakeCanvas = dynamic(() => import("@/components/LakeCanvas"), { ssr: false });

type StageMode = "loading" | "webgl" | "fallback";

interface Selection {
  /** A specific trout, or null when details were opened from the chapter card. */
  fishId: string | null;
  species: TroutSpecies;
  open: boolean;
  edge: "top" | "bottom";
}

const speciesById = Object.fromEntries(species.map((s) => [s.id, s])) as Record<TroutSpecies, (typeof species)[number]>;

function Ctas({ chapter }: { chapter: ChapterCopy }) {
  if (!chapter.ctas.length) return null;
  return (
    <div className="chapter__ctas">
      {chapter.ctas.map((c) => (
        <a key={c.label} href={c.href} className={`btn btn--${c.variant}`}>
          {c.label}
        </a>
      ))}
    </div>
  );
}

/** Open Water: which species is swimming now, with links to jump between them. */
function SpeciesStepper({ active, interactive, onDetails }: { active: number; interactive: boolean; onDetails: (s: TroutSpecies) => void }) {
  const current = active >= 0 ? speciesById[SPECIES_STAGES[active].species] : null;
  return (
    <div className="stepper">
      <ol className="stepper__list" aria-label="Trout species, in order">
        {SPECIES_STAGES.map((st, i) => {
          const info = speciesById[st.species];
          return (
            <li key={st.species}>
              <a href={`#species-${st.species}`} className="stepper__item" aria-current={i === active ? "step" : undefined}>
                <span className="stepper__num" aria-hidden="true">
                  {i + 1}
                </span>
                {info.name.replace(" trout", "")}
                <span className="visually-hidden"> trout</span>
              </a>
            </li>
          );
        })}
      </ol>
      <div className="stepper__now" aria-live="polite">
        {current ? (
          <>
            <span className={`species__swatch species__swatch--${current.id}`} aria-hidden="true" />
            <p>
              <strong>{current.name}</strong> <i lang="la">{current.scientific}</i>
              <span className="stepper__cue">{current.cue}.</span>
            </p>
          </>
        ) : (
          <p className="stepper__hint">Scroll to meet four trout species, one at a time.</p>
        )}
      </div>
      {current && (
        <button type="button" className="stepper__details" onClick={() => onDetails(current.id)} aria-haspopup="dialog">
          {interactive ? "Select a trout, or read its details here" : `About the ${current.name.toLowerCase()}`}
        </button>
      )}
    </div>
  );
}

function ChapterExtra({ chapter }: { chapter: ChapterCopy }) {
  if (chapter.id === "lakebed") {
    return (
      <ul className="methods" aria-label="Fishing methods">
        {methods.map((m) => (
          <li key={m.label}>
            <a href={m.href}>{m.label}</a>
          </li>
        ))}
      </ul>
    );
  }
  if (chapter.id === "next") {
    return (
      <ul className="next-links">
        {destinations.map((d) => (
          <li key={d.label}>
            <a href={d.href}>
              {d.label}
              <span aria-hidden="true">→</span>
            </a>
          </li>
        ))}
      </ul>
    );
  }
  return null;
}

export default function DiveExperience() {
  const listeners = useRef(new Set<(p: number) => void>());
  const [stage, setStage] = useState(-1);
  const stageRef = useRef(-1);
  const emit = useCallback((p: number) => {
    listeners.current.forEach((fn) => fn(p));
    const next = speciesStageAt(p);
    if (next !== stageRef.current) {
      stageRef.current = next;
      setStage(next);
    }
  }, []);
  const subscribe = useCallback((fn: (p: number) => void) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  const { ref, getProgress, chapter, inView } = useScrollProgress(emit);
  const { reduced, toggle } = useReducedMotion();
  const [mode, setMode] = useState<StageMode>("loading");
  const [fishRoot, setFishRoot] = useState<HTMLDivElement | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const pointerType = useRef("mouse");
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.add("js");
  }, []);

  const onReady = useCallback(() => setMode("webgl"), []);
  const onUnavailable = useCallback((reason: string) => {
    console.info(`[dive] using illustrated fallback (${reason})`);
    setMode("fallback");
  }, []);

  const close = useCallback(() => {
    setSelection(null);
    const el = returnFocus.current;
    returnFocus.current = null;
    if (el && el.isConnected && el.style.visibility !== "hidden") el.focus({ preventScroll: true });
  }, []);

  // Moving on to another species or chapter clears the selection.
  useEffect(() => {
    returnFocus.current = null;
    setSelection(null);
  }, [stage, chapter]);

  const onFishClick = (id: string, sp: TroutSpecies, el: HTMLButtonElement) => {
    const rect = el.getBoundingClientRect();
    const edge: Selection["edge"] = rect.top + rect.height / 2 < window.innerHeight * 0.46 ? "bottom" : "top";
    const same = selection?.fishId === id;
    returnFocus.current = el;
    if (pointerType.current === "touch") {
      // Touch: first tap selects and shows the name; tapping the selected fish opens or closes details.
      setSelection(same ? { fishId: id, species: sp, open: !selection.open, edge } : { fishId: id, species: sp, open: false, edge });
    } else if (same && selection.open) {
      close();
    } else {
      setSelection({ fishId: id, species: sp, open: true, edge });
    }
  };

  const onCardDetails = (sp: TroutSpecies) => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    setSelection((cur) => (cur?.open && cur.species === sp && cur.fishId === null ? null : { fishId: null, species: sp, open: true, edge: "bottom" }));
  };

  const activeChapter = chapters[chapter] ?? chapters[0];
  const activeId = CHAPTER_RANGES[chapter]?.id ?? "shoreline";

  return (
    <>
      <button type="button" className="motion-toggle" onClick={toggle} aria-pressed={reduced} data-visible={inView}>
        <span aria-hidden="true" className="motion-toggle__icon" data-reduced={reduced} />
        {reduced ? "Motion reduced" : "Reduce motion"}
      </button>

      <section id="dive" ref={ref} className="dive" aria-label="A descent through a trout lake">
        <div className="stage" data-mode={mode} data-chapter={activeId} aria-hidden="true">
          <div className="stage__fallback">
            {CHAPTER_RANGES.map((c) => (
              <span key={c.id} className={`stage__layer stage__layer--${c.id}`} data-on={c.id === activeId} />
            ))}
            <span className="stage__ray stage__ray--1" />
            <span className="stage__ray stage__ray--2" />
            <span className="stage__ray stage__ray--3" />
          </div>
          {mode !== "fallback" && (
            <LakeCanvas
              getProgress={getProgress}
              reducedMotion={reduced}
              active={inView}
              onReady={onReady}
              onUnavailable={onUnavailable}
              fishRoot={fishRoot}
              selectedFish={selection?.fishId ?? null}
            />
          )}
          <div className="stage__vignette" />
        </div>

        {SPECIES_STAGES.map((st, i) => (
          <span key={st.species} id={`species-${st.species}`} className="species-anchor" style={{ top: `${speciesAnchorVh(i)}vh` }} />
        ))}

        {chapters.map((c, i) => {
          const range = CHAPTER_RANGES[i];
          const isHero = i === 0;
          const Heading = isHero ? "h1" : "h2";
          return (
            <Fragment key={c.id}>
              <article
                id={`chapter-${c.id}`}
                className={`chapter chapter--${c.align} chapter--${c.id}${isHero ? " chapter--hero" : ""}`}
                style={{ minHeight: `${range.weight}vh` }}
                data-active={chapter === i}
                aria-labelledby={`chapter-${c.id}-title`}
              >
                <div className="chapter__card">
                  <p className="chapter__eyebrow">
                    <span className="chapter__depth">{range.depthLabel}</span>
                    {c.eyebrow}
                  </p>
                  <Heading id={`chapter-${c.id}-title`} className={`chapter__title${isHero ? " chapter__title--hero" : ""}`}>
                    {c.title}
                  </Heading>
                  <p className="chapter__body">{c.body}</p>
                  {c.id === "openwater" && <SpeciesStepper active={stage} interactive={mode === "webgl"} onDetails={onCardDetails} />}
                  <ChapterExtra chapter={c} />
                  <Ctas chapter={c} />
                  {isHero && (
                    <a className="scroll-cue" href="#chapter-openwater">
                      <span className="scroll-cue__line" aria-hidden="true" />
                      Scroll to descend
                    </a>
                  )}
                </div>
              </article>

              {/* One button per trout, kept over its fish by the engine. Placed here so it follows Open Water in tab order. */}
              {c.id === "openwater" && mode !== "fallback" && (
                <div className="fish-layer" ref={setFishRoot} data-visible={inView && mode === "webgl"}>
                  {TROUT_ROSTER.map((t) => {
                    const info = speciesById[t.species];
                    const isSelected = selection?.fishId === t.id;
                    const isOpen = isSelected && selection.open;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        className="fish-hit"
                        data-fish={t.id}
                        data-selected={isSelected}
                        style={{ visibility: "hidden" }}
                        aria-label={`${info.name}, fish ${t.ordinal}: ${isOpen ? "hide" : "show"} details`}
                        aria-haspopup="dialog"
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? "fish-details" : undefined}
                        onPointerDown={(e) => {
                          pointerType.current = e.pointerType;
                        }}
                        onKeyDown={() => {
                          pointerType.current = "keyboard";
                        }}
                        onClick={(e) => onFishClick(t.id, t.species, e.currentTarget)}
                      >
                        <span className="fish-hit__ring" aria-hidden="true" />
                        <span className="fish-hit__label" aria-hidden="true">
                          {info.name}
                          {isSelected && !isOpen && <small>Tap again for details</small>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Fragment>
          );
        })}
      </section>

      {selection?.open && (
        <FishDetails info={speciesById[selection.species]} side={activeChapter.align === "right" ? "left" : "right"} edge={selection.edge} onClose={close} />
      )}

      <ChapterNav active={chapter} visible={inView} subscribe={subscribe} />
    </>
  );
}
