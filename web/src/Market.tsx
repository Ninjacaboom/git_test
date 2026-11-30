import { createPortal } from 'react-dom';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CUSTOM_CATEGORIES,
  createLot,
  getLots,
  getMarketListings,
  getTradeableItems,
  type TradeableItem,
  type LotKind,
  type MarketListing,
  searchRecipes,
  type Lot,
  type Member,
  type RecipeSummary,
  type Squadron,
} from './api';
import { prettyType } from './format';
import { compsFor, listingsFor } from './comps';
import LotCard from './LotCard';
import RecipeDetail from './RecipeDetail';
import { bandOf } from './quality';
import PriceGuide from './PriceGuide';
import SquadRequests from './SquadRequests';
import MarketFilters from './MarketFilters';
import { NO_FILTERS, applyFilters, type Filters } from './filterLogic';

type Tab = 'public' | 'squadron' | 'mine' | 'support' | 'prices';

const TABS: { id: Tab; label: string }[] = [
  { id: 'public', label: 'Public market' },
  { id: 'squadron', label: 'My squadron' },
  { id: 'mine', label: 'My items' },
  { id: 'support', label: 'Squad requests' },
  { id: 'prices', label: 'Price guide' },
];

type Props = {
  current: Member | null;
  members: Member[];
  squadrons: Squadron[];
};

/** Market page: browse lots and list new ones. Which lots a member sees depends on the tab. */
export default function Market({ current, members, squadrons }: Props) {
  const [tab, setTab] = useState<Tab>('public');
  const [lots, setLots] = useState<Lot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);

  const reload = useCallback(() => {
    getLots()
      .then((l) => {
        setLots(l);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(reload, [reload]);

  // Close the new-post pop-up with Escape and stop the page scrolling behind it, like the catalogue.
  useEffect(() => {
    if (!showForm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowForm(false);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [showForm]);

  const visible = useMemo(() => {
    if (!lots) return [];
    const byKind = lots;
    switch (tab) {
      case 'public':
        return byKind.filter((l) => l.stage === 'Public');
      case 'squadron':
        return current?.squadronId
          ? byKind.filter((l) => l.ownerKind === 'squadron' && l.ownerId === current.squadronId)
          : [];
      case 'prices':
      case 'support':
        return [];
      case 'mine':
        return current ? byKind.filter((l) => l.ownerKind === 'member' && l.ownerId === current.id) : [];
    }
  }, [lots, tab, current]);

  // A squadron commander also sees their members' WTBs, to approve or decline financial support.
  const myCommandedSquadrons = squadrons.filter((s) => s.commanderMemberId && s.commanderMemberId === current?.id).map((s) => s.id);
  const isCommander = myCommandedSquadrons.length > 0;
  const squadLots = (lots ?? []).filter(
    (l) => l.supportStatus && myCommandedSquadrons.includes(members.find((m) => m.id === l.ownerId)?.squadronId ?? ''),
  );
  const pendingSupport = squadLots.filter((l) => l.supportStatus === 'Pending').length;

  const memberName = (id: string) => members.find((m) => m.id === id)?.name ?? id;
  const ownerName = (l: Lot) =>
    l.ownerKind === 'squadron'
      ? (squadrons.find((s) => s.id === l.ownerId)?.name ?? l.ownerId)
      : memberName(l.ownerId);

  const results = useMemo(
    () => applyFilters(visible, filters, { member: memberName, owner: ownerName }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible, filters, members, squadrons],
  );

  return (
    <section className="market">
      <div className="market-bar">
        <div className="market-tabs" role="tablist">
          {TABS.filter((t) => t.id !== 'support' || isCommander).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? 'on' : undefined}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {t.id === 'support' && pendingSupport > 0 && <span className="tab-count">{pendingSupport}</span>}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="market-add"
          disabled={!current}
          title={current ? undefined : 'Pick who you are viewing as (top right) to post'}
          onClick={() => setShowForm((s) => !s)}
        >
          {showForm ? 'Close' : 'New post'}
        </button>
      </div>

      {tab !== 'prices' && tab !== 'support' && <MarketFilters filters={filters} onChange={setFilters} lots={visible} shown={results.length} />}

      {showForm && current && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setShowForm(false)} aria-label="Close">
              ×
            </button>
            <ListForm
              member={current}
              onDone={() => {
                setShowForm(false);
                reload();
              }}
            />
          </div>
        </div>
      )}

      {error && <p className="error">{error}</p>}

      {tab !== 'public' && tab !== 'prices' && !current && <p className="muted">Pick who you are viewing as (top right) to see this.</p>}
      {tab === 'squadron' && current && !current.squadronId && (
        <p className="muted">{current.name} is not in a squadron.</p>
      )}

      {tab !== 'prices' && tab !== 'support' && lots === null && !error && <p className="muted">Loading…</p>}
      {tab !== 'prices' && tab !== 'support' && lots !== null && results.length === 0 && (tab === 'public' || current) && (
        <p className="muted">{visible.length === 0 ? 'Nothing here yet.' : 'No posts match these filters.'}</p>
      )}

      {tab === 'prices' && <PriceGuide />}
      {tab === 'support' && current && isCommander && (
        <SquadRequests lots={squadLots} commander={current} members={members} onChanged={reload} />
      )}

      <div className="lot-grid">
        {results.map((l) => (
          <LotCard key={l.id} lot={l} ownerName={ownerName(l)} madeBy={memberName(l.madeByMemberId)} />
        ))}
      </div>
    </section>
  );
}

function ListForm({ member, onDone }: { member: Member; onDone: () => void }) {
  const [search, setSearch] = useState('');
  const [matches, setMatches] = useState<RecipeSummary[]>([]);
  const [picked, setPicked] = useState<RecipeSummary | null>(null);
  // The item is either from the crafting catalogue, or any other item typed in (medals, attachments, looted gear).
  const [source, setSource] = useState<'catalogue' | 'other'>('catalogue');
  const [customName, setCustomName] = useState('');
  const [chosenName, setChosenName] = useState<string | null>(null);
  const [known, setKnown] = useState<TradeableItem[]>([]);
  const [category, setCategory] = useState<string>(CUSTOM_CATEGORIES[0]);
  const [rated, setRated] = useState(false);
  const [notes, setNotes] = useState('');
  const [quality, setQuality] = useState(500);
  // The catalogue view of the picked item: choose each material's quality and see the stats, then use them here.
  const [designing, setDesigning] = useState(false);
  const [slotQ, setSlotQ] = useState<Record<string, number> | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState('');
  const [forSquadron, setForSquadron] = useState(false);
  const [kind, setKind] = useState<LotKind>('WTS');
  const [wanted, setWanted] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listings, setListings] = useState<MarketListing[] | null>(null);
  const [listingsError, setListingsError] = useState(false);

  // Player listings from the UEX marketplace, for comparing prices. Loaded when the form opens.
  useEffect(() => {
    getMarketListings()
      .then((s) => setListings(s.listings))
      .catch(() => setListingsError(true));
  }, []);

  // Names of weapons, attachments, railguns and ship parts, to suggest as you type. Free text still works.
  useEffect(() => {
    getTradeableItems()
      .then(setKnown)
      .catch(() => setKnown([]));
  }, []);

  const suggestions = useMemo(() => {
    const q = customName.trim().toLowerCase();
    if (source !== 'other' || q.length < 2 || customName === chosenName) return [];
    const hits = known.filter((i) => i.n.toLowerCase().includes(q));
    hits.sort((a, b) => Number(b.n.toLowerCase().startsWith(q)) - Number(a.n.toLowerCase().startsWith(q)));
    return hits.slice(0, 8);
  }, [known, customName, chosenName, source]);

  const itemName = source === 'catalogue' ? (picked?.name ?? '') : customName.trim();
  const hasQuality = source === 'catalogue' || rated;
  const comps = itemName && listings ? compsFor(listingsFor(itemName, listings), hasQuality ? quality : null) : null;
  const itemReady = source === 'catalogue' ? picked !== null : customName.trim().length >= 2;

  useEffect(() => {
    if (picked || search.trim().length < 2) {
      setMatches([]);
      return;
    }
    const t = setTimeout(() => {
      searchRecipes(search, [], false)
        .then((r) => setMatches(r.slice(0, 8)))
        .catch(() => setMatches([]));
    }, 250);
    return () => clearTimeout(t);
  }, [search, picked]);

  // Escape closes just the item pop-up first, not the whole post form.
  useEffect(() => {
    if (!designing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDesigning(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [designing]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!itemReady) return;
    setBusy(true);
    setError(null);
    try {
      await createLot({
        recipeId: source === 'catalogue' ? picked?.id : null,
        customName: source === 'other' ? customName.trim() : null,
        category: source === 'other' ? category : null,
        notes: notes.trim() === '' ? null : notes.trim(),
        quality: hasQuality ? quality : null,
        slotQualities: source === 'catalogue' && slotQ ? slotQ : null,
        quantity,
        madeByMemberId: member.id,
        forSquadron: kind === 'WTS' && forSquadron,
        priceAuec: price.trim() === '' ? null : Math.max(0, Math.round(Number(price))),
        kind,
        wanted: kind === 'WTT' ? wanted.trim() : null,
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="list-form" onSubmit={submit}>
      <div className="form-title">Post as {member.name}</div>

      <div className="kind-filter" role="group" aria-label="Post type">
        {(
          [
            ['WTS', 'WTS: selling'],
            ['WTB', 'WTB: buying'],
            ['WTT', 'WTT: trading'],
          ] as [LotKind, string][]
        ).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={kind === k} className={kind === k ? 'on' : undefined} onClick={() => setKind(k)}>
            {label}
          </button>
        ))}
      </div>

      <div className="kind-filter" role="group" aria-label="Item source">
        <button type="button" aria-pressed={source === 'catalogue'} className={source === 'catalogue' ? 'on' : undefined} onClick={() => setSource('catalogue')}>
          Crafted item
        </button>
        <button type="button" aria-pressed={source === 'other'} className={source === 'other' ? 'on' : undefined} onClick={() => setSource('other')}>
          Other item
        </button>
      </div>

      {source === 'catalogue' ? (
        <>
      <label>
        Item
        {picked ? (
          <span className="picked">
            {picked.name}
            <button type="button" onClick={() => { setPicked(null); setSlotQ(null); }}>
              Change
            </button>
            <button type="button" onClick={() => setDesigning(true)}>
              {slotQ ? 'Edit qualities' : 'Choose qualities'}
            </button>
          </span>
        ) : (
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search the catalogue…" />
        )}
      </label>
      {picked && slotQ && (
        <div className="lot-slots">
          {Object.entries(slotQ).map(([slot, q]) => (
            <span key={slot} style={{ color: bandOf(q).color }}>
              {slot} Q{q}
            </span>
          ))}
        </div>
      )}
      {!picked && matches.length > 0 && (
        <ul className="list-matches">
          {matches.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => {
                  setPicked(m);
                  setSlotQ(null);
                  setDesigning(true);
                  setSearch('');
                }}
              >
                {m.name} <span className="muted">{prettyType(m.type)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

        </>
      ) : (
        <>
          <label>
            Item name
            <input value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder="Start typing, e.g. Scourge, Compensator, Ranger medal" maxLength={80} />
          </label>
          {suggestions.length > 0 && (
            <ul className="list-matches">
              {suggestions.map((i, idx) => (
                <li key={`${i.n}-${i.s ?? ''}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomName(i.n);
                      setChosenName(i.n);
                      if ((CUSTOM_CATEGORIES as readonly string[]).includes(i.c)) setCategory(i.c);
                    }}
                  >
                    {i.n}{' '}
                    <span className="muted">
                      {i.c}
                      {i.s ? ` · S${i.s}` : ''}
                      {i.m ? ` · ${i.m}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label>
            Category
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {CUSTOM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={rated} onChange={(e) => setRated(e.target.checked)} />
            This item has a quality
          </label>
        </>
      )}

      <div className="list-row">
        {hasQuality && (
        <label>
          {kind === 'WTB' ? 'Minimum quality (0–1000)' : 'Quality (0–1000)'}
          <input type="number" min={0} max={1000} value={quality} onChange={(e) => setQuality(Number(e.target.value))} />
        </label>
        )}
        <label>
          Quantity
          <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))} />
        </label>
        <label>
          {kind === 'WTB' ? 'Most you will pay (aUEC)' : kind === 'WTT' ? 'Plus aUEC (optional)' : 'Price (aUEC)'}
          <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="optional" />
        </label>
      </div>

      {itemName && (
        <div className="comps">
          <div className="comps-title">What players are asking on UEX</div>
          {listingsError && <p className="muted">Marketplace prices are not available right now.</p>}
          {!listingsError && listings === null && <p className="muted">Loading listings…</p>}
          {comps && comps.nearest.length === 0 && (
            <p className="muted">No listings found with "{itemName}" in the title.</p>
          )}
          {comps && comps.nearest.length > 0 && (
            <>
              <ul>
                {comps.nearest.map((l, i) => (
                  <li key={i}>
                    <span>{l.quality !== null && l.quality > 1 ? `Q${l.quality}` : 'no quality'}</span>
                    <span>{l.price.toLocaleString()} aUEC</span>
                    <span className="muted">{l.title}</span>
                  </li>
                ))}
              </ul>
              <div className="comps-median">
                Middle asking price: <strong>{comps.median?.toLocaleString()} aUEC</strong>
                <button type="button" onClick={() => setPrice(String(comps.median))}>
                  Use this price
                </button>
              </div>
              {comps.includesUnrated && (
                <p className="muted">Some listings have no quality, so they are not matched to yours.</p>
              )}
              <p className="muted">These are asking prices, not sales, so they run higher than what items actually sell for.</p>
            </>
          )}
        </div>
      )}

      <label>
        Notes (optional)
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Where to meet, condition, anything a buyer should know" maxLength={300} />
      </label>

      {kind === 'WTT' && (
        <label>
          What you want in exchange
          <input value={wanted} onChange={(e) => setWanted(e.target.value)} placeholder="e.g. a 900Q Gallant, or 2 SCU of 850Q Agricium" />
        </label>
      )}

      {kind === 'WTS' && (
        <label className="check">
          <input
            type="checkbox"
            checked={forSquadron}
            disabled={!member.squadronId}
            onChange={(e) => setForSquadron(e.target.checked)}
          />
          Made for my squadron (goes to the squadron armoury first)
        </label>
      )}

      {error && <p className="error">{error}</p>}
      <button type="submit" disabled={!itemReady || busy || (kind === 'WTT' && wanted.trim() === '')}>
        {busy ? 'Posting…' : `Post ${kind}`}
      </button>
      {designing && picked &&
        createPortal(
          <div className="modal-backdrop" style={{ zIndex: 20 }} onClick={() => setDesigning(false)}>
            <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
              <button type="button" className="modal-close" onClick={() => setDesigning(false)} aria-label="Close">
                ×
              </button>
              <RecipeDetail
                recipeId={picked.id}
                onSelect={() => undefined}
                member={member}
                onViewMarket={() => undefined}
                onUse={(q) => {
                  const values = Object.values(q);
                  setSlotQ(q);
                  if (values.length > 0) setQuality(Math.round(values.reduce((a, b) => a + b, 0) / values.length));
                  setDesigning(false);
                }}
              />
            </div>
          </div>,
          document.body,
        )}
    </form>
  );
}
