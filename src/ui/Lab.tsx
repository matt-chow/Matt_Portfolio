import { useMemo, useState, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useOpenDetail } from './App';
import { Slider, Toggle } from './Controls';
import { inYear, milestones, smoothPath, type Lane, type Milestone } from './labData';

const LANES: { id: Lane; label: string; tone: string }[] = [
  { id: 'experience', label: 'Experience', tone: 'var(--signal)' },
  { id: 'projects', label: 'Projects', tone: 'var(--mint)' },
  { id: 'research', label: 'Research', tone: 'var(--amber)' },
  { id: 'skills', label: 'Technologies', tone: 'var(--ink-3)' },
];
const laneOf = (id: Lane) => LANES.find((l) => l.id === id)!;

export function Lab() {
  return (
    <div className="page lab">
      <div className="page-head">
        <div>
          <h1>Lab</h1>
          <p className="muted">Career and projects on one timeline, read from the dates written on each card.</p>
        </div>
      </div>
      <div className="lab-body scroll-y">
        <Professional />
      </div>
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
