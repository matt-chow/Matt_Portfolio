import { useId, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { sfx } from '../sound';

/**
 * Physical controls: one geometry and one light direction (top left). Each plays a detent on every discrete step it
 * passes through, and nothing on render, so a keyboard user hears the same feedback as a pointer user.
 */

type Stop<T> = { value: T; label: string };

/** A recessed track with a raised handle, built on a native range input so keyboard, touch and screen readers work as is. */
export function Slider<T>({ label, stops, value, onChange, format }: { label: string; stops: Stop<T>[]; value: T; onChange: (v: T) => void; format?: (s: Stop<T>) => string }) {
  const id = useId();
  const i = Math.max(0, stops.findIndex((s) => s.value === value));
  const pct = stops.length > 1 ? (i / (stops.length - 1)) * 100 : 0;
  return (
    <div className="slider" style={{ '--pct': `${pct}%` } as CSSProperties}>
      <label htmlFor={id} className="ctl-label">{label}</label>
      <input
        id={id}
        type="range"
        min={0}
        max={stops.length - 1}
        step={1}
        value={i}
        aria-valuetext={format ? format(stops[i]) : stops[i].label}
        onChange={(e) => {
          onChange(stops[+e.target.value].value);
          sfx.detent(); // after the change, so a volume slider previews its new level
        }}
      />
      <ol className="slider-stops" aria-hidden="true">
        {stops.map((s, k) => (
          <li key={s.label} className={k === i ? 'on' : undefined} style={{ '--at': `${stops.length > 1 ? (k / (stops.length - 1)) * 100 : 0}%` } as CSSProperties}>
            {s.label}
          </li>
        ))}
      </ol>
    </div>
  );
}

const SWEEP = 270; // degrees the knob travels from first to last detent, centred on twelve o'clock

/**
 * A rotary encoder with discrete detents. Drag around it, tap a scale label, or use the arrow keys;
 * it snaps to the nearest detent and turns there with a short eased rotation, never past it.
 */
export function Rotary<T>({ label, stops, value, onChange }: { label: string; stops: Stop<T>[]; value: T; onChange: (v: T) => void }) {
  const knob = useRef<HTMLDivElement>(null);
  const i = Math.max(0, stops.findIndex((s) => s.value === value));
  const n = stops.length;
  const angleOf = (k: number) => (n > 1 ? -SWEEP / 2 + (k / (n - 1)) * SWEEP : 0);
  const set = (k: number) => {
    k = Math.min(n - 1, Math.max(0, k));
    if (k === i) return;
    sfx.detent();
    onChange(stops[k].value);
  };
  const fromPointer = (e: PointerEvent) => {
    const r = knob.current!.getBoundingClientRect();
    const a = (Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180) / Math.PI;
    if (Math.abs(a) > SWEEP / 2 + 20) return; // the dead zone at the bottom: hold the current detent
    set(Math.round(((a + SWEEP / 2) / SWEEP) * (n - 1)));
  };
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    set(to);
  };
  return (
    <div className="rotary">
      <div
        ref={knob}
        className="rotary-knob"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={i}
        aria-valuetext={stops[i].label}
        style={{ '--a': `${angleOf(i)}deg` } as CSSProperties}
        onKeyDown={onKey}
        onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), fromPointer(e))}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && fromPointer(e)}
      >
        <span className="rotary-cap" aria-hidden="true" />
      </div>
      {/* Scale labels sit around the knob and are buttons too, so any position is one tap away. */}
      <ol className="rotary-scale">
        {stops.map((s, k) => (
          <li key={s.label} style={{ '--a': `${angleOf(k)}deg` } as CSSProperties}>
            <button type="button" tabIndex={-1} aria-hidden="true" className={k === i ? 'on' : undefined} onClick={() => set(k)}>
              {s.label}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A mechanical toggle: a lever that throws across a recessed slot. */
export function Toggle({ checked, onChange, children, tone }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; tone?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="toggle" style={tone ? ({ '--tone': tone } as CSSProperties) : undefined} onClick={() => onChange(!checked)}>
      <span className="toggle-slot" aria-hidden="true"><span className="toggle-lever" /></span>
      <span className="toggle-text">{children}</span>
    </button>
  );
}
