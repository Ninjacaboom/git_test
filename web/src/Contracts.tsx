import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  cancelContract,
  createContract,
  getContracts,
  getMaterials,
  getSubmissions,
  type Material,
  getPrices,
  getResources,
  type CommodityPrice,
  type Contract,
  type Member,
  type Resource,
} from './api';
import QualitySlider from './QualitySlider';
import { qualityAt } from './quality';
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

export { isScu, toDisplayQty, fromDisplayQty, qtyLabel } from './units';
import { isScu, fromDisplayQty, qtyLabel } from './units';
import ContractDetail from './ContractDetail';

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
  const [openId, setOpenId] = useState<string | null>(null);
  const [subCounts, setSubCounts] = useState<Record<string, number>>({});

  const load = () =>
    Promise.all([getContracts(), getSubmissions()])
      .then(([cs, subs]) => {
        setContracts(cs);
        const n: Record<string, number> = {};
        for (const s of subs) if (s.status === 'Pending') n[s.contractId] = (n[s.contractId] ?? 0) + 1;
        setSubCounts(n);
      })
      .catch((e: Error) => setError(e.message));

  useEffect(() => {
    getMaterials().then(setMaterials).catch(() => undefined);
    getResources().then(setResources).catch((e: Error) => setError(e.message));
    getPrices().then((s) => setPrices(s.prices)).catch(() => undefined);
    void load();
  }, []);

  // Close the pop-up with Escape and stop the page scrolling behind it, like the catalogue.
  useEffect(() => {
    if (!openId && !showForm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenId(null);
        setShowForm(false);
      }
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [openId, showForm]);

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
    return (
      <div key={c.id} className={`card contract-card${c.hot ? ' hot' : ''}`} role="button" tabIndex={0} onClick={() => setOpenId(c.id)} onKeyDown={(e: { key: string }) => { if (e.key === 'Enter') setOpenId(c.id); }}>
        <div className="contract-top">
          <strong>{c.material}</strong>
          {c.hot && <span className="badge hot-badge">HOT</span>}
          {c.squadFunded && <span className="badge squad-badge">SQUAD FUNDED</span>}
          <span className="muted">{c.status}</span>
        </div>
        <div>
          {qtyLabel(c.quantity, unit(c.material))} · {c.minQuality > 0 ? `${c.minQuality}+ quality` : 'any quality'}
        </div>
        <div>{c.rewardPerUnit ? `${c.rewardPerUnit.toLocaleString()} aUEC per ${isScu(unit(c.material)) ? 'SCU' : 'unit'}` : 'Reward by agreement'}</div>
        {c.notes && <div className="muted">{c.notes}</div>}
        <div className="muted">
          Posted by {memberName(c.postedByMemberId)}
        </div>
        <div className="muted">
          {(c.interestedMemberIds?.length ?? 0) > 0 && `${c.interestedMemberIds!.length} looking · `}
          {subCounts[c.id] ? `${subCounts[c.id]} offer${subCounts[c.id] > 1 ? 's' : ''}` : 'no offers yet'}
        </div>
        <div className="contract-actions">
          <button onClick={() => setOpenId(c.id)}>Details</button>
          {current && mine && <button onClick={(e) => { e.stopPropagation(); run(() => cancelContract(c.id, current.id)); }}>Cancel</button>}
        </div>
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

      {openId && contracts.find((c) => c.id === openId) && (
        <div className="modal-backdrop" onClick={() => setOpenId(null)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setOpenId(null)} aria-label="Close">
              ×
            </button>
            <ContractDetail
              contract={contracts.find((c) => c.id === openId)!}
              unitType={unit(contracts.find((c) => c.id === openId)!.material)}
              materials={materials}
              resources={resources}
              current={current}
              members={members}
              onChanged={() => void load()}
              onClose={() => setOpenId(null)}
            />
          </div>
        </div>
      )}

      <div className="contracts-head">
        <h2>Hot acquisitions</h2>
        {current && <button onClick={() => setShowForm(true)}>Post a request</button>}
      </div>
      {showForm && current && (
        <div className="modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setShowForm(false)} aria-label="Close">
              ×
            </button>
            <h3>Post a request</h3>
            {error && <p className="error">{error}</p>}
            <RequestForm
              resources={resources}
              materials={materials}
              prices={prices}
              member={current}
              initial={picked}
              onDone={() => {
                setShowForm(false);
                setError(null);
                void load();
              }}
              onError={setError}
            />
          </div>
        </div>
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
  const [position, setPosition] = useState(500); // 500 = left end = any quality
  const [quantity, setQuantity] = useState('100');
  const [reward, setReward] = useState('');
  const [hot, setHot] = useState(false);
  const [notes, setNotes] = useState('');

  const unitType = props.resources.find((r) => r.name === material)?.unitType ?? 'SCU';
  const ore = ORES.find((o) => o.name === material);
  const lo = material === 'Torite' ? 650 : 500; // slider start = "any"; the material rolls from lo + 1 up
  const matName = props.resources.find((r) => r.name === material)?.material ?? material;
  // The real qualities this material exists at (only ones it can actually roll).
  const tiers = (props.materials.find((m) => m.name === matName)?.tiers ?? []).filter((t) => t.quality > lo);
  const real = tiers.length > 0 ? qualityAt(position, tiers) : position;
  const q = position <= 500 ? 0 : Math.max(real, lo + 1);
  const chance = q > 0 && ore ? chanceAtLeast(q, ore.classId) : null;
  const market = findMarketPrice(material, props.prices);
  const suggested = market && ore && q > 0 ? materialPrice(market.price, q, ore.classId) : market ? Math.round(market.price) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    createContract({
      material,
      quantity: fromDisplayQty(Number(quantity), unitType),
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
      <input type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder={isScu(unitType) ? 'Quantity (cSCU, 100 = 1 SCU)' : 'Quantity (units)'} />
      <div className="band-slider">
        <div className="band-readout">
          <b>{q === 0 ? 'Any quality' : `${q}+ quality`}</b>
          {q > 0 && <span className="muted"> · real {matName} quality</span>}
          {chance !== null && <span className="muted"> · {formatChance(chance)} of rocks roll this or better</span>}
        </div>
        <QualitySlider position={position} tiers={tiers} label={material} onChange={setPosition} />
        <p className="muted small">Slide to the left end for any quality. Anywhere inside a coloured band locks to that band&apos;s real quality.</p>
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
