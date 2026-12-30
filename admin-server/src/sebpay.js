// Client SebPay (https://app.sebpay.africa/fr/docs/checkout), checkout hébergé : le client paie sur
// la page SebPay. Aucune autorisation « API directe » ni adresse IP à déclarer.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const SEBPAY_PUBLIC_KEY = /^pk_(live|test)_[\x21-\x7E]{8,200}$/;
export const SEBPAY_SECRET_KEY = /^sk_(live|test)_[\x21-\x7E]{8,200}$/;
const LIVE_URL = 'https://api.sebpay.africa/api/v1';
const SANDBOX_URL = 'https://api.sandbox.sebpay.africa/api/v1';
const TOLERANCE_S = 300;

export class SebPayError extends Error {}

export function createSebPay(getConfig, { apiUrl } = {}) {
  const isTest = () => getConfig().publicKey.startsWith('pk_test_');

  async function request(method, path, body) {
    const { publicKey, secretKey } = getConfig();
    if (!publicKey || !secretKey) throw new SebPayError('Clés SebPay absentes.');
    let res;
    let data;
    try {
      res = await fetch(`${apiUrl || (isTest() ? SANDBOX_URL : LIVE_URL)}${path}`, {
        method,
        redirect: 'error',
        headers: { Accept: 'application/json', 'X-Public-Key': publicKey, 'X-Secret-Key': secretKey, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000)
      });
      data = await res.json();
    } catch (error) {
      throw new SebPayError(`SebPay injoignable ou réponse illisible : ${error.message}`);
    }
    // La session est renvoyée directement ou dans « data ».
    const session = data?.data || data;
    if (!res.ok || data?.success === false || typeof session !== 'object') {
      throw new SebPayError(`SebPay a refusé la demande (HTTP ${res.status}) : ${data?.errors?.code || ''} ${String(data?.message || '').slice(0, 200)}`);
    }
    return session;
  }

  return {
    isConfigured: () => Boolean(getConfig().publicKey && getConfig().secretKey),
    hasWebhook: () => Boolean(getConfig().webhookSecret),
    environment: () => (isTest() ? 'sandbox' : 'production'),

    async createCheckout({ amount, currency, description, returnUrl, cancelUrl, webhookUrl, email, orderId }) {
      const session = await request('POST', '/checkout/sessions', {
        amount, currency, description,
        redirect_url: returnUrl,
        cancel_url: cancelUrl,
        ...(webhookUrl ? { callback_url: webhookUrl } : {}),
        external_reference: orderId,
        customer_email: email,
        metadata: { order_id: orderId, app: 'TikTokCoins' }
      });
      const url = String(session.checkout_url || '');
      if (!session.id || !/^https:\/\//i.test(url)) throw new SebPayError('SebPay n’a pas renvoyé de page de paiement.');
      return { id: String(session.id), paymentUrl: url };
    },

    // Seul transaction_status = approved signifie payé. Après un refus, le client peut réessayer sur la
    // même page : la commande n'échoue qu'une fois la session expirée, sans paiement encore en attente.
    async checkout(id) {
      const s = await request('GET', `/checkout/sessions/${encodeURIComponent(id)}`);
      const attempt = s.transaction_status;
      const status = attempt === 'approved' ? 'paid' : s.status === 'expired' && attempt !== 'pending' ? 'expired' : 'pending';
      return { status, amount: s.amount, currency: s.currency, orderId: s.external_reference, disputed: Boolean(s.refund || s.dispute) };
    },

    // X-SebPay-Webhook-Signature : t=<timestamp>,v1=<HMAC-SHA256 de "timestamp.corps">, deux v1 pendant un changement de secret.
    verifySignature(rawBody, header, now = Math.floor(Date.now() / 1000)) {
      const { webhookSecret } = getConfig();
      const m = /^t=(\d{1,12})((?:,\s*v1=[a-f0-9]{64}){1,2})$/.exec(String(header || '').trim());
      if (!webhookSecret || !m || Math.abs(now - Number(m[1])) >= TOLERANCE_S) return false;
      const expected = createHmac('sha256', webhookSecret).update(`${m[1]}.`).update(rawBody).digest();
      return m[2].match(/[a-f0-9]{64}/g).some((v) => timingSafeEqual(expected, Buffer.from(v, 'hex')));
    }
  };
}
