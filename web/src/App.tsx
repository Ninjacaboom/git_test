import { useCurrentMember } from './currentMember';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getRecipeTypes, searchRecipes, type RecipeSummary, type TypeCount } from './api';
import { cardFacts, typeLabel } from './format';
import TypeFilter from './TypeFilter';
import Pagination from './Pagination';
import RecipeDetail from './RecipeDetail';
import Contracts from './Contracts';
import Home from './Home';
import Market from './Market';
import Orders from './Orders';

// The pages the top buttons switch between. Only the catalogue exists so far.
const THEMES: { id: string; label: string; color: string }[] = [
  { id: 'slate', label: 'Slate', color: '#9db4c8' },
  { id: 'sand', label: 'Sand', color: '#c9b79c' },
  { id: 'sage', label: 'Sage', color: '#9db8a3' },
  { id: 'mauve', label: 'Mauve', color: '#b9a4c2' },
  { id: 'steel', label: 'Steel', color: '#d6dee8' },
  { id: 'cyan', label: 'Cyan (original)', color: '#4fc3f7' },
];

const PAGES = [
  { id: 'home', label: 'Home' },
  { id: 'catalogue', label: 'Catalogue' },
  { id: 'market', label: 'Market' },
  { id: 'contracts', label: 'Contracts' },
  { id: 'orders', label: 'My orders' },
] as const;
type PageId = (typeof PAGES)[number]['id'];
const PAGE_TITLES: Record<PageId, string> = {
  home: 'Home',
  catalogue: 'Item catalogue',
  market: 'Public market',
  contracts: 'Contracts',
  orders: 'My orders',
};

// Cards per page when the page can scroll (phones and small windows). 24 fills whole rows in 1, 2, 3, 4 or 6 columns.
const DEFAULT_PAGE_SIZE = 24;
// On a desktop window the whole site fits the screen, and the page size is however many cards fit.
const FIT_TO_SCREEN = '(min-width: 801px) and (min-height: 560px)';

export default function App() {
  const [types, setTypes] = useState<TypeCount[]>([]);
  const [search, setSearch] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [weights, setWeights] = useState<string[]>([]);
  const [ammo, setAmmo] = useState<string[]>([]);
  const [includeSkins, setIncludeSkins] = useState(false);
  const [results, setResults] = useState<RecipeSummary[] | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const gridRef = useRef<HTMLUListElement | null>(null);
  const pageSizeRef = useRef(DEFAULT_PAGE_SIZE);
  const pageRef = useRef(1);
  const [theme, setTheme] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('theme');
      return THEMES.some((t) => t.id === saved) ? (saved as string) : 'slate';
    } catch {
      return 'slate';
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('theme', theme);
    } catch {
      /* storage can be blocked; the theme just will not be remembered */
    }
  }, [theme]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<PageId>('home');
  const { members, squadrons, current, choose } = useCurrentMember();

  // Load the type list once.
  useEffect(() => {
    getRecipeTypes()
      .then((t) => {
        setTypes(t);
        setError(null);
      })
      .catch(() => setError('Could not reach the API. Is the backend running?'));
  }, []);

  // Work out how many cards fit in the grid without scrolling, and again whenever the window changes size.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const measure = () => {
      // Hidden while another page is open: keep the page size as it was.
      if (grid.clientHeight === 0) return;
      let size = DEFAULT_PAGE_SIZE;
      if (window.matchMedia(FIT_TO_SCREEN).matches) {
        const style = getComputedStyle(grid);
        const columns = style.gridTemplateColumns.split(' ').filter(Boolean).length || 1;
        const cardHeight = parseFloat(style.getPropertyValue('--card-h')) || 140;
        const gap = parseFloat(style.rowGap) || 0;
        const rows = Math.max(1, Math.floor((grid.clientHeight + gap) / (cardHeight + gap)));
        size = columns * rows;
      }
      if (size !== pageSizeRef.current) {
        // Keep the first card that is on screen on screen after the page size changes.
        const first = (pageRef.current - 1) * pageSizeRef.current;
        pageSizeRef.current = size;
        setPageSize(size);
        setPage(Math.floor(first / size) + 1);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // Search whenever the filters change (with a short delay while typing).
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      searchRecipes(search, selectedTypes, includeSkins, weights, ammo)
        .then((r) => {
          if (!cancelled) {
            setResults(r);
            setError(null);
          }
        })
        .catch(() => {
          if (!cancelled) setError('Could not reach the API. Is the backend running?');
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, selectedTypes, includeSkins, weights, ammo]);

  // Go back to page 1 whenever the results change (new search or filter).
  useEffect(() => {
    setPage(1);
  }, [results]);

  const total = results?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  pageRef.current = currentPage;
  const firstShown = (currentPage - 1) * pageSize;
  const pageItems = (results ?? []).slice(firstShown, firstShown + pageSize);

  // Switch page and jump back to the top so the new page starts in view.
  const goToPage = (p: number) => {
    setPage(Math.min(Math.max(p, 1), totalPages));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Close the pop-up with Escape, and stop the page scrolling behind it.
  useEffect(() => {
    if (!selectedId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [selectedId]);

  const filtersActive = search !== '' || selectedTypes.length > 0 || weights.length > 0 || ammo.length > 0 || includeSkins;
  const clearFilters = () => {
    setSearch('');
    setSelectedTypes([]);
    setWeights([]);
    setAmmo([]);
    setIncludeSkins(false);
  };

  return (
    <div className="app">
      <div className="hud-frame" aria-hidden="true" />
      <div className="hud-top">
        <span className="hud-corner left">NOVA.os // foundry</span>
        <nav className="hud-nav" aria-label="Pages">
          {PAGES.map((p) => (
            <button
              key={p.id}
              type="button"
              className={view === p.id ? 'active' : undefined}
              aria-current={view === p.id ? 'page' : undefined}
              onClick={() => {
                setView(p.id);
                setSelectedId(null);
              }}
            >
              {p.label}
            </button>
          ))}
        </nav>
        <div className="hud-corner right">
          <div className="theme-dots" role="group" aria-label="Colour theme">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.label}
                aria-label={t.label}
                aria-pressed={theme === t.id}
                className={theme === t.id ? 'on' : undefined}
                style={{ background: t.color }}
                onClick={() => setTheme(t.id)}
              />
            ))}
          </div>
          <span>SIGNED-IN AS</span>
          <select aria-label="Viewing as" value={current?.id ?? ''} onChange={(e) => choose(e.target.value)}>
            <option value="">Guest</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="hud-brand">
        <img src="/nova-logo.png" alt="NOVA" />
        <span>{PAGE_TITLES[view]}</span>
      </div>

      {error && <p className="error">{error}</p>}

      {view === 'home' && <Home current={current} members={members} squadrons={squadrons} go={(p) => setView(p)} />}
      {view === 'market' && <Market current={current} members={members} squadrons={squadrons} />}
      {view === 'orders' && <Orders current={current} members={members} squadrons={squadrons} />}
      {view === 'contracts' && <Contracts current={current} members={members} />}

      <div className="layout" hidden={view !== 'catalogue'}>
        <aside className="filters">
          <h2 className="filter-title">Search</h2>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name or manufacturer"
            aria-label="Search recipes"
          />

          <h2 className="filter-title">Type</h2>
          <TypeFilter
            types={types}
            selected={selectedTypes}
            onChange={setSelectedTypes}
            weights={weights}
            onWeightsChange={setWeights}
            ammo={ammo}
            onAmmoChange={setAmmo}
          />

          <h2 className="filter-title">Options</h2>
          <label className="check">
            <input type="checkbox" checked={includeSkins} onChange={(e) => setIncludeSkins(e.target.checked)} />
            Include skin variants
          </label>

          {filtersActive && (
            <button className="clear" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </aside>

        <main className="results-area">
          {results && results.length > 0 && (
            <p className="count">
              {results.length <= pageSize
                ? `${results.length} items`
                : `Showing ${firstShown + 1}–${firstShown + pageItems.length} of ${results.length} items`}
            </p>
          )}
          {results === null && !error && <p className="count">Loading...</p>}
          {results && results.length === 0 && <p className="count">No items match your filters.</p>}

          <ul className="cards" ref={gridRef}>
            {pageItems.map((r) => {
              return (
                <li key={r.id}>
                  <button className="card" onClick={() => setSelectedId(r.id)}>
                    <span className="card-name">{r.name}</span>
                    <span className="card-sub small">
                      <strong className="type-tag">{typeLabel(r)}</strong>
                      {r.manufacturer ? <span className="muted"> · {r.manufacturer}</span> : null}
                    </span>
                    <span className="badges">
                      {cardFacts(r).map((f) => (
                        <span key={f.text} className="badge fact">
                          {f.text}
                        </span>
                      ))}
                      {r.type !== 'WeaponPersonal' && !r.type.startsWith('Char_Armor') && r.size > 0 && <span className="badge">Size {r.size}</span>}
                      {r.type !== 'WeaponPersonal' && r.grade ? <span className="badge">Grade {r.grade}</span> : null}
                      {r.isSkin && <span className="badge skin">Skin</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <Pagination page={currentPage} totalPages={totalPages} onChange={goToPage} />
        </main>
      </div>

      {selectedId && (
        <div className="modal-backdrop" onClick={() => setSelectedId(null)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedId(null)} aria-label="Close">
              ×
            </button>
            <RecipeDetail recipeId={selectedId} onSelect={setSelectedId} member={current} onViewMarket={() => setView('market')} />
          </div>
        </div>
      )}
    </div>
  );
}
