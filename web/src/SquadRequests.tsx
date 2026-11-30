import { useEffect, useState } from 'react';
import { decideSupport, getRecipe, type Lot, type Member, type Recipe } from './api';
import { bandOf } from './quality';

type Props = { lots: Lot[]; commander: Member; members: Member[]; onChanged: () => void };

/** The materials an item is made from, for the whole order, grouped by material and quality (same rule as the server). */
function materialsFor(recipe: Recipe, lot: Lot): { material: string; quality: number; quantity: number; unitType: string }[] {
  const out = new Map<string, { material: string; quality: number; quantity: number; unitType: string }>();
  for (const slot of recipe.slots) {
    const quality = lot.slotQualities?.[slot.displayName] ?? lot.quality ?? 0;
    for (const c of slot.costs) {
      const key = `${c.material}|${quality}`;
      const have = out.get(key);
      const add = c.quantity * lot.quantity;
      if (have) have.quantity += add;
      else out.set(key, { material: c.material, quality, quantity: add, unitType: c.unitType });
    }
  }
  return [...out.values()];
}

/** For squadron commanders: WTBs from their members, with what the item would cost in materials. */
export default function SquadRequests({ lots, commander, members, onChanged }: Props) {
  const [error, setError] = useState<string | null>(null);
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? id;
  const pending = lots.filter((l) => l.supportStatus === 'Pending');
  const decided = lots.filter((l) => l.supportStatus !== 'Pending');

  return (
    <div className="squad-requests">
      <p className="muted">
        When a member of your squadron posts a WTB for a crafted item it lands here. Approve to fund it: the Contracts page then gets
        a request for each material the item is made from, posted for that member.
      </p>
      {error && <p className="error">{error}</p>}
      <h4 className="detail-band-title">Waiting for you ({pending.length})</h4>
      {pending.length === 0 && <p className="muted">Nothing waiting.</p>}
      {pending.map((l) => (
        <Request key={l.id} lot={l} who={name(l.ownerId)} commander={commander} setError={setError} onChanged={onChanged} />
      ))}
      {decided.length > 0 && <h4 className="detail-band-title">Decided</h4>}
      {decided.map((l) => (
        <Request key={l.id} lot={l} who={name(l.ownerId)} commander={commander} setError={setError} onChanged={onChanged} />
      ))}
    </div>
  );
}

function Request(props: {
  lot: Lot;
  who: string;
  commander: Member;
  setError: (m: string | null) => void;
  onChanged: () => void;
}) {
  const { lot, who, commander } = props;
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getRecipe(lot.recipeId)
      .then(setRecipe)
      .catch(() => setRecipe(null));
  }, [lot.recipeId]);

  const decide = (approve: boolean) => {
    setBusy(true);
    decideSupport(lot.id, commander.id, approve)
      .then(() => {
        props.setError(null);
        props.onChanged();
      })
      .catch((e: Error) => props.setError(e.message))
      .finally(() => setBusy(false));
  };

  const needs = recipe ? materialsFor(recipe, lot) : [];
  const pending = lot.supportStatus === 'Pending';

  return (
    <div className={`chat support-card support-${(lot.supportStatus ?? '').toLowerCase()}`}>
      <div className="chat-head">
        <b>{who}</b> wants {lot.quantity}× {lot.itemName}
        {lot.quality ? ` (min Q${lot.quality})` : ''}
        {lot.priceAuec ? ` · up to ${lot.priceAuec.toLocaleString()} aUEC` : ''}
        <span className="chat-status">{lot.supportStatus}</span>
      </div>
      {lot.notes && <div className="lot-notes">{lot.notes}</div>}
      {needs.length > 0 && (
        <div className="support-needs">
          <small>MATERIALS THIS WOULD ORDER</small>
          {needs.map((n) => (
            <span key={`${n.material}${n.quality}`} style={{ color: n.quality ? bandOf(n.quality).color : undefined }}>
              {n.material}: {n.unitType === 'SCU' ? `${Math.round(n.quantity * 100)} cSCU` : `${n.quantity} units`}
              {n.quality ? ` @ ${n.quality}+` : ''}
            </span>
          ))}
        </div>
      )}
      {pending && (
        <div className="contract-actions">
          <button type="button" disabled={busy} onClick={() => decide(true)}>Approve and fund</button>
          <button type="button" disabled={busy} onClick={() => decide(false)}>Decline</button>
        </div>
      )}
    </div>
  );
}
