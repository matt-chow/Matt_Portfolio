import { describe, expect, it } from 'vitest';
import { initialState } from '../src/engine/state';
import { collectorStats, inYear, milestones, parseSpan, smoothPath } from '../src/ui/labData';

const now = new Date(2026, 10, 23); // Nov 2026

describe('lab timeline', () => {
  it('reads the date formats the manifest uses, without guessing a month it was not given', () => {
    expect(parseSpan('May – Aug 2026 · Toronto', now)).toEqual({ start: 2026 + 4 / 12, end: 2026 + 8 / 12, monthly: true, ongoing: false });
    expect(parseSpan('Sept 2020 – Feb 2021', now)).toEqual({ start: 2020 + 8 / 12, end: 2021 + 2 / 12, monthly: true, ongoing: false });
    expect(parseSpan('Since Oct 2023 · President from May 2026', now)).toMatchObject({ start: 2023 + 9 / 12, end: 2026 + 11 / 12, ongoing: true });
    expect(parseSpan('Hack the North 2026 · 2nd Place', now)).toEqual({ start: 2026, end: 2027, monthly: false, ongoing: false });
    expect(parseSpan('Significance 21(3), 6–9 · 2024', now)).toMatchObject({ start: 2024, end: 2025 });
    expect(parseSpan('Open source · CRAN', now)).toBeNull();
  });

  it('places every lab card from its own text and leaves undated ones undated', () => {
    const ms = milestones(now);
    const by = (id: string) => ms.find((m) => m.card.id === id)!;
    expect(by('energy').lane).toBe('experience');
    expect(by('cmsac')).toMatchObject({ lane: 'research', when: { start: 2025, end: 2026 } });
    expect(by('rvolleydata').when).toBeNull();
    expect(ms.filter((m) => m.lane === 'skills').every((m) => m.when === null)).toBe(true);
    expect(ms.some((m) => m.card.pack === 'personal' || m.card.pack === 'starter')).toBe(false);
    expect(inYear(by('macpc'), 2021) && inYear(by('macpc'), 2020) && !inYear(by('macpc'), 2022)).toBe(true);
  });

  it('draws a curve that only moves forward', () => {
    expect(smoothPath([[0, 0], [10, 5]])).toBe('M0,0 C5,0 5,5 10,5');
  });

  it('collector stats read the save as recorded and leave it untouched', () => {
    const s = initialState();
    s.discovered = { 'energy|common': 1, 'energy|rare': 3, 'tpa|common': 2 };
    s.stacks = { 'energy|common': 3, 'tpa|common': 1 };
    s.slabs = [{ id: 'x', cardId: 'energy', tier: 'rare', grade: 10, at: 4 }];
    s.opened = { experience: 2 };
    const before = JSON.stringify(s);
    const c = collectorStats(s);
    const exp = c.byPack.find((p) => p.pack.id === 'experience')!;
    expect(exp).toMatchObject({ cardsFound: 2, variantsFound: 3, opened: 2 });
    expect(exp.copies.map((x) => x.count)).toEqual([4, 0, 1, 0, 0]);
    expect(c.byPack.find((p) => p.pack.id === 'starter')!.opened).toBe(0);
    expect(c.grades.find((g) => g.grade === 10)!.count).toBe(1);
    expect(c.duplicates).toEqual([{ cardId: 'energy', tier: 'common', extra: 2 }]);
    expect(c.discoveries).toEqual([1, 2, 3]);
    expect(JSON.stringify(s)).toBe(before);
  });
});
