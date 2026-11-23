import { useMemo, useState, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cardById } from '../content/manifest';
import { packById } from '../engine/packs';
import { useStore } from '../store';
import { go, useOpenDetail } from './App';
import { Rotary, Slider, Toggle } from './Controls';
import { gradeWord } from './Slab';
import { collectorStats, inYear, milestones, smoothPath, type Lane, type Milestone } from './labData';

const LANES: { id: Lane; label: string; tone: string }[] = [
  { id: 'experience', label: 'Experience', tone: 'var(--signal)' },
  { id: 'projects', label: 'Projects', tone: 'var(--mint)' },
  { id: 'research', label: 'Research', tone: 'var(--amber)' },
  { id: 'skills', label: 'Technologies', tone: 'var(--ink-3)' },
];
const laneOf = (id: Lane) => LANES.find((l) => l.id === id)!;

export function Lab({ mode }: { mode?: string }) {
  const collector = mode === 'collector';
  return (
    <div className="page lab">
      <div className="page-head">
        <div>
          <h1>Lab</h1>
          <p className="muted">
            {collector ? "Your collection, measured from this browser's save. Nothing here changes it." : 'Career and projects on one timeline, read from the dates written on each card.'}
          </p>
        </div>
        <fieldset className="seg">
          <legend className="sr-only">Lab mode</legend>
          <label><input type="radio" name="lab-mode" checked={!collector} onChange={() => go('#/lab')} /><span>Professional</span></label>
          <label><input type="radio" name="lab-mode" checked={collector} onChange={() => go('#/lab/collector')} /><span>Collector</span></label>
        </fieldset>
      </div>
      {collector ? <Collector /> : <div className="lab-body scroll-y"><Professional /></div>}
    </div>
  );
}

// Chart geometry, in SVG units; the SVG scales to its panel.
const W = 960, GUTTER = 112, PAD_R = 16, AXIS = 30, ROW = 22, BAR = 14, LANE_GAP = 18, CH = 7.2; // CH: generous label glyph width, so labels never run off the chart

function Professional() {
  const openDetail = useOpenDetail();
  const reduce = useReducedMotion();
  const all = useMemo(() => milestones(), []);
  const dated = all.filter((m) => m.when);
  const y0 = Math.floor(Math.min(...dated.map((m) => m.when!.start)));
  const y1 = Math.ceil(Math.max(...dated.map((m) => m.when!.end))) - 1;
  const years = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i);
  const [year, setYear] = useState(Math.min(y1, new Date().getFullYear()));
  const [on, setOn] = useState<Record<Lane, boolean>>({ experience: true, projects: true, research: true, skills: true });

  const x = (t: number) => GUTTER + ((t - y0) / (y1 + 1 - y0)) * (W - GUTTER - PAD_R);
  const byStart = (a: Milestone, b: Milestone) => a.when!.start - b.when!.start;

  // One row per item, in start order, so every bar can carry its own label; a curve joins the bar centres.
  let top = AXIS;
  const lanes = LANES.filter((l) => on[l.id]).flatMap((l) => {
    const items = dated.filter((m) => m.lane === l.id).sort(byStart);
    if (!items.length) return [];
    const at = top;
    top += items.length * ROW + LANE_GAP;
    const bars = items.map((m, i) => ({ m, x: x(m.when!.start), w: Math.max(x(m.when!.end) - x(m.when!.start), 10), y: at + i * ROW }));
    const thread = smoothPath(bars.map((b) => [b.x + b.w / 2, b.y + BAR / 2] as [number, number]).sort((a, b) => a[0] - b[0]));
    return [{ ...l, at, bars, thread }];
  });
  const H = Math.max(top - LANE_GAP + 8, AXIS + ROW);

  const shown = all.filter((m) => on[m.lane]);
  const now = shown.filter((m) => inYear(m, year)).sort(byStart);
  const undated = shown.filter((m) => !m.when);
  const datedShown = shown.filter((m) => m.when).sort(byStart);

  return (
    <section className="lab-pro" aria-label="Professional timeline">
      <div className="lab-controls">
        <Slider label="Year" stops={years.map((y) => ({ value: y, label: String(y) }))} value={year} onChange={setYear} />
        <fieldset className="lab-filters">
          <legend className="ctl-label">Show</legend>
          {LANES.map((l) => (
            <Toggle key={l.id} checked={on[l.id]} tone={l.tone} onChange={(v) => setOn({ ...on, [l.id]: v })}>{l.label}</Toggle>
          ))}
        </fieldset>
      </div>

      <div className="lab-panel lab-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Timeline from ${y0} to ${y1}: ${datedShown.length} dated items; ${now.length} in ${year}. The list below and the table view give the same information.`}>
          <motion.rect className="lab-year-band" y={AXIS - 8} height={H - AXIS + 8} initial={false} animate={{ x: x(year), width: x(year + 1) - x(year) }} transition={{ duration: reduce ? 0 : 0.2, ease: [0.2, 0.7, 0.2, 1] }} />
          {years.map((y) => (
            <g key={y} className={y === year ? 'lab-tick on' : 'lab-tick'}>
              <line x1={x(y)} x2={x(y)} y1={AXIS - 6} y2={H} />
              <text x={x(y) + 4} y={AXIS - 14}>{y}</text>
            </g>
          ))}
          {lanes.map((l) => (
            <g key={l.id} style={{ '--tone': l.tone } as CSSProperties}>
              <text className="lab-lane-label" x={0} y={l.at + BAR / 2 + 4}>{l.label}</text>
              <motion.path className="lab-thread" d={l.thread} initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.48, ease: [0.6, 0, 0.3, 1] }} />
              {l.bars.map(({ m, x: bx, w, y }) => {
                const lit = inYear(m, year);
                const right = bx + w + 8 + m.card.title.length * CH < W; // label after the bar, or before it near the right edge
                return (
                  <g key={m.card.id} className={`lab-bar${lit ? ' on' : ''}${m.when!.monthly ? '' : ' year-only'}`} onClick={() => openDetail({ cardId: m.card.id })}>
                    <title>{`${m.card.title} · ${m.dateText}`}</title>
                    <rect x={bx} y={y} width={w} height={BAR} rx={BAR / 2} />
                    <text x={right ? bx + w + 8 : bx - 8} y={y + BAR / 2 + 4} textAnchor={right ? 'start' : 'end'}>{m.card.title}</text>
                  </g>
                );
              })}
            </g>
          ))}
        </svg>
        <p className="lab-legend small muted">
          <span className="lab-key" /> month known <span className="lab-key year-only" /> year only, month not given
        </p>
      </div>

      <div className="lab-lists">
        <section className="lab-panel" aria-labelledby="lab-in-year">
          <h2 id="lab-in-year">In {year}</h2>
          {now.length ? <MilestoneList items={now} /> : <p className="muted small">Nothing dated in {year} for the categories shown.</p>}
        </section>
        {undated.length > 0 && (
          <section className="lab-panel" aria-labelledby="lab-undated">
            <h2 id="lab-undated">Undated</h2>
            <p className="muted small">These cards carry no date, so they are listed rather than plotted.</p>
            <MilestoneList items={undated} />
          </section>
        )}
      </div>

      <details className="lab-panel lab-table">
        <summary>Table view</summary>
        <table>
          <caption className="sr-only">Every dated item on the timeline</caption>
          <thead>
            <tr><th scope="col">Item</th><th scope="col">Category</th><th scope="col">Dates as written</th></tr>
          </thead>
          <tbody>
            {datedShown.map((m) => (
              <tr key={m.card.id}>
                <th scope="row"><button className="linkish" onClick={() => openDetail({ cardId: m.card.id })}>{m.card.title}</button></th>
                <td>{laneOf(m.lane).label}</td>
                <td>{m.dateText}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

function MilestoneList({ items }: { items: Milestone[] }) {
  const openDetail = useOpenDetail();
  return (
    <ul className="lab-list">
      {items.map((m) => (
        <li key={m.card.id} style={{ '--tone': laneOf(m.lane).tone } as CSSProperties}>
          <button onClick={() => openDetail({ cardId: m.card.id })} aria-label={`${m.card.title}, ${laneOf(m.lane).label}${m.dateText ? `, ${m.dateText}` : ''}: open card`}>
            <span className="lab-dot" aria-hidden="true" />
            <span className="lab-item-title">{m.card.title}</span>
            <span className="lab-item-meta">{m.dateText ?? m.card.kicker ?? laneOf(m.lane).label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const VIEWS = [
  { value: 'completion', label: 'Sets' },
  { value: 'rarity', label: 'Rarity' },
  { value: 'packs', label: 'Packs' },
  { value: 'grades', label: 'Grades' },
  { value: 'dupes', label: 'Dupes' },
  { value: 'found', label: 'Found' },
];
const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function Collector() {
  const s = useStore();
  const c = useMemo(() => collectorStats(s), [s]);
  const [view, setView] = useState('completion');
  const sum = (f: (p: (typeof c.byPack)[number]) => number) => c.byPack.reduce((n, p) => n + f(p), 0);
  const readouts = [
    ['Cards found', `${sum((p) => p.cardsFound)}/${sum((p) => p.cards)}`],
    ['Packs opened', sum((p) => p.opened)],
    ['Slabs', s.slabs.length],
    ['Extra copies', c.duplicates.reduce((n, d) => n + d.extra, 0)],
  ] as const;
  const top = (xs: number[]) => Math.max(1, ...xs);
  return (
    <section className="lab-col" aria-label="Collector analytics">
      <dl className="lab-readouts">
        {readouts.map(([k, v]) => (
          <div key={k} className="lab-readout"><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
      <div className="lab-body scroll-y">
        <div className="lab-col-main">
          <div className="lab-panel lab-dial">
            <Rotary label="Chart" stops={VIEWS} value={view} onChange={setView} />
          </div>
          <div className="lab-panel lab-view">
            {view === 'completion' && (
              <Bars title="Set completion" note="Cards found in each pack, and how many of their finishes." rows={c.byPack.map((p) => ({ key: p.pack.id, label: p.pack.name, value: p.cardsFound, max: p.cards, text: `${p.cardsFound}/${p.cards} cards · ${p.variantsFound}/${p.variants} finishes` }))} />
            )}
            {view === 'rarity' && (
              <>
                <h2>Copies by rarity</h2>
                <p className="muted small">Every copy you hold, loose or slabbed, by the finish it was pulled in, common to rarest.</p>
                {c.byPack.map((p) => (
                  <Bars key={p.pack.id} sub={p.pack.name} rows={p.copies.map((x, i) => ({ key: x.tier.id, label: x.tier.label, value: x.count, max: top(p.copies.map((y) => y.count)), text: String(x.count), top: i === p.copies.length - 1 }))} />
                ))}
              </>
            )}
            {view === 'packs' && (
              <>
                <Bars title="Packs opened" note="Total openings of each pack." rows={c.byPack.map((p) => ({ key: p.pack.id, label: p.pack.name, value: p.opened, max: top(c.byPack.map((x) => x.opened)), text: String(p.opened) }))} />
                <p className="lab-na"><b>Opening history: not recorded.</b> The save keeps one total per pack, not a dated log, so there is no openings-over-time chart. That is missing data, not zero.</p>
              </>
            )}
            {view === 'grades' && (
              <Bars title="Grades" note={s.slabs.length ? 'Every slab by the grade it received.' : 'No cards graded yet. Grade one from its detail view.'} rows={c.grades.map((g) => ({ key: String(g.grade), label: g.grade === 'misprint' ? 'Error' : `${g.grade} · ${gradeWord(g.grade)}`, value: g.count, max: top(c.grades.map((x) => x.count)), text: String(g.count) }))} />
            )}
            {view === 'dupes' &&
              (c.duplicates.length ? (
                <Bars
                  title="Duplicates"
                  note={`Loose copies beyond the first of each card and finish${c.duplicates.length > 12 ? '; the 12 largest' : ''}.`}
                  rows={c.duplicates.slice(0, 12).map((d) => {
                    const card = cardById.get(d.cardId);
                    const tier = card && packById.get(card.pack)?.tiers.find((t) => t.id === d.tier)?.label;
                    return { key: `${d.cardId}|${d.tier}`, label: `${card?.title ?? d.cardId} · ${tier ?? d.tier}`, value: d.extra, max: c.duplicates[0].extra, text: `+${d.extra}` };
                  })}
                />
              ) : (
                <>
                  <h2>Duplicates</h2>
                  <p className="muted small">No duplicates yet: every copy you hold is the first of its card and finish.</p>
                </>
              ))}
            {view === 'found' && <Discoveries times={c.discoveries} />}
          </div>
        </div>
      </div>
    </section>
  );
}

type Row = { key: string; label: string; value: number; max: number; text: string; top?: boolean };

/** Horizontal meters. Each row prints its own value, so the list reads the same without the bars. */
function Bars({ title, sub, note, rows }: { title?: string; sub?: string; note?: string; rows: Row[] }) {
  return (
    <div className="lab-bars">
      {title && <h2>{title}</h2>}
      {sub && <h3>{sub}</h3>}
      {note && <p className="muted small">{note}</p>}
      <ul>
        {rows.map((r) => (
          <li key={r.key} className={r.top ? 'top' : undefined}>
            <span className="lab-bar-label">{r.label}</span>
            <span className="lab-meter" aria-hidden="true"><i style={{ '--v': r.max ? r.value / r.max : 0 } as CSSProperties} /></span>
            <span className="lab-bar-value">{r.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const DW = 640, DH = 220, DP = 28;

/** Cumulative finishes discovered, from each one's first-pulled time. */
function Discoveries({ times }: { times: number[] }) {
  const reduce = useReducedMotion();
  if (!times.length) {
    return (
      <>
        <h2>Discoveries over time</h2>
        <p className="muted small">Nothing discovered yet. Each new card and finish lands here with the time it was first pulled.</p>
      </>
    );
  }
  // Pulls from one opening share a moment; collapse them into one step.
  const steps: { t: number; n: number }[] = [];
  times.forEach((t, i) => (steps.at(-1)?.t === t ? (steps.at(-1)!.n = i + 1) : steps.push({ t, n: i + 1 })));
  const t0 = steps[0].t, t1 = steps.at(-1)!.t, total = times.length;
  const x = (t: number) => (t1 === t0 ? DW / 2 : DP + ((t - t0) / (t1 - t0)) * (DW - DP * 2));
  const y = (n: number) => DH - DP - (n / total) * (DH - DP * 2);
  const pts = steps.map((p) => [x(p.t), y(p.n)] as [number, number]);
  return (
    <>
      <h2>Discoveries over time</h2>
      <p className="muted small">{total} finishes found across {steps.length} {steps.length === 1 ? 'moment' : 'moments'}, from {when(t0)}{t1 > t0 ? ` to ${when(t1)}` : ''}.</p>
      <svg className="lab-found" viewBox={`0 0 ${DW} ${DH}`} role="img" aria-label={`Cumulative discoveries rising to ${total}. The table view lists each step.`}>
        <line className="lab-axis" x1={DP} x2={DW - DP} y1={DH - DP} y2={DH - DP} />
        <line className="lab-axis" x1={DP} x2={DP} y1={DP} y2={DH - DP} />
        <text className="lab-axis-label" x={DP + 6} y={DP + 4}>{total}</text>
        <motion.path className="lab-found-line" d={smoothPath(pts)} initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.48, ease: [0.6, 0, 0.3, 1] }} />
        {pts.map(([px, py], i) => <circle key={i} cx={px} cy={py} r={3.5} className="lab-found-dot" />)}
      </svg>
      <details className="lab-table">
        <summary>Table view</summary>
        <table>
          <thead><tr><th scope="col">First pulled</th><th scope="col">Total found</th></tr></thead>
          <tbody>{steps.map((p) => <tr key={p.t}><td>{when(p.t)}</td><td>{p.n}</td></tr>)}</tbody>
        </table>
      </details>
    </>
  );
}
