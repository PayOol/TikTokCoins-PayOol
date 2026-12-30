// Client LeekPay (https://www.leekpay.me/docs), API REST v1.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const SECRET_KEY = /^sk_(live|test)_[A-Za-z0-9]{10,200}$/;
export const WEBHOOK_SECRET = /^whsec_[\x21-\x7E]{8,200}$/;
const TOLERANCE_S = 300;

export class LeekPayError extends Error {}

export function createLeekPay(getConfig, { apiUrl = 'https://leekpay.fr/api/v1' } = {}) {
  async function request(method, path, body) {
    const { secretKey } = getConfig();
    if (!secretKey) throw new LeekPayError('Clé secrète LeekPay absente.');
    let res;
    let data;
    try {
      res = await fetch(`${apiUrl}${path}`, {
        method,
        redirect: 'error',
        headers: { Accept: 'application/json', Authorization: `Bearer ${secretKey}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000)
      });
      data = await res.json();
    } catch (error) {
      throw new LeekPayError(`LeekPay injoignable ou réponse illisible : ${error.message}`);
    }
    if (!res.ok || !data?.data || typeof data.data !== 'object') throw new LeekPayError(`LeekPay a refusé la demande (HTTP ${res.status}).`);
    return data.data;
  }

  return {
    // Le secret webhook est facultatif : sans lui, le statut est demandé à LeekPay avec la clé secrète.
    isConfigured: () => Boolean(getConfig().secretKey),
    hasWebhook: () => Boolean(getConfig().webhookSecret),
    environment: () => (getConfig().secretKey.startsWith('sk_test_') ? 'sandbox' : 'production'),
    async createCheckout({ amount, currency, description, returnUrl, cancelUrl, webhookUrl, email, orderId }) {
      const data = await request('POST', '/checkout', {
        amount, currency, description,
        return_url: returnUrl,
        cancel_url: cancelUrl,
        ...(webhookUrl ? { webhook_url: webhookUrl } : {}),
        customer_email: email,
        customer_name: 'Client PayOol',
        metadata: { order_id: orderId, app: 'TikTokCoins' }
      });
      if (typeof data.id !== 'string' || !data.id || !/^https:\/\//i.test(String(data.payment_url || ''))) {
        throw new LeekPayError('LeekPay n’a pas renvoyé de page de paiement.');
      }
      return { id: data.id, paymentUrl: data.payment_url };
    },
    async checkout(id) {
      const data = await request('GET', `/checkout/${encodeURIComponent(id)}`);
      return { ...data, orderId: data.metadata?.order_id };
    },
    // X-LeekPay-Signature-V2 : t=<timestamp>,v1=<HMAC-SHA256 de "timestamp.corps">
    verifySignature(rawBody, header, now = Math.floor(Date.now() / 1000)) {
      const { webhookSecret } = getConfig();
      const m = /^t=(\d{1,12}),\s*v1=([a-f0-9]{64})$/.exec(String(header || '').trim());
      if (!webhookSecret || !m || Math.abs(now - Number(m[1])) >= TOLERANCE_S) return false;
      const expected = createHmac('sha256', webhookSecret).update(`${m[1]}.`).update(rawBody).digest();
      return timingSafeEqual(expected, Buffer.from(m[2], 'hex'));
    }
  };
}
