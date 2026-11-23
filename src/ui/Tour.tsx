import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { packById } from '../engine/packs';
import { endTour, TOUR, tourPast } from '../engine/state';
import { act, useStore } from '../store';
import { sfx } from '../sound';
import { useTilt } from './Card';
import { PackArt } from './Pack';
import { go } from './App';
import type { PackId } from '../content/manifest';

// The stack deals once per visit (and again on replay); coming back from an opening it only settles forward.
let dealt = false;
export const redeal = () => void (dealt = false);

// Set when the introduction ends, so the carousel that replaces it can welcome the visitor once.
let finished = false;
export const markTourFinished = () => void (finished = true);
export function takeTourFinished() {
  const was = finished;
  finished = false;
  return was;
}

/** Each pack keeps its own small skew, so the stack reads as hand-placed and nothing jiggles as it advances. */
const SKEW = [-1.6, 2.2, -2.6, 1.2];
const pose = (id: PackId, depth: number) => ({
  x: depth * 7,
  y: depth * -11,
  rotate: depth ? SKEW[TOUR.indexOf(id)] : -0.6,
  scale: 1 - depth * 0.035,
  opacity: depth > 3 ? 0 : 1,
});

/**
 * First visit: the four essential packs dealt onto the surface, top pack first in line. Selecting it lifts it toward you and
 * hands over to the normal opening; skipping slides it aside, unopened.
 */
export function TourStack({ onFinish }: { onFinish(): void }) {
  const s = useStore();
  const reduce = useReducedMotion();
  const rest = TOUR.slice(s.tour);
  const [dealing, setDealing] = useState(() => !dealt && !reduce);
  const [lifting, setLifting] = useState(false);
  const tilt = useRef<HTMLDivElement>(null);
  useTilt(tilt, !lifting);
  const shown = useRef(rest[0]);
  if (rest[0]) shown.current = rest[0]; // once the tour ends, the stack fades out still showing its last pack
  const top = packById.get(shown.current)!;
  const step = Math.min(s.tour + 1, TOUR.length);
  const dealMs = 260;

  useEffect(() => {
    dealt = true;
    if (!dealing) return;
    const steps = rest.map((_, i) => window.setTimeout(() => sfx.tick(), i * dealMs + 380));
    const done = window.setTimeout(() => setDealing(false), rest.length * dealMs + 700);
    return () => [...steps, done].forEach(clearTimeout);
  }, []); // one deal per mount

  const open = () => {
    if (lifting) return;
    sfx.detent();
    if (reduce) return go(`/open/${top.id}?tour`);
    setLifting(true);
  };
  const skip = () => {
    const last = s.tour === TOUR.length - 1;
    act((x) => tourPast(x, top.id));
    if (last) onFinish();
  };
  const skipAll = () => {
    act(endTour);
    onFinish();
  };

  return (
    <section className="tour" aria-label="Introduction">
      <div className="tour-bar">
        <p className="tour-step">
          Introduction <span className="muted">· {step} of {TOUR.length}</span>
        </p>
        <button className="btn btn-quiet tour-skip-all" onClick={skipAll}>Skip introduction</button>
      </div>
      <div className="tour-stack" data-lifting={lifting || undefined}>
        <AnimatePresence initial={false}>
          {rest
            .map((id, depth) => {
              const p = packById.get(id)!;
              const at = pose(id, depth);
              const order = rest.length - 1 - depth; // the deepest pack is dealt first, Starter lands last, on top
              const isTop = depth === 0;
              return (
                <motion.div
                  key={id}
                  className={`tour-pack ${isTop ? 'is-top' : ''}`}
                  style={{ zIndex: 10 - depth }}
                  initial={dealing ? { x: at.x - 30, y: at.y - 160, rotate: at.rotate * 4 - 6, scale: 1.12, opacity: 0 } : reduce ? false : pose(id, depth + 1)}
                  animate={
                    isTop && lifting
                      ? { x: 0, y: -24, rotate: 0, scale: 1.1, opacity: 1 }
                      : dealing
                        ? { ...at, y: [at.y - 160, at.y + 2, at.y], scaleY: [1.12, 0.975, 1], scaleX: [1.12, 1.01, 1], opacity: [0, 1, 1] }
                        : at
                  }
                  exit={reduce ? { opacity: 0 } : { x: 320, y: 40, rotate: 14, opacity: 0, transition: { duration: 0.45, ease: [0.45, 0, 0.2, 1] } }}
                  transition={
                    isTop && lifting
                      ? { duration: 0.38, ease: [0.2, 0.8, 0.2, 1] }
                      : dealing
                        ? { delay: order * (dealMs / 1000), duration: 0.5, times: [0, 0.8, 1], ease: [0.3, 0, 0.2, 1] }
                        : { duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }
                  }
                  onAnimationComplete={isTop && lifting ? () => go(`/open/${top.id}?tour`) : undefined}
                  aria-hidden={isTop ? undefined : true}
                >
                  {isTop ? (
                    <button className="tour-top" onClick={open} aria-label={`Open the ${p.name} pack. ${p.tagline}`}>
                      <div ref={tilt} className="pack-tilt">
                        <PackArt pack={p} />
                      </div>
                    </button>
                  ) : (
                    <PackArt pack={p} />
                  )}
                </motion.div>
              );
            })
            .reverse()}
        </AnimatePresence>
      </div>
      <div className="tour-meta" aria-live="polite">
        <h2>{top.name}</h2>
        <p>{top.tagline}</p>
        <p className="row center">
          <button className="btn" onClick={open}>Open {top.name}</button>
          <button className="btn btn-quiet" onClick={skip}>Skip this pack</button>
        </p>
      </div>
    </section>
  );
}
