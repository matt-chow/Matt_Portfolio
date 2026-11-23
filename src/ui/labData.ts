import { cards, type CardContent } from '../content/manifest';
import { cardsInPack, packs, parseKey, variantKey } from '../engine/packs';
import type { Grade, State } from '../engine/state';
import { category } from './Collection';

/**
 * Lab timeline: every position comes from the dates already written on a card (kicker, then subtitle, then title).
 * Nothing is estimated. A card with only a year sits on that year without a month; a card with no date is listed as undated.
 */

export type Lane = 'experience' | 'projects' | 'research' | 'skills';
export type Span = { start: number; end: number; monthly: boolean; ongoing: boolean }; // in fractional years
export type Milestone = { card: CardContent; lane: Lane; when: Span | null; dateText?: string }; // dateText: the words the date was read from

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const TOKEN = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?(?:\s+((?:19|20)\d{2}))?|\b((?:19|20)\d{2})\b/g;

/** Reads "May – Aug 2026", "Sept 2020 – Feb 2021", "Since Oct 2023", "Hack the North 2026" and the like. */
export function parseSpan(text: string, now: Date): Span | null {
  const toks = [...text.matchAll(TOKEN)].map((m) => ({
    month: m[1] ? MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) : undefined,
    year: m[2] || m[3] ? Number(m[2] ?? m[3]) : undefined,
  }));
  // A month written without its year shares the next year given: "May – Aug 2026".
  for (let i = toks.length - 2; i >= 0; i--) toks[i].year ??= toks[i + 1].year;
  const dated = toks.filter((t): t is { month: number | undefined; year: number } => t.year !== undefined);
  if (!dated.length) return null;
  const first = dated[0];
  const ongoing = /present|since/i.test(text);
  const last = ongoing ? { year: now.getFullYear(), month: now.getMonth() } : dated[dated.length - 1];
  const monthly = first.month !== undefined;
  return {
    start: first.year + (first.month ?? 0) / 12,
    end: last.year + (last.month !== undefined ? (last.month + 1) / 12 : 1),
    monthly,
    ongoing,
  };
}

const LANE: Partial<Record<ReturnType<typeof category>, Lane>> = { experience: 'experience', projects: 'projects', research: 'research', skills: 'skills' };

export function milestones(now = new Date()): Milestone[] {
  return cards.flatMap((card) => {
    const lane = LANE[category(card)];
    if (!lane) return [];
    const text = [card.kicker, card.subtitle, card.title].find((t) => t && /\b(19|20)\d{2}\b/.test(t));
    return [{ card, lane, when: text ? parseSpan(text, now) : null, dateText: text }];
  });
}

/** Whether a milestone overlaps calendar year y. */
export const inYear = (m: Milestone, y: number) => !!m.when && m.when.start < y + 1 && m.when.end > y;

/**
 * A smooth path through points ordered by x. Control points sit at each horizontal midpoint,
 * so the curve never runs backwards or overshoots past a point vertically.
 */
export function smoothPath(pts: [number, number][]): string {
  if (!pts.length) return '';
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  return d;
}

/**
 * Collector: read-only views of the save. Only what the save records is shown; per-opening history is not stored,
 * so pack openings are totals and nothing else.
 */
export function collectorStats(s: State) {
  const byPack = packs.map((p) => {
    const ids = cardsInPack(p.id).map((c) => c.id);
    const has = (key: string) => ids.includes(parseKey(key).cardId);
    const keys = Object.keys(s.discovered).filter(has);
    const copies = p.tiers.map((t) => {
      const stack = ids.reduce((n, id) => n + (s.stacks[variantKey(id, t.id)] ?? 0), 0);
      return { tier: t, count: stack + s.slabs.filter((x) => x.tier === t.id && ids.includes(x.cardId)).length };
    });
    return {
      pack: p,
      cards: ids.length,
      cardsFound: new Set(keys.map((k) => parseKey(k).cardId)).size,
      variants: ids.length * p.tiers.length,
      variantsFound: keys.length,
      copies,
      opened: s.opened[p.id] ?? 0,
    };
  });
  const grades = (['misprint', 8, 9, 10] as Grade[]).map((g) => ({ grade: g, count: s.slabs.filter((x) => x.grade === g).length }));
  const duplicates = Object.entries(s.stacks)
    .filter(([, n]) => n > 1)
    .map(([key, n]) => ({ ...parseKey(key), extra: n - 1 }))
    .sort((a, b) => b.extra - a.extra);
  const discoveries = Object.values(s.discovered).sort((a, b) => a - b);
  return { byPack, grades, duplicates, discoveries };
}
