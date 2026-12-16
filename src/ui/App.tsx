import { createContext, useContext, useEffect, useLayoutEffect, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { achievementById } from '../engine/achievements';
import { setFlag, updateSettings } from '../engine/state';
import { act, onAchievements, useStore } from '../store';
import { sfx } from '../sound';
import { Home } from './Home';
import { Opening } from './Opening';
import { Collection } from './Collection';
import { Medals } from './Medals';
import { IndexPage } from './IndexPage';
import { Lab } from './Lab';
import { CardDetail } from './CardDetail';
import { Slider } from './Controls';
import { Icon } from './Icons';
import type { PackId } from '../content/manifest';

export function parseRoute(hash: string) {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [page = '', arg] = path.split('/');
  return { page, arg, query: new URLSearchParams(query) };
}

export const go = (to: string) => {
  location.hash = to;
};

function useRoute() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => {
      setHash(location.hash);
      window.scrollTo({ top: 0 });
      const main = document.getElementById('main');
      if (main) main.scrollTop = 0;
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return parseRoute(hash);
}

type Detail = { cardId: string; tier?: string } | null;
const DetailCtx = createContext<(d: Detail) => void>(() => {});
export const useOpenDetail = () => useContext(DetailCtx);

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const WAVES = ['M16 9.5a3.5 3.5 0 0 1 0 5', 'M18 7.5a6.5 6.5 0 0 1 0 9', 'M20 5.5a9.5 9.5 0 0 1 0 13'];

const VOLUME_STOPS = Array.from({ length: 11 }, (_, k) => ({ value: k, label: String(k) }));
const volumeText = (v: number) => (v ? `${v * 10}%` : 'off');

/** The volume panel opens in the top layer, pinned under its button. */
function placeVolume(e: MouseEvent<HTMLButtonElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  const panel = document.getElementById('volume')!;
  panel.style.top = `${r.bottom + 8}px`;
  panel.style.right = `${Math.max(16, innerWidth - r.right)}px`;
}

function toggleTheme(e: MouseEvent<HTMLButtonElement>) {
  const root = document.documentElement;
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  const apply = () => {
    root.dataset.theme = next;
    act((s) => setFlag(updateSettings(s, { theme: next }), 'theme'));
  };
  if (!document.startViewTransition || reduce()) return apply();
  const r = e.currentTarget.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(() => flushSync(apply)).ready.then(() =>
    root.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 650, easing: 'cubic-bezier(.3,.7,.2,1)', pseudoElement: '::view-transition-new(root)' },
    ),
  );
}

function Toasts() {
  const [items, setItems] = useState<{ key: number; id: string }[]>([]);
  const [welcome, setWelcome] = useState(false);
  useEffect(() => {
    const on = () => setWelcome(true);
    addEventListener('tour-done', on);
    return () => removeEventListener('tour-done', on);
  }, []);
  useEffect(() => {
    if (!welcome) return;
    const t = setTimeout(() => setWelcome(false), 9000);
    return () => clearTimeout(t);
  }, [welcome]);
  useEffect(
    () =>
      onAchievements((ids) => {
        sfx.medal();
        const added = ids.map((id) => ({ key: Math.random(), id }));
        setItems((xs) => [...xs, ...added]);
        setTimeout(() => setItems((xs) => xs.filter((x) => !added.includes(x))), 4200);
      }),
    [],
  );
  return (
    <div className="toasts" role="status" aria-live="polite">
      <AnimatePresence>
        {welcome && (
          <motion.div key="welcome" className="toast" initial={{ opacity: 0, y: 24, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }} transition={{ type: 'spring', stiffness: 380, damping: 26 }}>
            <span>
              <strong>You've seen the essentials.</strong>
              Explore more or <a href="#/index" onClick={() => setWelcome(false)}>view everything in one place</a>.
            </span>
            <button className="icon-btn toast-close" onClick={() => setWelcome(false)} aria-label="Dismiss">×</button>
          </motion.div>
        )}
        {items.map(({ key, id }) => {
          const a = achievementById.get(id)!;
          return (
            <motion.a
              key={key}
              href="#/medals"
              className="toast"
              initial={{ opacity: 0, y: 24, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40 }}
              transition={{ type: 'spring', stiffness: 380, damping: 26 }}
            >
              <span className={`medal-mini medal-${a.medal}`} aria-hidden="true" />
              <span>
                <strong>Medal unlocked: {a.name}</strong>
                {a.reward && <small>Reward: {a.reward.label}</small>}
              </span>
            </motion.a>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

const NAV = [
  { href: '#/', page: '', label: 'Packs' },
  { href: '#/collection', page: 'collection', label: 'Binder' },
  { href: '#/lab', page: 'lab', label: 'Lab' },
  { href: '#/index', page: 'index', label: 'Portfolio' }, // Medals sit with the header's icon controls
];

export function App() {
  const route = useRoute();
  const s = useStore();
  const [detail, setDetail] = useState<Detail>(null);
  const vol = s.settings.volume;
  // When the introduction ends, Portfolio glows twice to show where everything lives; any interaction stops it.
  const [hint, setHint] = useState(false);
  useEffect(() => {
    const on = () => setHint(true);
    addEventListener('tour-done', on);
    return () => removeEventListener('tour-done', on);
  }, []);
  useEffect(() => {
    if (!hint) return;
    const off = () => setHint(false);
    const t = setTimeout(off, 3400);
    addEventListener('pointerdown', off);
    addEventListener('keydown', off);
    return () => {
      clearTimeout(t);
      removeEventListener('pointerdown', off);
      removeEventListener('keydown', off);
    };
  }, [hint]);
  const owned = Object.values(s.stacks).reduce((a, b) => a + b, 0) + s.slabs.length;

  let page;
  if (route.page === 'open' && route.arg) page = <Opening key={route.arg} packId={route.arg as PackId} quick={route.query.has('quick')} guided={route.query.has('tour')} />;
  else if (route.page === 'collection') page = <Collection tab={route.arg} cat={route.query.get('cat') ?? undefined} />;
  else if (route.page === 'medals') page = <Medals />;
  else if (route.page === 'index') page = <IndexPage />;
  else if (route.page === 'lab') page = <Lab mode={route.arg} />;
  else page = <Home />;

  // Index reads as a document; every other route is a fixed-viewport app (see .css `data-layout`).
  const layout = route.page === 'index' ? 'doc' : 'app';
  useLayoutEffect(() => {
    document.documentElement.dataset.layout = layout;
  }, [layout]);

  return (
    <DetailCtx.Provider value={setDetail}>
      <a className="skip" href="#main" onClick={(e) => (e.preventDefault(), document.getElementById('main')?.focus())}>
        Skip to content
      </a>
      <header className="topbar">
        <a href="#/" className="brand" aria-label="Matthew Chow, home">
          <span className="brand-stamp" aria-hidden="true"><span>MC</span></span>
          <span className="brand-text">
            <strong>Matthew Chow</strong>
            <small>Data science · Applied AI</small>
          </span>
        </a>
        <nav aria-label="Main" className="quicknav">
          {NAV.map((n) => (
            <a key={n.page} href={n.href} className="nav-pill" aria-current={route.page === n.page ? 'page' : undefined} data-binder-target={n.page === 'collection' || undefined} data-hint={(hint && n.page === 'index') || undefined}>
              {n.label}
              {n.page === 'collection' && owned > 0 && <span className="count">{owned}</span>}
            </a>
          ))}
        </nav>
        <div className="controls">
          <a className="icon-btn" href="#/medals" aria-label="Medals" data-tip="Medals" aria-current={route.page === 'medals' ? 'page' : undefined}><Icon name="medal" /></a>
          <button className="icon-btn" popoverTarget="volume" onClick={placeVolume} data-off={!vol || undefined} aria-label={`Volume: ${volumeText(vol)}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9h4l5-4v14l-5-4H4Z" />
              {vol ? WAVES.slice(0, Math.ceil(vol / 3.4)).map((d) => <path key={d} d={d} />) : <path d="m16 9 5 6m0-6-5 6" />}
            </svg>
          </button>
          <div id="volume" popover="auto" className="vol-panel">
            <Slider label="Volume" stops={VOLUME_STOPS} value={vol} onChange={(v) => act((s) => updateSettings(s, { volume: v }))} format={(x) => volumeText(x.value)} />
          </div>
          <button className="icon-btn" onClick={toggleTheme} aria-label="Switch light or dark lighting">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5" /><path d="M12 7a5 5 0 0 0 0 10Z" className="fill" /></svg>
          </button>
        </div>
      </header>
      <main id="main" tabIndex={-1}>{page}</main>
      <footer className="foot">
        <p>
          © {new Date().getFullYear()} Matthew Chow. Original artwork, drawn in code or generated for this site. <a href="#/index">Profile and experience on one page</a>.
        </p>
      </footer>
      <Toasts />
      {detail && <CardDetail {...detail} onClose={() => setDetail(null)} />}
    </DetailCtx.Provider>
  );
}
