import { useEffect, useRef, useState } from 'react';
import { getContracts, getLots, getResources, type Contract, type Lot, type Member, type Resource, type Squadron } from './api';
import { compact, makeCodes, qtyLabel, toDisplayQty } from './Contracts';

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

  useEffect(() => {
    const t = window.setInterval(() => {
      if (Date.now() < holdUntil.current) return;
      setMode((m) => (m === 'qty' ? 'quality' : 'qty'));
    }, 5000);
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
              <div key={l.id} className="list-row">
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
            <button type="button" className="list-row link" onClick={() => go('catalogue')}><b>Browse craftable items</b><span className="muted">stats by quality</span></button>
            <button type="button" className="list-row link" onClick={() => go('contracts')}><b>Material prices</b><span className="muted">UEX board</span></button>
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
              className={`demand-tile${qty ? (isHot ? ' hot' : ' need') : ''}`}
              style={{ ['--fill' as string]: `${Math.round(level * 100)}%`, ['--i' as string]: i }}
              title={qty ? `${r.name}: ${rows.length} open request${rows.length > 1 ? 's' : ''}, ${qtyLabel(rows.reduce((t, c) => t + c.quantity, 0), r.unitType)}, ${topQ > 0 ? `up to ${topQ}+ quality` : 'any quality'}${isHot ? ' (hot)' : ''}` : `${r.name}: no open requests`}
              onClick={() => go('contracts')}
            >
              <span>{codes.get(r.name)}</span>
              <b key={mode} className="flip">{shown}</b>
            </button>
          );
        })}
      </div>
      <p className="muted demand-legend">
        The board swaps between the total requested (cSCU for ores, units for harvestables; 100 cSCU = 1 SCU) and the highest minimum quality asked for. <span className="dl need">blue</span> = wanted,{' '}
        <span className="dl hot">red</span> = at least one hot request, grey = no demand. The bar under each tile shows demand
        compared with the most wanted material.
      </p>
    </section>
  );
}
