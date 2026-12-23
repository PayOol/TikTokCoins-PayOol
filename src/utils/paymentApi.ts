/**
 * Accès au serveur de paiement (admin-server/). Lui seul fixe les prix, détient les clés
 * et décide si une commande est payée.
 */
export const PAYMENT_API = (import.meta.env.VITE_PAYMENT_API || 'https://srv563641.hstgr.cloud/api').replace(/\/$/, '');

export type Gateway = 'afribapay' | 'leekpay';
export type OrderStatus = 'pending' | 'success' | 'failed' | 'cancelled';

export interface OrderProduct {
  service: 'coins' | 'accounts' | 'cards' | 'efootball';
  packageId: number | string;
  coins?: number; // montant sur mesure uniquement
}

export interface ServerOrder {
  orderId: string;
  status: OrderStatus;
  gateway: Gateway;
  service: OrderProduct['service'];
  label: string;
  coins: number | null;
  price: number;
  amount: number;
  currency: string;
}

export interface CreateOrderInput {
  gateway: Gateway;
  orderId: string;
  product: OrderProduct;
  email: string;
  payer?: { country: string; operator: string; phone: string; currency: string; otpCode?: string };
}

export class PaymentApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${PAYMENT_API}${path}`, {
      method: body ? 'POST' : 'GET',
      cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new PaymentApiError('Le serveur de paiement est injoignable. Vérifiez votre connexion et réessayez.', 0);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new PaymentApiError(data?.error || `Le serveur de paiement a répondu une erreur (${response.status}).`, response.status);
  }
  return data as T;
}

export const fetchGateways = async (): Promise<Gateway[]> => (await call<{ gateways: Gateway[] }>('/gateways')).gateways;

export const createOrder = (input: CreateOrderInput) => call<{ order: ServerOrder; paymentUrl: string | null }>('/orders', input);

export const fetchOrder = async (orderId: string): Promise<ServerOrder> => (
  (await call<{ order: ServerOrder }>(`/orders/${encodeURIComponent(orderId)}`)).order
);

export function generateOrderId(prefix: 'TKT' | 'CARD' | 'EFB'): string {
  const chars = 'ABCDEFGHIJKLMNPQRSTUVWXYZ2345678'; // 32 caractères : tirage uniforme
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `${prefix}-${Array.from(bytes, (b) => chars[b % 32]).join('')}`;
}

/* ── Informations de livraison ──
 * Gardées sur l'appareil du client jusqu'à la confirmation du paiement, puis effacées.
 * Elles ne sont jamais mises dans une adresse web ni envoyées à une passerelle. */

export interface DeliveryDetails {
  email: string;
  username?: string;
  password?: string;
  whatsapp?: string;
  desiredUsername?: string;
  cardName?: string;
  platform?: string;
  packageId?: string;
}

const DELIVERY_KEY = 'pendingDeliveries';
const DELIVERY_TTL_MS = 24 * 60 * 60 * 1000;
type StoredDeliveries = Record<string, { at: number; details: DeliveryDetails }>;

function readDeliveries(): StoredDeliveries {
  try {
    const stored = JSON.parse(localStorage.getItem(DELIVERY_KEY) || '{}') as StoredDeliveries;
    return Object.fromEntries(Object.entries(stored).filter(([, entry]) => Date.now() - entry.at < DELIVERY_TTL_MS));
  } catch {
    return {};
  }
}

const writeDeliveries = (deliveries: StoredDeliveries) => {
  if (Object.keys(deliveries).length) localStorage.setItem(DELIVERY_KEY, JSON.stringify(deliveries));
  else localStorage.removeItem(DELIVERY_KEY);
};

export const saveDelivery = (orderId: string, details: DeliveryDetails) => (
  writeDeliveries({ ...readDeliveries(), [orderId]: { at: Date.now(), details } })
);

export const readDelivery = (orderId: string): DeliveryDetails | null => readDeliveries()[orderId]?.details || null;

export function clearDelivery(orderId: string) {
  const deliveries = readDeliveries();
  delete deliveries[orderId];
  writeDeliveries(deliveries);
}

/** Au démarrage : retire les livraisons expirées et les mots de passe laissés par les anciennes versions. */
export function purgeStoredCredentials() {
  writeDeliveries(readDeliveries());
  try {
    const orders = JSON.parse(localStorage.getItem('pendingOrders') || '[]') as Array<Record<string, unknown>>;
    if (orders.some((order) => 'tiktok_password' in order)) {
      localStorage.setItem('pendingOrders', JSON.stringify(orders.map((order) => {
        const safe = { ...order };
        delete safe.tiktok_password;
        return safe;
      })));
    }
  } catch {
    localStorage.removeItem('pendingOrders');
  }
}
