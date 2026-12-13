import { getState } from './store';

// Synthesized effects: no audio files to load. The context is created lazily,
// so nothing plays until a user gesture has triggered a sound call.
let ctx: AudioContext | undefined;

function audio() {
  if (!getState().settings.volume || typeof AudioContext === 'undefined') return;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Master gain at full volume. The default (7) plays every effect at 2.5x its tuned level. */
const BOOST = 2.5 / 0.7;
let master: GainNode | undefined;

/**
 * Every effect plays through one master gain, set from the current volume each time a sound starts, then a limiter,
 * so stacked reveal notes at the top of the slider squash instead of clipping.
 */
function bus(a: AudioContext) {
  if (!master) {
    const limit = a.createDynamicsCompressor();
    limit.threshold.value = -3;
    limit.knee.value = 0;
    limit.ratio.value = 20;
    limit.attack.value = 0.002;
    limit.release.value = 0.1;
    (master = a.createGain()).connect(limit).connect(a.destination);
  }
  master.gain.value = (getState().settings.volume / 10) * BOOST;
  return master;
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = 'sine', gain = 0.08) {
  const a = audio();
  if (!a) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(gain, a.currentTime + at);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + at + dur);
  o.connect(g).connect(bus(a));
  o.start(a.currentTime + at);
  o.stop(a.currentTime + at + dur);
}

function noise(dur: number, from: number, to: number, gain = 0.12) {
  const a = audio();
  if (!a) return;
  const buf = a.createBuffer(1, a.sampleRate * dur, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource();
  const f = a.createBiquadFilter();
  const g = a.createGain();
  src.buffer = buf;
  f.type = 'bandpass';
  f.frequency.setValueAtTime(from, a.currentTime);
  f.frequency.exponentialRampToValueAtTime(to, a.currentTime + dur);
  g.gain.value = gain;
  src.connect(f).connect(g).connect(bus(a));
  src.start();
}

/**
 * One shaped puff of fresh noise. The highpass strips the body (thin laminated film has none), the bandpass sets its sheen,
 * and the envelope rises from and decays to silence so nothing clicks.
 */
function puff(dur: number, freq: number, q: number, gain: number, { at = 0, attack = 0.002, hp = 1800 } = {}) {
  const a = audio();
  if (!a) return;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  buf.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1));
  const src = a.createBufferSource();
  const hi = a.createBiquadFilter();
  const band = a.createBiquadFilter();
  const g = a.createGain();
  const t = a.currentTime + at;
  src.buffer = buf;
  src.playbackRate.value = 0.94 + Math.random() * 0.12; // no two identical
  hi.type = 'highpass';
  hi.frequency.value = hp;
  band.type = 'bandpass';
  band.frequency.value = freq;
  band.Q.value = q;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(hi).connect(band).connect(g).connect(bus(a));
  src.start(t);
  src.stop(t + dur + 0.02);
}

/** Sparse random ticks: the fine crackle of a laminate seam letting go, about `rate` per second at normal speed. */
function crackleBuffer(a: AudioContext, dur: number, rate: number, len = 0.0005) {
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  const tick = Math.ceil(a.sampleRate * len);
  for (let n = 0; n < dur * rate; n++) {
    const at = Math.floor(Math.random() * (d.length - tick));
    const amp = (0.25 + Math.random() * 0.75) * (Math.random() < 0.5 ? -1 : 1);
    for (let i = 0; i < tick; i++) d[at + i] += amp * (Math.random() * 2 - 1) * (1 - i / tick);
  }
  return buf;
}

/**
 * Tear tuning. `volume`: overall level. `body`: the mid-range crinkle under the crisp zip (0 = thinnest film, 1 = medium
 * laminate; nothing goes below 900 Hz either way). `brightness`: scales the zip's pitch (1 = as tuned).
 */
export const TEAR = { volume: 0.12, body: 0.7, brightness: 1 };

type Voice = { a: AudioContext; out: GainNode; band: BiquadFilterNode; crackle: AudioBufferSourceNode; hiss: AudioBufferSourceNode; grit: AudioBufferSourceNode; body: GainNode; idle?: number };
let voice: Voice | undefined;

function startVoice(a: AudioContext): Voice {
  const hiss = a.createBufferSource();
  hiss.buffer = a.createBuffer(1, a.sampleRate * 3, a.sampleRate);
  hiss.buffer.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1));
  const crackle = a.createBufferSource();
  crackle.buffer = crackleBuffer(a, 2.3, 420); // loop lengths differ, so the mix never repeats on a short cycle
  hiss.loop = crackle.loop = true;
  const hissGain = a.createGain();
  hissGain.gain.value = 0.22;
  const hi = a.createBiquadFilter();
  hi.type = 'highpass';
  hi.frequency.value = 2500;
  const band = a.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 0.6;
  band.frequency.value = 5000;
  const out = a.createGain();
  out.gain.value = 0;
  hiss.connect(hissGain).connect(hi);
  crackle.connect(hi);
  hi.connect(band).connect(out).connect(bus(a));
  // Body: coarser, sparser creases of the film itself, kept in the mids (highpass 900) so it adds substance but no bass.
  const grit = a.createBufferSource();
  grit.buffer = crackleBuffer(a, 1.7, 320, 0.0012);
  grit.loop = true;
  const cut = a.createBiquadFilter();
  cut.type = 'highpass';
  cut.frequency.value = 900;
  const mid = a.createBiquadFilter();
  mid.type = 'bandpass';
  mid.Q.value = 0.8;
  mid.frequency.value = 1900;
  const body = a.createGain();
  body.gain.value = 0;
  grit.connect(cut).connect(mid).connect(body).connect(out);
  hiss.start(0, Math.random() * 3);
  crackle.start(0, Math.random() * 2.3);
  grit.start(0, Math.random() * 1.7);
  return { a, out, band, crackle, hiss, grit, body };
}

/**
 * The tear itself, one continuous voice: `force` (0..1, from tear speed) sets its loudness, brightness and how fast the
 * crackle runs, so a slow pull ticks and a fast one zips. Call every frame; 0 glides it out and frees it shortly after.
 */
function tearing(force: number) {
  if (!getState().settings.volume || force < 0.02) force = 0;
  if (!voice) {
    const a = force ? audio() : undefined;
    if (!a) return;
    voice = startVoice(a);
  }
  const v = voice;
  const t = v.a.currentTime;
  v.out.gain.setTargetAtTime(TEAR.volume * force ** 0.5, t, force ? 0.025 : 0.06); // sqrt keeps a slow pull audible
  v.crackle.playbackRate.setTargetAtTime(0.45 + force * 1.6, t, 0.04);
  v.grit.playbackRate.setTargetAtTime(0.6 + force * 1.1, t, 0.04);
  v.body.gain.setTargetAtTime(TEAR.body * 2.4 * (0.7 + 0.3 * force), t, 0.05);
  v.band.frequency.setTargetAtTime((4200 + force * 3800) * TEAR.brightness, t, 0.05);
  if (force) {
    clearTimeout(v.idle);
    v.idle = undefined;
  } else
    v.idle ??= window.setTimeout(() => {
      v.hiss.stop();
      v.crackle.stop();
      v.grit.stop();
      v.out.disconnect();
      if (voice === v) voice = undefined;
    }, 500);
}

let lastKey = 0;
/** Lift for the control sounds (keys and detents) so they read clearly; still below the card and pack sounds. */
const UI = 2.5;
let lastDetent = 0;

/** One detent of a slider or encoder: a tiny dry tick, lighter than a key press, at most one per 28 ms when swept fast. */
function detent() {
  const now = performance.now();
  if (now - lastDetent < 28) return;
  lastDetent = now;
  const v = 0.96 + Math.random() * 0.08;
  puff(0.007, 3900 * v, 1.4, 0.016 * UI, { attack: 0.0004, hp: 1600 });
  tone(2100 * v, 0, 0.012, 'sine', 0.006 * UI);
}

/**
 * A low-profile soft key: a muted, crisp downstroke (filtered tick over a short mid-range knock, nothing below 300 Hz),
 * a fainter release, and a brighter `select` for toggles, tabs and selectors. Quieter than any card or pack sound.
 */
function key(kind: 'press' | 'release' | 'select') {
  const now = performance.now();
  if (now - lastKey < 45) return; // rapid clicks: at most one voice per 45 ms, so presses never stack
  lastKey = now;
  const v = 0.97 + Math.random() * 0.06; // minimal pitch drift so repeats don't sound sampled
  if (kind === 'release') return puff(0.009, 5600 * v, 1.3, 0.007 * UI, { attack: 0.0005, hp: 2400 });
  const bright = kind === 'select';
  puff(0.014, (bright ? 4600 : 3200) * v, 1.1, (bright ? 0.022 : 0.018) * UI, { attack: 0.0006, hp: 1200 });
  tone((bright ? 1760 : 1180) * v, 0, 0.022, 'sine', (bright ? 0.011 : 0.008) * UI);
  tone(330 * v, 0, 0.018, 'sine', 0.012 * UI);
}

const CONTROL = 'button, a.btn, .nav-pill, [role="option"], [role="tab"], label:has(> input[type="radio"]), label:has(> input[type="checkbox"])';
const SELECT = '[aria-pressed], [aria-selected], [aria-checked], [role="option"], [role="tab"], label, .chip';

/**
 * Press feedback for every control, by delegation: it plays on the press itself (pointerdown, or Enter/Space), never on
 * what the click later does, and only for trusted user input, so renders and programmatic clicks stay silent.
 * The revealed card is skipped: its toss has its own sound. Other cards sound like a card being picked up, not a key.
 */
export function installControlSounds(root: Document = document) {
  const control = (e: Event) => {
    const el = e.isTrusted ? (e.target as Element | null)?.closest?.(CONTROL) : null;
    return el && !el.matches(':disabled, [aria-disabled="true"], [aria-hidden="true"], .reveal-card') ? el : undefined;
  };
  const press = (el: Element) => (el.matches('.card-btn') ? pick() : key(el.matches(SELECT) ? 'select' : 'press'));
  root.addEventListener('pointerdown', (e) => {
    const el = e.button === 0 && control(e);
    if (el) press(el);
  });
  root.addEventListener('pointerup', (e) => {
    if (ctx?.state === 'suspended') void ctx.resume(); // touch grants audio only on release, so wake a context the press made
    const el = control(e);
    if (el && !el.matches(`${SELECT}, .card-btn`)) key('release');
  });
  root.addEventListener('keydown', (e) => {
    const el = !e.repeat && (e.key === 'Enter' || e.key === ' ') && control(e);
    if (el) press(el);
  });
}

/** Shimmer: a soft, airy swell of high noise, the sound of the foil catching light. */
const shimmer = (at: number, dur: number, gain: number) => puff(dur, 8200, 0.5, gain, { at, attack: dur * 0.3, hp: 5000 });

let verb: ConvolverNode | undefined;
/** One shared room for the reveal bells: a generated stereo tail of decaying noise, so they ring out instead of stopping dry. */
function hall(a: AudioContext) {
  if (!verb) {
    const len = Math.ceil(a.sampleRate * 2.6);
    const ir = a.createBuffer(2, len, a.sampleRate);
    for (let c = 0; c < 2; c++) ir.getChannelData(c).forEach((_, i, d) => (d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4));
    verb = a.createConvolver();
    verb.buffer = ir;
    const wet = a.createGain();
    wet.gain.value = 0.45;
    verb.connect(wet).connect(bus(a));
  }
  return verb;
}

/**
 * Struck glass: inharmonic partials that each fade faster the higher they sit, a hair of random detune so repeats never
 * sound sampled, placed in the stereo field and sent to the hall.
 */
function bell(freq: number, at: number, dur: number, gain: number, pan = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const out = a.createGain();
  const p = a.createStereoPanner();
  out.gain.value = gain;
  p.pan.value = pan;
  out.connect(p).connect(bus(a));
  p.connect(hall(a));
  for (const [r, g] of [[1, 1], [2.32, 0.4], [4.25, 0.18], [6.63, 0.08]]) {
    if (freq * r > 15000) continue;
    const o = a.createOscillator();
    const e = a.createGain();
    o.frequency.value = freq * r * (1 + (Math.random() - 0.5) * 0.003);
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(g, t + 0.003);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur / r ** 0.7);
    o.connect(e).connect(out);
    o.start(t);
    o.stop(t + dur);
  }
}

/** A warm swell under the big pulls: detuned saws behind a lowpass that opens and closes, from and back to silence. */
function pad(freqs: number[], at: number, dur: number, gain: number) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const lp = a.createBiquadFilter();
  const g = a.createGain();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(300, t);
  lp.frequency.exponentialRampToValueAtTime(2200, t + dur * 0.35);
  lp.frequency.exponentialRampToValueAtTime(400, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lp.connect(g).connect(bus(a));
  g.connect(hall(a));
  for (const f of freqs)
    for (const cents of [-8, 8]) {
      const o = a.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = cents;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur);
    }
}

// D major pentatonic, two octaves up from D5: every reveal note is drawn from it, so consecutive cards make a tune.
const SCALE = [587, 659, 740, 880, 988, 1175, 1319, 1480, 1760, 1976];
const WALK = [0, 2, 1, 3, 2, 4, 3, 5]; // the plain cards step through this, one note per card
let step = 0;

/** Card stock on card stock: a short dry slide off the stack, then the soft tap of it landing in front. */
function deal() {
  const v = 0.95 + Math.random() * 0.1;
  puff(0.11, 1500 * v, 0.7, 0.03, { attack: 0.03, hp: 450 });
  puff(0.018, 2600 * v, 1, 0.045, { at: 0.09, attack: 0.0008, hp: 600 });
  tone(190 * v, 0.09, 0.035, 'sine', 0.05);
}

/** The card flicked away: a crisp edge snap off the thumb, then a short rising whoosh of air. */
function toss() {
  puff(0.012, 5200, 1.2, 0.03, { attack: 0.0005, hp: 2000 });
  noise(0.2, 900, 3800, 0.035);
}

/** A card lifted from the table or binder: a light papery brush and the faint click of its edge. */
function pick() {
  const v = 0.95 + Math.random() * 0.1;
  puff(0.05, 2300 * v, 0.9, 0.028, { attack: 0.012, hp: 700 });
  puff(0.008, 4800 * v, 1.3, 0.02, { at: 0.035, attack: 0.0005, hp: 2000 });
}

export const sfx = {
  // Fingertip on the wrapper: two or three barely-there ticks of film.
  crinkle: () =>
    [0, 1, 2].forEach((k) => Math.random() < 0.8 && puff(0.012 + Math.random() * 0.012, 6500 + Math.random() * 3000, 1.2, 0.012 + Math.random() * 0.01, { at: k * (0.012 + Math.random() * 0.03), attack: 0.001 })),
  tearing,
  // The last of the seam lets go: a short plastic snap, a touch of mid body (scaled by TEAR.body) and no thump under it.
  snap: () => (
    puff(0.05, 4200, 0.8, 0.08, { attack: 0.0015 }),
    puff(0.018, 9500, 1, 0.045, { attack: 0.0005 }),
    puff(0.035, 2000, 1, 0.07 * TEAR.body, { attack: 0.001, hp: 900 })
  ),
  // The loose strip and wrapper flutter: an airy swell, high and quiet.
  rustle: () => (puff(0.42, 7000, 0.6, 0.022, { attack: 0.12 }), puff(0.3, 5200, 0.7, 0.014, { at: 0.14, attack: 0.07 })),
  // The card stack sliding out: soft, dry card stock, lower and smoother than the film.
  slide: () => puff(0.3, 1700, 0.7, 0.035, { attack: 0.09, hp: 500 }),
  // Light escaping the opened pack: a faint airy swell, plus a high fifth (and octave for the top tier) when a top-two card is inside.
  leak: (flash: number) => (
    shimmer(0, 0.9, 0.008 + flash * 0.005),
    [1568, 2349, 3136].slice(0, flash && flash + 1).forEach((f, i) => tone(f, 0.12 + i * 0.09, 0.9, 'sine', 0.011))
  ),
  deal,
  toss,
  pick,
  tick: () => tone(1400, 0, 0.04, 'square', 0.02),
  detent,
  // Rarity suspense: quiet glass notes climbing the scale and quickening, over a swell of foil air, for 0.9 s.
  charge: () => {
    [0, 0.28, 0.5, 0.66, 0.78, 0.86].forEach((at, i) => bell(SCALE[i * 2 % SCALE.length] / 2, at, 0.5, 0.012 + i * 0.003, i % 2 ? 0.3 : -0.3));
    puff(0.95, 8200, 0.5, 0.012, { attack: 0.85, hp: 5000 });
  },
  /**
   * Card reveal by level (see revealLevel), in glass bells ringing in a small hall: 0 one soft note that walks the scale
   * card to card, 1 that note with a fifth and a glint, 2 a rolled add9 chord spread across the stereo field, 3 a fuller
   * maj9 over a warm pad swell, 4 that plus a falling cascade of high sparkles. Every level stays below the tear and snap.
   */
  unveil: (level: number) => {
    const at = 0.06; // as the dealt card lands
    const root = SCALE[WALK[step++ % WALK.length]];
    if (level === 0) return bell(root, at, 1.1, 0.03);
    if (level === 1) return (bell(root, at, 1.3, 0.03, -0.15), bell(root * 1.5, at + 0.07, 1.2, 0.022, 0.15), shimmer(at, 0.45, 0.008));
    const chord = level === 2 ? [587, 880, 1175, 1319] : [294, 587, 740, 880, 1109, 1319];
    chord.forEach((f, i) => bell(f, at + i * 0.045, 1.6 + level * 0.3, 0.026, (i / (chord.length - 1)) * 1.2 - 0.6));
    shimmer(at, 0.6 + level * 0.15, 0.01 + level * 0.003);
    if (level >= 3) pad([147, 220, 294, 370], at, 2.4, 0.018);
    if (level === 4) for (let i = 0; i < 9; i++) bell(SCALE[9 - i] * 2, at + 0.4 + i * 0.065 + Math.random() * 0.02, 0.7, 0.014, Math.random() * 1.4 - 0.7);
  },
  slab: () => (tone(110, 0, 0.25, 'sine', 0.2), noise(0.12, 600, 300, 0.1)),
  medal: () => [784, 988, 1175].forEach((f, i) => tone(f, i * 0.09, 0.5, 'sine', 0.05)),
};
