import type { Lot, LotKind } from './api';
import { prettyType } from './format';
import { NO_FILTERS, SORTS, activeCount, type Filters, type Sort } from './marketFilters';

const KINDS: { id: LotKind | 'all'; label: string; title?: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'WTS', label: 'WTS', title: 'Want to sell' },
  { id: 'WTB', label: 'WTB', title: 'Want to buy' },
  { id: 'WTT', label: 'WTT', title: 'Want to trade' },
];

type Props = {
  filters: Filters;
  onChange: (f: Filters) => void;
  lots: Lot[];
  shown: number;
};

/** Full-width search bar plus filters for the market lots. */
export default function MarketFilters({ filters: f, onChange, lots, shown }: Props) {
  const set = (patch: Partial<Filters>) => onChange({ ...f, ...patch });
  const categories = [...new Set(lots.map((l) => prettyType(l.itemType)))].sort();
  const count = activeCount(f);

  return (
    <div className="mf">
      <div className="mf-search">
        <span aria-hidden="true">⌕</span>
        <input
          type="search"
          value={f.q}
          onChange={(e) => set({ q: e.target.value })}
          placeholder="Search for items, sellers, notes…"
          aria-label="Search the market"
        />
      </div>

      <div className="mf-row">
        <div className="kind-filter" role="group" aria-label="Post type">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={f.kind === k.id}
              className={f.kind === k.id ? 'on' : undefined}
              title={k.title}
              onClick={() => set({ kind: k.id })}
            >
              {k.label}
            </button>
          ))}
        </div>

        <select value={f.category} onChange={(e) => set({ category: e.target.value })} aria-label="Category">
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select value={f.source} onChange={(e) => set({ source: e.target.value as Filters['source'] })} aria-label="Source">
          <option value="">Crafted and other</option>
          <option value="crafted">Crafted items</option>
          <option value="other">Other items</option>
        </select>
        <select value={f.seller} onChange={(e) => set({ seller: e.target.value as Filters['seller'] })} aria-label="Posted by">
          <option value="">Members and squadrons</option>
          <option value="member">Members</option>
          <option value="squadron">Squadrons</option>
        </select>
        <select value={f.sort} onChange={(e) => set({ sort: e.target.value as Sort })} aria-label="Sort">
          {SORTS.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </div>

      <div className="mf-row">
        <input className="mf-in" value={f.advertiser} onChange={(e) => set({ advertiser: e.target.value })} placeholder="Advertiser" aria-label="Advertiser" />
        <input className="mf-in" type="number" min="0" max="1000" value={f.qFrom} onChange={(e) => set({ qFrom: e.target.value })} placeholder="Quality from" aria-label="Quality from" />
        <input className="mf-in" type="number" min="0" max="1000" value={f.qTo} onChange={(e) => set({ qTo: e.target.value })} placeholder="Quality to" aria-label="Quality to" />
        <input className="mf-in" type="number" min="0" value={f.pFrom} onChange={(e) => set({ pFrom: e.target.value })} placeholder="Price from (aUEC)" aria-label="Price from" />
        <input className="mf-in" type="number" min="0" value={f.pTo} onChange={(e) => set({ pTo: e.target.value })} placeholder="Price to (aUEC)" aria-label="Price to" />
        <span className="muted mf-count">{shown} result{shown === 1 ? '' : 's'}</span>
        {count > 0 && (
          <button type="button" className="hud-btn" onClick={() => onChange({ ...NO_FILTERS, sort: f.sort })}>
            Clear {count} filter{count === 1 ? '' : 's'}
          </button>
        )}
      </div>
    </div>
  );
}
