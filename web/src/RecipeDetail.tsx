import { useEffect, useMemo, useState } from 'react';
import { getRecipe, getStats, type Member, type Recipe, type StatEffects } from './api';
import { formatAmount, formatDuration, applyQualityToStats, displayEffect, formatEffect, parseItemStats, prettyType } from './format';
import OrderPanel from './OrderPanel';
import QualitySlider from './QualitySlider';
import { BASELINE, qualityAt, redundantTiers } from './quality';

type Props = {
  recipeId: string;
  onSelect: (id: string) => void;
  /** Who the site is being viewed as; orders are posted as this member. */
  member: Member | null;
  onViewMarket: () => void;
  /** Used inside the market's new-post form: no order panel, and the chosen qualities are reported as they change. */
  embedded?: boolean;
  onQualities?: (qualities: Record<string, number>) => void;
};

export default function RecipeDetail({ recipeId, onSelect, member, onViewMarket, embedded, onQualities }: Props) {
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Where each slider thumb is. The quality actually used is worked out from it (see `qualities`).
  const [positions, setPositions] = useState<Record<string, number>>({});
  const [effects, setEffects] = useState<StatEffects | null>(null);

  // Load the recipe when a different one is picked. The slider positions are kept, because skins of the
  // same item have the same material slots; they start fresh when the pop-up is opened again.
  useEffect(() => {
    let cancelled = false;
    setRecipe(null);
    setError(null);
    setEffects(null);
    getRecipe(recipeId)
      .then((r) => {
        if (!cancelled) setRecipe(r);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load this recipe.');
      });
    return () => {
      cancelled = true;
    };
  }, [recipeId]);

  // The real material quality for each slot: anywhere in a section gives that section's quality.
  const qualities = useMemo(() => {
    const q: Record<string, number> = {};
    for (const slot of recipe?.slots ?? []) q[slot.name] = qualityAt(positions[slot.name] ?? BASELINE, slot.tiers, redundantTiers(slot));
    return q;
  }, [recipe, positions]);
  // Only changes when a quality really changes, so dragging inside one section asks for nothing new.
  const qualitiesKey = JSON.stringify(qualities);

  // Tell the new-post form which qualities are chosen, whenever they really change.
  useEffect(() => {
    if (recipe) onQualities?.(qualities);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe, qualitiesKey]);

  // Ask the backend for the stat changes whenever the quality choices change.
  // The short delay stops a request per pixel while a slider is being dragged.
  useEffect(() => {
    if (!recipe) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      getStats(recipe.id, qualities)
        .then((e) => {
          if (!cancelled) setEffects(e);
        })
        .catch(() => {
          if (!cancelled) setEffects(null);
        });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe, qualitiesKey]);

  const totals = useMemo(() => {
    if (!recipe) return [];
    const map = new Map<string, { material: string; unitType: string; quantity: number }>();
    for (const slot of recipe.slots) {
      for (const cost of slot.costs) {
        const key = `${cost.material}|${cost.unitType}`;
        const existing = map.get(key);
        if (existing) existing.quantity += cost.quantity;
        else map.set(key, { material: cost.material, unitType: cost.unitType, quantity: cost.quantity });
      }
    }
    return [...map.values()].sort((a, b) => a.material.localeCompare(b.material));
  }, [recipe]);

  if (error) return <p className="error">{error}</p>;
  if (!recipe) return <p className="muted">Loading...</p>;

  const meta = [
    prettyType(recipe.type),
    recipe.subType && recipe.subType !== 'UNDEFINED' ? recipe.subType : null,
    // FPS weapons have no meaningful size or grade.
    recipe.type !== 'WeaponPersonal' && recipe.size ? `Size ${recipe.size}` : null,
    recipe.type !== 'WeaponPersonal' && recipe.grade ? `Grade ${recipe.grade}` : null,
    recipe.manufacturer,
  ].filter(Boolean);
  // Stats from the description, with the game data's weapon damage / fire rate taking priority.
  // Manufacturer and item type are already in the line under the title.
  const baseStats = parseItemStats(recipe.description).filter(
    (s) => !['manufacturer', 'item type'].includes(s.label.toLowerCase()),
  );
  for (const extra of recipe.baseStats ?? []) {
    const i = baseStats.findIndex((s) => s.label.toLowerCase() === extra.label.toLowerCase());
    if (i >= 0) baseStats[i] = extra;
    else baseStats.push(extra);
  }
  const itemStats = applyQualityToStats(baseStats, effects);

  return (
    <article className="detail">
      <h2>{recipe.name}</h2>
      <p className="meta">{meta.join(' · ')}</p>
      {!embedded && <p className="meta">Craft time: {formatDuration(recipe.craftTimeSeconds)}</p>}
      {!embedded && <OrderPanel recipe={recipe} qualities={qualities} member={member} onViewMarket={onViewMarket} />}

      <div className="stat-panels">
      {itemStats.length > 0 && (
        <section className="stat-panel">
          <h3>Item stats</h3>
          <table className="stats">
            <tbody>
              {itemStats.map((s) => (
                <tr key={s.label}>
                  <td>{s.label}</td>
                  <td className={s.modified ? `value modified ${s.direction}` : 'value'} title={s.modified ? `Base: ${s.base}` : undefined}>
                    {s.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section className="stat-panel">
        <h3>Stats affected by quality</h3>
        {effects && Object.keys(effects).length > 0 ? (
          <table className="stats">
            <tbody>
              {Object.entries(effects).map(([stat, effect]) => {
                const f = formatEffect(displayEffect(stat, effect));
                return (
                  <tr key={stat}>
                    <td>{stat}</td>
                    <td className={`value ${f.direction}`}>{f.text}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="muted small">None of this item's stats change with material quality.</p>
        )}
      </section>
      </div>

      {!embedded && recipe.skins.length > 0 && (
        <section>
          <h3>Skins ({recipe.skins.length})</h3>
          <ul className="chips">
            {recipe.skins.map((s) => (
              <li key={s.className}>
                {s.recipeId ? (
                  <button className="chip" onClick={() => onSelect(s.recipeId as string)}>
                    {s.name ?? s.className}
                  </button>
                ) : (
                  <span className="chip static">{s.name ?? s.className}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3>Materials and quality</h3>
        {!embedded && <p className="muted small">
          Move the slider into a quality section. Anywhere inside a section gives that
          section's material quality. The{' '}
          <span className="key-mark">coloured lines</span> are the qualities that material is found at, and the
          dashed line is 500, the quality of NPC-store items.
        </p>}
        <div className="slots" style={{ ['--cols' as string]: Math.min(Math.max(recipe.slots.length, 1), 4) }}>
          {recipe.slots.map((slot) => {
            const affects = [...new Set(slot.modifiers.map((m) => m.stat))];

            return (
              <div className="slot" key={slot.name}>
                <div className="slot-head">
                  <strong>{slot.displayName}</strong>
                  <span className="muted small">
                    {slot.costs.map((c) => `${formatAmount(c.quantity, c.unitType)} ${c.material}`).join(', ')}
                  </span>
                </div>
                <p className="muted small">{affects.length ? `Affects: ${affects.join(', ')}` : 'No stat effect'}</p>
                {affects.length > 0 && (
                  <>
                    <QualitySlider
                      position={positions[slot.name] ?? BASELINE}
                      tiers={slot.tiers}
                      redundant={redundantTiers(slot)}
                      label={slot.displayName}
                      onChange={(p) => setPositions({ ...positions, [slot.name]: p })}
                    />
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {!embedded && <section>
        <h3>Total materials</h3>
        <ul className="totals">
          {totals.map((t) => (
            <li key={`${t.material}|${t.unitType}`}>
              {formatAmount(t.quantity, t.unitType)} {t.material}
            </li>
          ))}
        </ul>
      </section>}
    </article>
  );
}
