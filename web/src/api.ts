export type MaterialTier = { tier: string; quality: number };
export type Material = { name: string; category: string; tiers: MaterialTier[] };

export type Cost = {
  resourceId: string;
  material: string;
  unitType: string;
  quantity: number;
};

export type Modifier = {
  stat: string;
  kind: 'multiplier' | 'additive';
  qualityMin: number;
  qualityMax: number;
  valueMin: number;
  valueMax: number;
};

export type Slot = {
  name: string;
  displayName: string;
  /** Qualities this slot's material can be used at (F tier left out except for mining lasers). */
  tiers: MaterialTier[];
  costs: Cost[];
  modifiers: Modifier[];
};

export type Skin = { className: string; name: string | null; recipeId: string | null };

export type Recipe = {
  id: string;
  className: string;
  name: string;
  description: string | null;
  type: string;
  subType: string;
  size: number;
  grade: number | null;
  manufacturer: string | null;
  craftTimeSeconds: number;
  variantOf: string | null;
  skins: Skin[];
  slots: Slot[];
  baseStats?: { label: string; value: string }[] | null;
  armourWeight?: string | null;
  weaponCategory?: string | null;
};

export type RecipeSummary = {
  id: string;
  name: string;
  type: string;
  subType: string;
  size: number;
  grade: number | null;
  manufacturer: string | null;
  isSkin: boolean;
  armourWeight?: string | null;
  weaponCategory?: string | null;
  /** The top of the item description (its stat lines). */
  description?: string | null;
  baseStats?: { label: string; value: string }[] | null;
  weaponClass?: string | null;
};

export type TypeCount = { type: string; count: number };

export type StatEffect = { kind: 'multiplier' | 'additive'; value: number };
export type StatEffects = Record<string, StatEffect>;

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) {
    throw new Error(`Request failed: ${res.status}`);
  }
  return (await res.json()) as T;
}

export const getMaterials = () => request<Material[]>('/api/materials');

export const getRecipeTypes = () => request<TypeCount[]>('/api/recipe-types');

export function searchRecipes(search: string, types: string[], includeSkins: boolean, weights: string[] = [], ammo: string[] = []) {
  const params = new URLSearchParams();
  if (search.trim()) params.set('search', search.trim());
  if (types.length > 0) params.set('type', types.join(','));
  if (weights.length > 0) params.set('weight', weights.join(','));
  if (ammo.length > 0) params.set('ammo', ammo.join(','));
  params.set('includeSkins', String(includeSkins));
  return request<RecipeSummary[]>(`/api/recipes?${params.toString()}`);
}

export const getRecipe = (id: string) =>
  request<Recipe>(`/api/recipes/${encodeURIComponent(id)}`);

/** qualities: slot name -> quality (0-1000). Slots left out count as 500. */
export const getStats = (id: string, qualities: Record<string, number>) =>
  request<StatEffects>(`/api/recipes/${encodeURIComponent(id)}/stats`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ qualities }),
  });

// ---- Members, squadrons and stock lots (stand-ins until the NOVA portal supplies members) ----

export type Squadron = { id: string; name: string; division: string; commanderMemberId?: string | null };
export type Member = { id: string; name: string; squadronId: string | null; division: string };

export type LotStage = 'Squadron' | 'Priority' | 'Public' | 'Claimed' | 'Sold';

/** WTS = selling, WTB = buying, WTT = trading. */
export type LotKind = 'WTS' | 'WTB' | 'WTT';

export type Lot = {
  id: string;
  recipeId: string;
  itemName: string;
  itemType: string;
  /** Null for items that have no quality (medals, most looted gear). */
  quality: number | null;
  quantity: number;
  ownerKind: 'member' | 'squadron';
  ownerId: string;
  madeByMemberId: string;
  stage: LotStage;
  priceAuec: number | null;
  createdAt: string;
  releaseAt: string | null;
  /** For WTB, quality is the minimum wanted and priceAuec the most the buyer will pay. */
  kind: LotKind;
  /** For WTT: what the poster wants in exchange. */
  wanted: string | null;
  notes: string | null;
  /** Material quality asked for in each slot (slot display name -> quality), e.g. for an order from the catalogue. */
  slotQualities: Record<string, number> | null;
  /** For a squadron member's WTB: waiting for the commander, then Approved or Declined. */
  supportStatus?: 'Pending' | 'Approved' | 'Declined' | null;
  supportDecidedBy?: string | null;
};

/** Categories for items that are not in the crafting catalogue. Keep in step with CustomCategories in Lot.cs. */
export const CUSTOM_CATEGORIES = [
  'Medal',
  'Weapon attachment',
  'FPS weapon',
  'Ship weapon',
  'Railgun',
  'Armour (looted)',
  'Ship component',
  'Material',
  'Other',
] as const;

export type NewLot = {
  /** Leave out for an item that is not in the catalogue, and send customName and category instead. */
  recipeId?: string | null;
  quality: number | null;
  quantity: number;
  madeByMemberId: string;
  forSquadron: boolean;
  priceAuec: number | null;
  kind?: LotKind;
  wanted?: string | null;
  customName?: string | null;
  category?: string | null;
  notes?: string | null;
  /** Slot name (not display name) -> quality. */
  slotQualities?: Record<string, number> | null;
};

export const getMembers = () => request<Member[]>('/api/members');
export const getSquadrons = () => request<Squadron[]>('/api/squadrons');

export function getLots(filter: { stage?: string; ownerKind?: string; ownerId?: string; recipeId?: string } = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filter)) if (v) params.set(k, v);
  return request<Lot[]>(`/api/lots?${params.toString()}`);
}

export const createLot = (lot: NewLot) =>
  request<Lot>('/api/lots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(lot),
  });

// ---- Commodity prices from UEX (what terminals pay per SCU) ----

export type CommodityPrice = {
  name: string;
  bestSell: number | null;
  avgSell: number | null;
  terminals: number;
  /** Unix seconds of the latest report. */
  updated: number | null;
};

export type PriceSnapshot = { fetchedAt: string; source: string; prices: CommodityPrice[] };

export const getPrices = () => request<PriceSnapshot>('/api/prices');

// ---- Player listings from the UEX marketplace (asking prices) ----

export type MarketListing = {
  title: string;
  itemId: number | null;
  categoryId: number | null;
  quality: number | null;
  price: number;
  stock: number;
  /** Unix seconds when the listing was added. */
  added: number | null;
};

export type ListingSnapshot = { fetchedAt: string; source: string; listings: MarketListing[] };

export const getMarketListings = () => request<ListingSnapshot>('/api/market-listings');

// ---- Names of tradeable items that are not in the crafting catalogue (built by tools/build-tradeable.mjs) ----

export type TradeableItem = {
  /** Name. */
  n: string;
  /** Category, one of CUSTOM_CATEGORIES. */
  c: string;
  /** Manufacturer. */
  m?: string;
  /** Size. */
  s?: number;
};

export const getTradeableItems = () => request<TradeableItem[]>('/tradeable-items.json');

// ---- Crafting resources and contracts (requests for materials) ----

export type Resource = { id: string; name: string; category: string; unitType: string; material: string | null };

export const getResources = () => request<Resource[]>('/api/resources');

export type ContractStatus = 'Open' | 'Claimed' | 'Done';

export type Contract = {
  id: string;
  material: string;
  /** SCU for ores and metals, units for harvestables (see the resource's unitType). */
  quantity: number;
  /** 0 means any quality. */
  minQuality: number;
  rewardPerUnit: number | null;
  postedByMemberId: string;
  postedAt: string;
  status: ContractStatus;
  claimedByMemberId: string | null;
  /** When it was marked delivered (null until then, and for contracts finished before this was recorded). */
  completedAt?: string | null;
  /** Members who said they are actively looking for this. */
  interestedMemberIds?: string[] | null;
  /** Set when a squadron commander approved a WTB and this contract was created from it. */
  sourceLotId?: string | null;
  squadFunded?: boolean;
  hot: boolean;
  notes: string | null;
};

export type NewContract = {
  material: string;
  quantity: number;
  minQuality: number;
  rewardPerUnit: number | null;
  postedByMemberId: string;
  hot: boolean;
  notes: string | null;
};

export const getContracts = (status?: ContractStatus) =>
  request<Contract[]>(`/api/contracts${status ? `?status=${status}` : ''}`);

export const createContract = (c: NewContract) =>
  request<Contract>('/api/contracts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(c),
  });

const contractAction = (id: string, action: 'claim' | 'release' | 'complete', memberId: string) =>
  request<Contract>(`/api/contracts/${encodeURIComponent(id)}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memberId }),
  });

export const claimContract = (id: string, memberId: string) => contractAction(id, 'claim', memberId);
export const releaseContract = (id: string, memberId: string) => contractAction(id, 'release', memberId);
export const completeContract = (id: string, memberId: string) => contractAction(id, 'complete', memberId);

export async function cancelContract(id: string, memberId: string): Promise<void> {
  const res = await fetch(`/api/contracts/${encodeURIComponent(id)}?memberId=${encodeURIComponent(memberId)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
}

// ---- Interest, offers, chat and deliveries ----

export type ChatMessage = { memberId: string; text: string; at: string };
export type SubmissionStatus = 'Pending' | 'Confirmed' | 'Declined' | 'Cancelled';

export type Submission = {
  id: string;
  contractId: string;
  material: string;
  /** SCU (or units for harvestables). */
  quantity: number;
  quality: number | null;
  pricePerUnit: number | null;
  supplierMemberId: string;
  requesterMemberId: string;
  status: SubmissionStatus;
  messages: ChatMessage[];
  createdAt: string;
  confirmedAt: string | null;
};

export type Delivery = {
  id: string;
  contractId: string;
  material: string;
  quantity: number;
  pricePerUnit: number | null;
  supplierMemberId: string;
  requesterMemberId: string;
  completedAt: string;
};

const postJson = <T>(url: string, body: unknown) =>
  request<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const toggleInterest = (contractId: string, memberId: string) =>
  postJson<Contract>(`/api/contracts/${encodeURIComponent(contractId)}/interest`, { memberId });

export const getContractSubmissions = (contractId: string) =>
  request<Submission[]>(`/api/contracts/${encodeURIComponent(contractId)}/submissions`);

export const createSubmission = (
  contractId: string,
  s: { supplierMemberId: string; quantity: number; quality: number | null; pricePerUnit: number | null; message: string | null },
) => postJson<Submission>(`/api/contracts/${encodeURIComponent(contractId)}/submissions`, s);

export const sendChatMessage = (id: string, memberId: string, text: string) =>
  postJson<Submission>(`/api/submissions/${encodeURIComponent(id)}/messages`, { memberId, text });

export const confirmSubmission = (id: string, memberId: string, quantity: number | null) =>
  postJson<Submission>(`/api/submissions/${encodeURIComponent(id)}/confirm`, { memberId, quantity });

export const declineSubmission = (id: string, memberId: string) =>
  postJson<Submission>(`/api/submissions/${encodeURIComponent(id)}/decline`, { memberId });

export const getDeliveries = (material?: string) =>
  request<Delivery[]>(`/api/deliveries${material ? `?material=${encodeURIComponent(material)}` : ''}`);

export const getSubmissions = (memberId?: string) =>
  request<Submission[]>(`/api/submissions${memberId ? `?memberId=${encodeURIComponent(memberId)}` : ''}`);

export const decideSupport = (lotId: string, memberId: string, approve: boolean) =>
  postJson<Lot>(`/api/lots/${encodeURIComponent(lotId)}/support`, { memberId, approve });
