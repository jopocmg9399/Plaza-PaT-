import { Store } from '../types';

const LOYALTY_LEDGER_KEY = 'pati_loyalty_ledger';

export interface LoyaltyTransaction {
  id: string;
  storeId: string;
  storeName: string;
  orderNumber?: string;
  type: 'earned' | 'redeemed';
  points: number;
  cupEquivalent: number;
  description: string;
  createdAt: number;
}

export interface StoreLoyaltyState {
  storeId: string;
  storeName: string;
  balance: number;
  history: LoyaltyTransaction[];
}

function readLedger(): Record<string, StoreLoyaltyState> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOYALTY_LEDGER_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeLedger(ledger: Record<string, StoreLoyaltyState>) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOYALTY_LEDGER_KEY, JSON.stringify(ledger));
    window.dispatchEvent(new CustomEvent('pati_loyalty_updated', { detail: ledger }));
  } catch {}
}

export function getStoreLoyaltyConfig(store?: Store | null) {
  const cfg = store?.settings?.loyaltyConfig;
  const rawMaxPercent = Number(cfg?.maxRedeemPercent);
  const maxRedeemPercent =
    Number.isFinite(rawMaxPercent) && rawMaxPercent >= 5 && rawMaxPercent <= 100
      ? rawMaxPercent
      : 30;
  return {
    enabled: cfg ? cfg.enabled !== false : true,
    pointsPer100CUP: Number(cfg?.pointsPer100CUP) > 0 ? Number(cfg?.pointsPer100CUP) : 1,
    cupValuePerPoint: Number(cfg?.cupValuePerPoint) > 0 ? Number(cfg?.cupValuePerPoint) : 5,
    maxRedeemPercent,
  };
}

export function getStoreLoyaltyBalance(storeId: string): number {
  const ledger = readLedger();
  return Math.max(0, Number(ledger[storeId]?.balance || 0));
}

export function getAllLoyaltyBalances(): StoreLoyaltyState[] {
  const ledger = readLedger();
  return Object.values(ledger);
}

export function getTotalLoyaltyPointsAcrossStores(): number {
  return getAllLoyaltyBalances().reduce((sum, s) => sum + (s.balance || 0), 0);
}

export function calculatePointsForPurchaseCUP(totalCUP: number, store?: Store | null): number {
  const cfg = getStoreLoyaltyConfig(store);
  if (!cfg.enabled || totalCUP <= 0) return 0;
  return Math.floor((totalCUP / 100) * cfg.pointsPer100CUP);
}

export function calculateMaxRedeemableDiscount(
  availablePoints: number,
  subtotalCUP: number,
  store?: Store | null
): { maxPoints: number; discountCUP: number; cupValuePerPoint: number; enabled: boolean } {
  const cfg = getStoreLoyaltyConfig(store);
  if (!cfg.enabled || availablePoints <= 0 || subtotalCUP <= 0) {
    return {
      maxPoints: 0,
      discountCUP: 0,
      cupValuePerPoint: cfg.cupValuePerPoint,
      enabled: cfg.enabled,
    };
  }
  // Cap redemption at store-configured max percentage (default 30%) so protected margins remain safe
  const maxDiscountCUP = Math.floor(subtotalCUP * (cfg.maxRedeemPercent / 100));
  const maxPointsByCap = Math.floor(maxDiscountCUP / cfg.cupValuePerPoint);
  const usablePoints = Math.max(0, Math.min(availablePoints, maxPointsByCap));
  return {
    maxPoints: usablePoints,
    discountCUP: usablePoints * cfg.cupValuePerPoint,
    cupValuePerPoint: cfg.cupValuePerPoint,
    enabled: cfg.enabled,
  };
}

export function recordLoyaltyOrderPoints(params: {
  storeId: string;
  storeName: string;
  orderNumber: string;
  pointsEarned: number;
  pointsRedeemed?: number;
  discountCUP?: number;
}) {
  const { storeId, storeName, orderNumber, pointsEarned, pointsRedeemed = 0, discountCUP = 0 } = params;
  const ledger = readLedger();
  const prev: StoreLoyaltyState = ledger[storeId] || {
    storeId,
    storeName,
    balance: 0,
    history: [],
  };

  let balance = Math.max(0, prev.balance);
  const history = [...prev.history];

  if (pointsRedeemed > 0) {
    balance = Math.max(0, balance - pointsRedeemed);
    history.unshift({
      id: `loy-red-${Date.now()}`,
      storeId,
      storeName,
      orderNumber,
      type: 'redeemed',
      points: pointsRedeemed,
      cupEquivalent: discountCUP,
      description: `Canje en pedido ${orderNumber}`,
      createdAt: Date.now(),
    });
  }

  if (pointsEarned > 0) {
    balance += pointsEarned;
    history.unshift({
      id: `loy-earn-${Date.now()}`,
      storeId,
      storeName,
      orderNumber,
      type: 'earned',
      points: pointsEarned,
      cupEquivalent: 0,
      description: `Compra confirmada (${orderNumber})`,
      createdAt: Date.now(),
    });
  }

  ledger[storeId] = {
    storeId,
    storeName,
    balance,
    history: history.slice(0, 50),
  };

  writeLedger(ledger);
  return ledger[storeId];
}
