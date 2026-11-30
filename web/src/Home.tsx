import { useEffect, useRef, useState } from 'react';
import { getContracts, getDeliveries, getLots, getResources,  type Contract, type Delivery, type Lot, type Member, type Resource, type Squadron } from './api';
import { compact, makeCodes, qtyLabel, toDisplayQty } from './Contracts';
import { BANDS, bandOf, bandRange } from './quality';

type Props = {
  current: Member | null;
  members: Member[];
  squadrons: Squadron[];
  go: (page: 'catalogue' | 'market' | 'contracts' | 'orders') => void;
};

/** Small "// LABEL ———— ACTION" strip that sits above each panel. */
function Label({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) {
  return (
    <div className="hud-label">
      <span>{text}</span>
      <i />
      {action && (
        <button type="button" onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}

/** The landing page: what needs attention right now, at a glance. */
export default function Home({ current, members, squadrons, go }: Props) {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  // The demand board swaps between how much is needed and what quality is needed.
  const [mode, setMode] = useState<'qty' | 'quality'>('qty');
  const holdUntil = useRef(0); // a manual pick holds the view for a while, then the timer carries on
  const [auto, setAuto] = useState(true);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => {
      if (Date.now() < holdUntil.current) return;
      setMode((m) => (m === 'qty' ? 'quality' : 'qty'));
    }, 10000);
    return () => window.clearInterval(t);
  }, []);

  const pick = (m: 'qty' | 'quality' | null) => {
    if (m === null) {
      holdUntil.current = 0;
      setAuto(true);
      return;
    }
    holdUntil.current = Date.now() + 20000;
    setAuto(false);
    setMode(m);
  };

  useEffect(() => {
    getContracts().then(setContracts).catch(() => undefined);
    getLots().then(setLots).catch(() => undefined);
    getDeliveries().then(setDeliveries).catch(() => undefined);
    getResources().then(setResources).catch(() => undefined);
  }, []);

  const memberName = (id: string) => members.find((m) => m.id === id)?.name ?? id;
  const open = contracts.filter((c) => c.status === 'Open');
  const hot = open.filter((c) => c.hot);
  const topHot = hot[0] ?? open[0] ?? null;
  const forSale = lots.filter((l) => l.kind === 'WTS' && l.stage !== 'Sold' && l.stage !== 'Claimed');
  const newest = [...lots].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
  const mine = current ? lots.filter((l) => l.ownerKind === 'member' && l.ownerId === current.id).length : 0;
  const squadron = squadrons.find((s) => s.id === current?.squadronId) ?? squadrons[0] ?? null;
  const squadMembers = squadron ? members.filter((m) => m.squadronId === squadron.id).length : 0;

  const codes = makeCodes(resources.map((r) => r.name));
  const unitOf = (m: string) => resources.find((r) => r.name === m)?.unitType ?? 'SCU';
  const demand = (m: string) => toDisplayQty(open.filter((c) => c.material === m).reduce((t, c) => t + c.quantity, 0), unitOf(m));
  const maxDemand = Math.max(0, ...resources.map((r) => demand(r.name)));

  return (
    <section className="home">
      <div className="home-welcome">
        <h2>Welcome back, {current?.name ?? 'guest'}</h2>
        {current && <span>MEMBER · {squadrons.find((s) => s.id === current.squadronId)?.name ?? current.division}</span>}
        <div className="home-actions">
          <button type="button" className="hud-btn" onClick={() => go('market')}>Market</button>
          <button type="button" className="hud-btn" onClick={() => go('orders')}>My orders</button>
        </div>
      </div>

      <div className="home-grid">
        <div className="home-main">
          <Label text="// URGENT REQUEST" action="ALL CONTRACTS" onAction={() => go('contracts')} />
          <div className="hud-panel hero">
            {topHot ? (
              <>
                <span className="hero-status">{topHot.hot ? '● HOT' : '● OPEN'}</span>
                <small>CONTRACT · CRAFTING MATERIAL</small>
                <h3>{topHot.material}</h3>
                <p className="muted">
                  {qtyLabel(topHot.quantity, unitOf(topHot.material))} needed · {topHot.minQuality > 0 ? `${topHot.minQuality}+ quality` : 'any quality'}
                  {topHot.rewardPerUnit ? ` · ${topHot.rewardPerUnit.toLocaleString()} aUEC each` : ''}
                </p>
                <div className="hero-row">
                  <div><small>POSTED BY</small><b>{memberName(topHot.postedByMemberId)}</b></div>
                  <button type="button" className="hud-btn primary" onClick={() => go('contracts')}>View request</button>
                </div>
              </>
            ) : (
              <p className="muted">No open material requests. Post one from the Contracts page.</p>
            )}
          </div>

          <Label text="// FRESH ON THE MARKET" action="OPEN MARKET" onAction={() => go('market')} />
          <div className="hud-panel list">
            {newest.length === 0 && <p className="muted">Nothing listed yet.</p>}
            {newest.map((l) => (
              <div key={l.id} className="hud-row">
                <small>{l.kind}</small>
                <b>{l.itemName}</b>
                <span className="muted">{l.quality ? `${l.quality}Q` : ''}</span>
                <span>{l.priceAuec ? `${l.priceAuec.toLocaleString()} aUEC` : '—'}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="home-side">
          <Label text="// SQUADRON" />
          <div className="hud-panel spotlight">
            <h3>{squadron?.name ?? 'No squadron'}</h3>
            {squadron && <p className="muted">{squadron.division}</p>}
            <div className="bar"><i style={{ width: `${Math.min(100, squadMembers * 10)}%` }} /></div>
            <small>{squadMembers} members</small>
          </div>

          <Label text="// ORG PULSE" />
          <div className="hud-panel stats">
            <div><small>MEMBERS</small><b>{members.length}</b></div>
            <div><small>OPEN REQUESTS</small><b>{open.length}</b></div>
            <div><small>FOR SALE</small><b>{forSale.length}</b></div>
            <div><small>YOUR LISTINGS</small><b>{mine}</b></div>
          </div>

          <Label text="// FOUNDRY" action="CATALOGUE" onAction={() => go('catalogue')} />
          <div className="hud-panel list">
            <button type="button" className="hud-row link" onClick={() => go('catalogue')}><b>Browse craftable items</b><span className="muted">stats by quality</span></button>
            <button type="button" className="hud-row link" onClick={() => go('contracts')}><b>Material prices</b><span className="muted">UEX board</span></button>
          </div>
        </div>
      </div>

      <Label text="// RESOURCE DEMAND" action="OPEN CONTRACTS" onAction={() => go('contracts')} />
      <div className="demand-modes">
        <button type="button" className={auto ? 'on' : ''} onClick={() => pick(null)}>Auto</button>
        <button type="button" className={!auto && mode === 'qty' ? 'on' : ''} onClick={() => pick('qty')}>Quantity</button>
        <button type="button" className={!auto && mode === 'quality' ? 'on' : ''} onClick={() => pick('quality')}>Quality</button>
        <span className="muted">Showing: {mode === 'qty' ? 'how much is needed' : 'highest quality asked for'}</span>
      </div>
      <div className="demand-board">
        {resources.map((r, i) => {
          const rows = open.filter((c) => c.material === r.name);
          const qty = demand(r.name);
          const isHot = rows.some((c) => c.hot);
          const topQ = Math.max(0, ...rows.map((c) => c.minQuality));
          const level = mode === 'qty' ? (maxDemand > 0 ? qty / maxDemand : 0) : topQ / 1000;
          const shown = !qty ? '—' : mode === 'qty' ? compact(qty) : topQ > 0 ? `${topQ}+` : 'Any';
          return (
            <button
              key={r.id}
              type="button"
              className={`demand-tile${qty ? (isHot ? ' hot' : ' need') : ''}${selected === r.name ? ' sel' : ''}`}
              style={{ ['--fill' as string]: `${Math.round(level * 100)}%`, ['--i' as string]: i }}
              title={qty ? `${r.name}: ${rows.length} open request${rows.length > 1 ? 's' : ''}, ${qtyLabel(rows.reduce((t, c) => t + c.quantity, 0), r.unitType)}, ${topQ > 0 ? `up to ${topQ}+ quality` : 'any quality'}${isHot ? ' (hot)' : ''}` : `${r.name}: no open requests`}
              onClick={() => setSelected(selected === r.name ? null : r.name)}
            >
              <span>{codes.get(r.name)}</span>
              <b key={mode} className="flip">{shown}</b>
            </button>
          );
        })}
        {/* Empty tiles that square off the last row; CSS shows only as many as the screen width needs. */}
        {resources.length > 0 && [1, 2, 3, 4, 5].map((n) => <div key={n} className={`demand-tile filler f${n}`} aria-hidden="true" />)}
      </div>
      {selected && (() => {
        const res = resources.find((r) => r.name === selected);
        const rows = open.filter((c) => c.material === selected).sort((a, b) => b.minQuality - a.minQuality);
        const unitType = res?.unitType ?? 'SCU';
        const done = deliveries.filter((d) => d.material === selected);
        const total = rows.reduce((t, c) => t + c.quantity, 0);
        const rewards = rows.filter((c) => c.rewardPerUnit).map((c) => c.rewardPerUnit as number);
        const topQ = Math.max(0, ...rows.map((c) => c.minQuality));
        const groups = [
          { key: 'any', label: 'Any quality', color: 'rgba(127,151,173,.6)', items: rows.filter((c) => c.minQuality === 0) },
          ...BANDS.filter((b) => b.to > 500).map((b) => ({
            key: String(b.from),
            label: bandRange(b, 501),
            color: b.color,
            items: rows.filter((c) => c.minQuality > 0 && bandOf(c.minQuality) === b),
          })),
        ].filter((g) => g.items.length > 0);
        return (
          <div className="hud-panel demand-detail">
            <div className="demand-detail-head">
              <h3>{selected}</h3>
              <button type="button" className="hud-btn" onClick={() => setSelected(null)}>Close</button>
            </div>
            <div className="stats detail-stats">
              <div><small>OPEN REQUESTS</small><b>{rows.length}</b></div>
              <div><small>TOTAL NEEDED</small><b>{rows.length ? qtyLabel(total, unitType) : '—'}</b></div>
              <div><small>HIGHEST QUALITY</small><b>{rows.length ? (topQ > 0 ? `${topQ}+` : 'Any') : '—'}</b></div>
              <div><small>AVG REWARD</small><b>{rewards.length ? Math.round(rewards.reduce((a, b) => a + b, 0) / rewards.length).toLocaleString() : '—'}</b></div>
              <div><small>HOT</small><b>{rows.filter((c) => c.hot).length}</b></div>
            </div>
            <div className="range-bar">
              <span className="muted">Time frame</span>
              {([7, 30, 90] as const).map((d) => (
                <button key={d} type="button" className={range === d ? 'on' : ''} onClick={() => setRange(d)}>{d} days</button>
              ))}
            </div>
            <div className="chart-row">
              <QualityChart rows={rows} unitType={unitType} />
              <TimeChart
                title="Contributed"
                sub={`${unitType === 'SCU' ? 'cSCU' : 'units'} delivered`}
                kind="bar"
                days={range}
                done={done}
                value={(items) => items.reduce((t, d) => t + toDisplayQty(d.quantity, unitType), 0)}
              />
              <TimeChart
                title="Average payment"
                sub={`aUEC per ${unitType === 'SCU' ? 'SCU' : 'unit'}`}
                kind="line"
                days={range}
                done={done}
                value={(items) => {
                  const paid = items.filter((d) => d.pricePerUnit);
                  const q = paid.reduce((t, d) => t + d.quantity, 0);
                  return q ? paid.reduce((t, d) => t + (d.pricePerUnit as number) * d.quantity, 0) / q : null;
                }}
              />
            </div>
            {groups.length === 0 && <p className="muted">No open requests for {selected}.</p>}
            {groups.map((g) => (
              <div key={g.key} className="detail-group">
                <div className="detail-band"><i style={{ background: g.color }} />{g.label}</div>
                {g.items.map((c) => (
                  <div key={c.id} className={`hud-row detail-row${c.hot ? ' hot' : ''}${c.minQuality === topQ && topQ > 0 ? ' top' : ''}`}>
                    <small>{c.hot ? 'HOT' : 'OPEN'}</small>
                    <b>{c.minQuality > 0 ? `${c.minQuality}+` : 'Any'} · {qtyLabel(c.quantity, unitType)}</b>
                    <span className="muted">{memberName(c.postedByMemberId)}</span>
                    <span>{c.rewardPerUnit ? `${c.rewardPerUnit.toLocaleString()} aUEC/SCU` : 'by agreement'}</span>
                  </div>
                ))}
              </div>
            ))}
            <button type="button" className="hud-btn primary" onClick={() => go('contracts')}>Open contracts page</button>
          </div>
        );
      })()}
      <p className="muted demand-legend">
        The board swaps between the total requested (cSCU for ores, units for harvestables; 100 cSCU = 1 SCU) and the highest minimum quality asked for. <span className="dl need">blue</span> = wanted,{' '}
        <span className="dl hot">red</span> = at least one hot request, grey = no demand. The bar under each tile shows demand
        compared with the most wanted material.
      </p>
    </section>
  );
}

/** Bar chart of open demand by quality band: quality 500 to 1000 across, quantity up. */
function QualityChart({ rows, unitType }: { rows: Contract[]; unitType: string }) {
  const LO = 500;
  const W = 640;
  const H = 190;
  const pad = { l: 46, r: 10, t: 10, b: 26 };
  const x = (q: number) => pad.l + ((q - LO) / (1000 - LO)) * (W - pad.l - pad.r);
  const bands = BANDS.filter((b) => b.to > LO);
  const data = bands.map((b) => {
    const from = Math.max(b.from, LO);
    const items = rows.filter((c) => c.minQuality > 0 && bandOf(c.minQuality) === b);
    return { b, from, qty: toDisplayQty(items.reduce((t, c) => t + c.quantity, 0), unitType), n: items.length };
  });
  const any = toDisplayQty(rows.filter((c) => c.minQuality === 0).reduce((t, c) => t + c.quantity, 0), unitType);
  const max = Math.max(1, ...data.map((d) => d.qty));
  const step = max <= 5 ? 1 : Math.pow(10, Math.floor(Math.log10(max / 4))) * (max / 4 >= 5 * Math.pow(10, Math.floor(Math.log10(max / 4))) ? 5 : max / 4 >= 2 * Math.pow(10, Math.floor(Math.log10(max / 4))) ? 2 : 1);
  const top = Math.ceil(max / step) * step;
  const y = (v: number) => H - pad.b - (v / top) * (H - pad.t - pad.b);
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  const unit = unitType === 'SCU' ? 'cSCU' : 'units';

  return (
    <div className="quality-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Quantity needed by quality band, in ${unit}`}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="qc-grid" />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="qc-text">{v}</text>
          </g>
        ))}
        {data.map((d) => {
          const x0 = x(d.from);
          const x1 = d.b.from === 1000 ? x(1000) : x(d.b.to + 1);
          const w = d.b.from === 1000 ? 8 : Math.max(2, x1 - x0 - 3);
          const left = d.b.from === 1000 ? x(1000) - 8 : x0 + 1.5;
          const h = y(0) - y(d.qty);
          return (
            <g key={d.b.from}>
              <rect x={left} y={y(d.qty)} width={w} height={Math.max(0, h)} fill={d.b.color} rx="2" opacity={d.qty ? 1 : 0.25}>
                <title>{`${bandRange(d.b, 501)}: ${d.qty} ${unit} in ${d.n} request${d.n === 1 ? '' : 's'}`}</title>
              </rect>
              {d.qty > 0 && (
                <text x={left + w / 2} y={y(d.qty) - 4} textAnchor="middle" className="qc-text">{d.qty}</text>
              )}
            </g>
          );
        })}
        {[500, 600, 700, 800, 900, 950, 1000].map((q) => (
          <text key={q} x={x(q)} y={H - 8} textAnchor="middle" className="qc-text">{q}</text>
        ))}
        <text x={12} y={H / 2} className="qc-text" transform={`rotate(-90 12 ${H / 2})`} textAnchor="middle">{unit}</text>
      </svg>
      <p className="muted small">
        Quantity needed at each minimum-quality band (quality across, {unit} up).
        {any > 0 && ` Plus ${any} ${unit} that accept any quality.`}
      </p>
    </div>
  );
}

/** Completed contracts grouped into time buckets (days, or weeks for 90 days), drawn as bars or a line. */
function TimeChart(props: {
  title: string;
  sub: string;
  kind: 'bar' | 'line';
  days: number;
  done: Delivery[];
  value: (items: Delivery[]) => number | null;
}) {
  const W = 300;
  const H = 190;
  const pad = { l: 40, r: 8, t: 10, b: 26 };
  const bucketDays = props.days > 30 ? 7 : 1;
  const n = Math.ceil(props.days / bucketDays);
  const DAY = 86400000;
  const end = Date.now();
  const start = end - n * bucketDays * DAY;
  const buckets = Array.from({ length: n }, (_, i) => ({
    t: start + i * bucketDays * DAY,
    items: [] as Delivery[],
  }));
  for (const c of props.done) {
    const t = new Date(c.completedAt).getTime();
    const i = Math.floor((t - start) / (bucketDays * DAY));
    if (i >= 0 && i < n) buckets[i].items.push(c);
  }
  const vals = buckets.map((b) => (b.items.length ? props.value(b.items) : null));
  const max = Math.max(1, ...vals.map((v) => v ?? 0));
  const top = niceTop(max);
  const x = (i: number) => pad.l + ((i + 0.5) / n) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - (v / top) * (H - pad.t - pad.b);
  const bw = Math.max(2, ((W - pad.l - pad.r) / n) * 0.7);
  const label = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const points = vals.map((v, i) => (v === null ? null : { x: x(i), y: y(v), v, i })).filter((p) => p !== null);
  const total = props.done.length;

  return (
    <div className="quality-chart">
      <div className="chart-title"><b>{props.title}</b> <span className="muted">{props.sub}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${props.title}, ${props.sub}`}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(top * f)} y2={y(top * f)} className="qc-grid" />
            <text x={pad.l - 5} y={y(top * f) + 4} textAnchor="end" className="qc-text">{Math.round(top * f).toLocaleString()}</text>
          </g>
        ))}
        {props.kind === 'bar' &&
          vals.map((v, i) =>
            v ? (
              <rect key={i} x={x(i) - bw / 2} y={y(v)} width={bw} height={y(0) - y(v)} rx="2" fill="var(--accent)">
                <title>{`${label(buckets[i].t)}: ${Math.round(v).toLocaleString()}`}</title>
              </rect>
            ) : null,
          )}
        {props.kind === 'line' && points.length > 1 && (
          <polyline fill="none" stroke="#5eead4" strokeWidth="2" points={points.map((p) => `${p.x},${p.y}`).join(' ')} />
        )}
        {props.kind === 'line' &&
          points.map((p) => (
            <circle key={p.i} cx={p.x} cy={p.y} r="3.5" fill="#5eead4">
              <title>{`${label(buckets[p.i].t)}: ${Math.round(p.v).toLocaleString()}`}</title>
            </circle>
          ))}
        <text x={pad.l} y={H - 8} className="qc-text">{label(start)}</text>
        <text x={W - pad.r} y={H - 8} textAnchor="end" className="qc-text">{label(end)}</text>
      </svg>
      {total === 0 && <p className="muted small">No confirmed hand-overs in this time frame yet.</p>}
    </div>
  );
}

function niceTop(max: number): number {
  const m = Math.pow(10, Math.floor(Math.log10(max)));
  const f = max / m;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * m;
}
