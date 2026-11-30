/** Ores and metals are counted in cSCU (1 SCU = 100 cSCU); harvestables in units. Stored quantity stays in SCU. */
export const isScu = (unitType: string) => unitType === 'SCU';
export const toDisplayQty = (stored: number, unitType: string) => (isScu(unitType) ? Math.round(stored * 100) : stored);
export const fromDisplayQty = (shown: number, unitType: string) => (isScu(unitType) ? shown / 100 : shown);
export const qtyLabel = (stored: number, unitType: string) => `${toDisplayQty(stored, unitType)} ${isScu(unitType) ? 'cSCU' : 'units'}`;
