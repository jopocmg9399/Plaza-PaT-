import { Order, OrderStatus } from '../types';
import { db } from '../firebase';
import { doc, getDoc, updateDoc, setDoc, serverTimestamp } from 'firebase/firestore';

const CUSTOMER_ORDERS_KEY = 'pati_customer_orders';

export function generateReadableOrderNumber(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `PATI-${yy}${mm}${dd}-${rand}`;
}

export function normalizeOrderStatusLabel(status?: OrderStatus | string): {
  label: string;
  step: number;
  color: string;
} {
  switch (status) {
    case 'preparando':
    case 'confirmed':
      return { label: 'En preparación', step: 2, color: 'amber' };
    case 'en_camino':
    case 'shipped':
      return { label: 'En camino', step: 3, color: 'indigo' };
    case 'entregado':
    case 'delivered':
      return { label: 'Entregado', step: 4, color: 'emerald' };
    case 'cancelado':
    case 'cancelled':
      return { label: 'Cancelado', step: 0, color: 'rose' };
    case 'pendiente':
    case 'pending':
    default:
      return { label: 'Recibido', step: 1, color: 'blue' };
  }
}

export function getSavedCustomerOrders(): Order[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOMER_ORDERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomerOrderLocally(order: Order) {
  if (typeof window === 'undefined' || !order) return;
  try {
    const current = getSavedCustomerOrders();
    const filtered = current.filter(
      (o) => o.id !== order.id && (!order.orderNumber || o.orderNumber !== order.orderNumber)
    );
    const next = [order, ...filtered].slice(0, 80);
    localStorage.setItem(CUSTOMER_ORDERS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('pati_orders_updated', { detail: next }));
  } catch {}
}

export function updateLocalOrderStatus(orderIdOrNumber: string, newStatus: OrderStatus, note?: string) {
  if (typeof window === 'undefined') return;
  try {
    const current = getSavedCustomerOrders();
    const updated = current.map((o) => {
      if (o.id === orderIdOrNumber || o.orderNumber === orderIdOrNumber) {
        const hist = Array.isArray(o.trackingHistory) ? [...o.trackingHistory] : [];
        hist.push({ status: newStatus, timestamp: Date.now(), note });
        return { ...o, status: newStatus, trackingHistory: hist };
      }
      return o;
    });
    localStorage.setItem(CUSTOMER_ORDERS_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('pati_orders_updated', { detail: updated }));
  } catch {}
}

function normalizePhone(phone: string): string {
  return String(phone || '').replace(/\D/g, '').slice(-8);
}

/**
 * Guest-accessible order tracking: searches local saved orders first, then Firestore by orderNumber + phone verification.
 */
export async function findOrderForTracking(
  orderNumberOrId: string,
  phoneInput: string
): Promise<Order | null> {
  const cleanCode = String(orderNumberOrId || '').trim().toUpperCase();
  const cleanPhone8 = normalizePhone(phoneInput);
  if (!cleanCode || cleanPhone8.length < 6) return null;

  // 1. Check local customer orders (and sync later if Firestore has fresher status)
  const localOrders = getSavedCustomerOrders();
  const localMatch = localOrders.find((o) => {
    const codeMatch =
      String(o.orderNumber || '').toUpperCase() === cleanCode ||
      String(o.id || '').toUpperCase() === cleanCode;
    const phoneMatch = normalizePhone(o.customerPhone) === cleanPhone8;
    return codeMatch && phoneMatch;
  });

  // 2. Try non-PII public order_tracking document directly by orderNumber
  try {
    const trackingSnap = await getDoc(doc(db, 'order_tracking', cleanCode));
    if (trackingSnap.exists()) {
      const tData = trackingSnap.data() as any;
      if (normalizePhone(tData.phoneTail) === cleanPhone8) {
        const merged: Order = {
          ...(localMatch || {}),
          id: localMatch?.id || cleanCode,
          orderNumber: cleanCode,
          storeId: tData.storeId || localMatch?.storeId || '',
          storeName: tData.storeName || localMatch?.storeName || 'Tienda PaTí',
          customerName: localMatch?.customerName || 'Cliente PaTí',
          customerPhone: localMatch?.customerPhone || phoneInput,
          customerAddress: localMatch?.customerAddress || '',
          items: localMatch?.items || [],
          total: Number(tData.totalCUP ?? localMatch?.total ?? 0),
          totalCUP: Number(tData.totalCUP ?? localMatch?.totalCUP ?? 0),
          totalMLC: Number(tData.totalMLC ?? localMatch?.totalMLC ?? 0),
          deliveryMethod: tData.deliveryMethod || localMatch?.deliveryMethod || 'delivery',
          paymentMethod: localMatch?.paymentMethod || 'cash',
          status: tData.status || localMatch?.status || 'pendiente',
          createdAt: localMatch?.createdAt || Date.now(),
        };
        saveCustomerOrderLocally(merged);
        return merged;
      }
    }
  } catch (e) {
    console.warn('Firestore tracking lookup fallback to local:', e);
  }

  return localMatch || null;
}

export async function syncOrderStatusUpdate(orderId: string, orderNumber: string | undefined, newStatus: OrderStatus) {
  updateLocalOrderStatus(orderId, newStatus);
  if (orderNumber) updateLocalOrderStatus(orderNumber, newStatus);
  try {
    await updateDoc(doc(db, 'orders', orderId), { status: newStatus });
  } catch (e) {
    console.warn('Order status update deferred:', e);
  }
  if (orderNumber) {
    try {
      await setDoc(
        doc(db, 'order_tracking', String(orderNumber).trim().toUpperCase()),
        { status: newStatus, updatedAt: serverTimestamp() },
        { merge: true }
      );
    } catch (e) {
      console.warn('Order tracking projection update deferred:', e);
    }
  }
}
