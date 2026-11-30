import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  cancelContract,
  claimContract,
  completeContract,
  createContract,
  getContracts,
  getMaterials,
  type Material,
  getPrices,
  getResources,
  releaseContract,
  type CommodityPrice,
  type Contract,
  type Member,
  type Resource,
} from './api';
import { BANDS } from './quality';
import { ORES, chanceAtLeast, findMarketPrice, formatChance, materialPrice } from './pricing';

type Props = { current: Member | null; members: Member[] };

/** A short code for a material, like the 4-letter tickers on a commodity board. Kept unique. */
export function makeCodes(names: string[]): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const name of names) {
    const letters = name.replace(/\(.*?\)/g, '').replace(/[^A-Za-z ]/g, '').trim();
    const words = letters.split(/\s+/);
    let code = words.length > 1 ? words.map((w) => w[0]).join('').padEnd(4, words[words.length - 1].slice(1)) : letters;
    code = code.slice(0, 4).toUpperCase();
    let i = 4;
    while (used.has(code) && i < letters.length) code = (code.slice(0, 3) + letters[i++]).toUpperCase();
    used.add(code);
    out.set(name, code);
  }
  return out;
}

export function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(Math.round(n));
}

export default function Contracts({ current, members }: Props) {
  const [resources, setResources] = useState<Resource[]>([]);
  const [prices, setPrices] = useState<CommodityPrice[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = () =>
    getContracts()
      .then(setContracts)
      .catch((e: Error) => setError(e.message));

  useEffect(() => {
    getMaterials().then(setMaterials).catch(() => undefined);
    getResources().then(setResources).catch((e: Error) => setError(e.message));
    getPrices().then((s) => setPrices(s.prices)).catch(() => undefined);
    void load();
  }, []);

  const codes = useMemo(() => makeCodes(resources.map((r) => r.name)), [resources]);
  const memberName = (id: string | null) => (id ? (members.find((m) => m.id === id)?.name ?? id) : '');
  const active = contracts.filter((c) => c.status !== 'Done');
  const countFor = (m: string) => active.filter((c) => c.material === m).length;
  const unit = (m: string) => (resources.find((r) => r.name === m)?.unitType ?? 'SCU');

  const shown = picked ? active.filter((c) => c.material === picked) : active;
  const hot = shown.filter((c) => c.hot);
  const needed = shown.filter((c) => !c.hot);

  const run = (fn: () => Promise<unknown>) => fn().then(load).catch((e: Error) => setError(e.message));

  const card = (c: Contract) => {
    const mine = current?.id === c.postedByMemberId;
    const claimedByMe = current?.id === c.claimedByMemberId;
    return (
      <div key={c.id} className={`card contract-card${c.hot ? ' hot' : ''}`}>
        <div className="contract-top">
          <strong>{c.material}</strong>
          {c.hot && <span className="badge hot-badge">HOT</span>}
          <span className="muted">{c.status}</span>
        </div>
        <div>
          {c.quantity} {unit(c.material)} · {c.minQuality > 0 ? `${c.minQuality}+ quality` : 'any quality'}
        </div>
        <div>{c.rewardPerUnit ? `${c.rewardPerUnit.toLocaleString()} aUEC per ${unit(c.material)}` : 'Reward by agreement'}</div>
        {c.notes && <div className="muted">{c.notes}</div>}
        <div className="muted">
          Posted by {memberName(c.postedByMemberId)}
          {c.claimedByMemberId && ` · picked up by ${memberName(c.claimedByMemberId)}`}
        </div>
        {current && (
          <div className="contract-actions">
            {c.status === 'Open' && !mine && <button onClick={() => run(() => claimContract(c.id, current.id))}>I can supply this</button>}
            {c.status === 'Claimed' && claimedByMe && <button onClick={() => run(() => releaseContract(c.id, current.id))}>Put back</button>}
            {c.status === 'Claimed' && mine && <button onClick={() => run(() => completeContract(c.id, current.id))}>Mark delivered</button>}
            {mine && <button onClick={() => run(() => cancelContract(c.id, current.id))}>Cancel</button>}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="market contracts">
      <h2>Crafting materials</h2>
      <div className="tile-grid">
        {resources.map((r) => {
          const mp = findMarketPrice(r.name, prices);
          const n = countFor(r.name);
          return (
            <button
              key={r.id}
              className={`tile${picked === r.name ? ' on' : ''}${n ? ' wanted' : ''}`}
              onClick={() => setPicked(picked === r.name ? null : r.name)}
              title={`${r.name}${mp ? ` · ${Math.round(mp.price).toLocaleString()} aUEC avg` : ''}${n ? ` · ${n} open` : ''}`}
            >
              <span className="tile-code">{codes.get(r.name)}</span>
              <span className="tile-val">{mp ? compact(mp.price) : '–'}</span>
              {n > 0 && <span className="tile-count">{n}</span>}
            </button>
          );
        })}
      </div>
      <p className="muted">
        Values are the average price terminals pay per SCU (UEX). Click a material to filter the cards below.
        {picked && ' Showing: ' + picked + '.'}
      </p>

      {error && <p className="error">{error}</p>}

      <div className="contracts-head">
        <h2>Hot acquisitions</h2>
        {current && <button onClick={() => setShowForm((s) => !s)}>{showForm ? 'Close' : 'Post a request'}</button>}
      </div>
      {showForm && current && (
        <RequestForm
          resources={resources}
          materials={materials}
          prices={prices}
          member={current}
          initial={picked}
          onDone={() => {
            setShowForm(false);
            void load();
          }}
          onError={setError}
        />
      )}
      <div className="card-grid">{hot.length ? hot.map(card) : <p className="muted">Nothing marked hot.</p>}</div>

      <h2>Needed acquisitions</h2>
      <div className="card-grid">{needed.length ? needed.map(card) : <p className="muted">No open requests.</p>}</div>
    </section>
  );
}

function RequestForm(props: {
  resources: Resource[];
  materials: Material[];
  prices: CommodityPrice[];
  member: Member;
  initial: string | null;
  onDone: () => void;
  onError: (m: string) => void;
}) {
  const [material, setMaterial] = useState(props.initial ?? props.resources[0]?.name ?? '');
  const [qual, setQual] = useState(0);
  const [quantity, setQuantity] = useState('10');
  const [reward, setReward] = useState('');
  const [hot, setHot] = useState(false);
  const [notes, setNotes] = useState('');

  const ore = ORES.find((o) => o.name === material);
  const lo = material === 'Torite' ? 650 : 500; // slider start = "any"; the material rolls from lo + 1 up
  const matName = props.resources.find((r) => r.name === material)?.material ?? material;
  // The real qualities this material exists at; the slider locks onto these.
  const stops = (props.materials.find((m) => m.name === matName)?.tiers ?? [])
    .map((t) => t.quality)
    .filter((v) => v > lo)
    .sort((a, b) => a - b);
  const snap = (v: number): number => {
    if (v <= lo || stops.length === 0) return v <= lo ? lo : v;
    return stops.reduce((best, s) => (Math.abs(s - v) < Math.abs(best - v) ? s : best), stops[0]);
  };
  const q = qual > lo ? snap(qual) : 0;
  const chance = q > 0 && ore ? chanceAtLeast(q, ore.classId) : null;
  const market = findMarketPrice(material, props.prices);
  const suggested = market && ore && q > 0 ? materialPrice(market.price, q, ore.classId) : market ? Math.round(market.price) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    createContract({
      material,
      quantity: Number(quantity),
      minQuality: q,
      rewardPerUnit: reward ? Number(reward) : null,
      postedByMemberId: props.member.id,
      hot,
      notes: notes.trim() || null,
    })
      .then(props.onDone)
      .catch((err: Error) => props.onError(err.message));
  };

  return (
    <form className="contract-form" onSubmit={submit}>
      <select value={material} onChange={(e) => setMaterial(e.target.value)}>
        {props.resources.map((r) => (
          <option key={r.id}>{r.name}</option>
        ))}
      </select>
      <input type="number" min="0.01" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="Quantity" />
      <div className="band-slider">
        <div className="band-readout">
          <b>{q === 0 ? 'Any quality' : `${q}+ quality`}</b>
          <input
            className="band-num"
            type="number"
            min={lo + 1}
            max={1000}
            value={q === 0 ? '' : q}
            placeholder="any"
            onChange={(e) => setQual(e.target.value === '' ? lo : snap(Math.min(1000, Math.max(lo, Number(e.target.value)))))}
            aria-label="Exact minimum quality"
          />
          {stops.length > 0 && q > 0 && <span className="muted"> · locked to a real {matName} quality</span>}
          {chance !== null && <span className="muted"> · {formatChance(chance)} of rocks roll this or better</span>}
        </div>
        <div className="band-bar">
          {BANDS.filter((b) => b.to > lo && b.from < 1000).map((b) => {
            const from = Math.max(b.from, lo + 1);
            return <span key={b.from} style={{ flex: b.to + 1 - from, background: b.color }} />;
          })}
          <span style={{ flex: 0.5, background: BANDS[BANDS.length - 1].color }} />
        </div>
        <input
          type="range"
          min={lo}
          max={1000}
          step={1}
          value={q === 0 ? lo : q}
          onChange={(e) => setQual(snap(Number(e.target.value)))}
          aria-label="Minimum quality"
        />
        <div className="band-ticks">
          <span style={{ left: 0 }}>Any</span>
          {stops.map((v) => (
            <span key={v} className={v === q ? 'on' : ''} style={{ left: `${((v - lo) / (1000 - lo)) * 100}%` }}>
              {v}
            </span>
          ))}
        </div>
      </div>
      <input type="number" min="0" value={reward} onChange={(e) => setReward(e.target.value)} placeholder="aUEC per unit (optional)" />
      {suggested && (
        <button type="button" className="hud-btn" onClick={() => setReward(String(suggested))}>
          Suggest {suggested.toLocaleString()} aUEC
        </button>
      )}
      <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" />
      <label>
        <input type="checkbox" checked={hot} onChange={(e) => setHot(e.target.checked)} /> Hot (urgent)
      </label>
      <button type="submit">Post request</button>
    </form>
  );
}
