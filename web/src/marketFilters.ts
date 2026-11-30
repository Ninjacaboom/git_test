import type { Lot, LotKind, Member, Squadron } from './api';
import { prettyType } from './format';

export type Sort = 'new' | 'priceUp' | 'priceDown' | 'qualityDown' | 'qualityUp' | 'quantity';

export type Filters = {
  q: string;
  kind: LotKind | 'all';
  category: string; // '' = all
  source: '' | 'crafted' | 'other';
  seller: '' | 'member' | 'squadron';
  advertiser: string;
  qFrom: string;
  qTo: string;
  pFrom: string;
  pTo: string;
  sort: Sort;
};

export const NO_FILTERS: Filters = {
  q: '',
  kind: 'all',
  category: '',
  source: '',
  seller: '',
  advertiser: '',
  qFrom: '',
  qTo: '',
  pFrom: '',
  pTo: '',
  sort: 'new',
};

export const SORTS: { id: Sort; label: string }[] = [
  { id: 'new', label: 'Newest' },
  { id: 'priceUp', label: 'Price: low to high' },
  { id: 'priceDown', label: 'Price: high to low' },
  { id: 'qualityDown', label: 'Quality: high to low' },
  { id: 'qualityUp', label: 'Quality: low to high' },
  { id: 'quantity', label: 'Most quantity' },
];

/** How many filters (besides the sort) are switched on, for the "Clear" button. */
export const activeCount = (f: Filters) =>
  [f.q, f.kind !== 'all' ? f.kind : '', f.category, f.source, f.seller, f.advertiser, f.qFrom, f.qTo, f.pFrom, f.pTo].filter(Boolean).length;

/** Narrow a list of lots with the market filters, then sort it. */
export function applyFilters(
  lots: Lot[],
  f: Filters,
  names: { member: (id: string) => string; owner: (l: Lot) => string },
): Lot[] {
  const q = f.q.trim().toLowerCase();
  const adv = f.advertiser.trim().toLowerCase();
  const num = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Number(s));
  const qFrom = num(f.qFrom);
  const qTo = num(f.qTo);
  const pFrom = num(f.pFrom);
  const pTo = num(f.pTo);

  const out = lots.filter((l) => {
    if (f.kind !== 'all' && l.kind !== f.kind) return false;
    if (f.category && prettyType(l.itemType) !== f.category) return false;
    if (f.source === 'crafted' && !l.recipeId) return false;
    if (f.source === 'other' && l.recipeId) return false;
    if (f.seller && l.ownerKind !== f.seller) return false;
    if (adv && !names.owner(l).toLowerCase().includes(adv) && !names.member(l.madeByMemberId).toLowerCase().includes(adv)) return false;
    if (qFrom !== null && (l.quality === null || l.quality < qFrom)) return false;
    if (qTo !== null && (l.quality === null || l.quality > qTo)) return false;
    if (pFrom !== null && (l.priceAuec === null || l.priceAuec < pFrom)) return false;
    if (pTo !== null && (l.priceAuec === null || l.priceAuec > pTo)) return false;
    if (q) {
      const hay = [l.itemName, prettyType(l.itemType), l.notes ?? '', l.wanted ?? '', names.owner(l), l.kind].join(' ').toLowerCase();
      if (!q.split(/\s+/).every((word) => hay.includes(word))) return false;
    }
    return true;
  });

  const price = (l: Lot) => l.priceAuec ?? Number.POSITIVE_INFINITY;
  const quality = (l: Lot) => l.quality ?? -1;
  switch (f.sort) {
    case 'priceUp':
      return out.sort((a, b) => price(a) - price(b));
    case 'priceDown':
      return out.sort((a, b) => (b.priceAuec ?? -1) - (a.priceAuec ?? -1));
    case 'qualityDown':
      return out.sort((a, b) => quality(b) - quality(a));
    case 'qualityUp':
      return out.sort((a, b) => (a.quality ?? 9999) - (b.quality ?? 9999));
    case 'quantity':
      return out.sort((a, b) => b.quantity - a.quantity);
    default:
      return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

export type { Member, Squadron };
