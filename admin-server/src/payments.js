// Encaissements du site : création de commande au prix officiel, puis vérification auprès de la passerelle.
// Les informations de livraison sont chiffrées en base et ne sont jamais envoyées aux passerelles.
import { AfribaPayError } from './afribapay.js';
import { resolveProduct } from './catalog.js';
import { HttpError } from './http.js';
import { cleanDelivery, EMAIL } from './mail.js';

export const GATEWAY_NAMES = { afribapay: 'AfribaPay', leekpay: 'LeekPay', sebpay: 'SebPay' };
export const GATEWAYS = Object.keys(GATEWAY_NAMES);
export const isPaymentOrderId = (v) => typeof v === 'string' && /^(TKT|CARD|EFB)-[A-Z0-9]{12}$/.test(v);

const PREFIX = { coins: 'TKT', accounts: 'TKT', cards: 'CARD', efootball: 'EFB' };
const RATES_TTL_MS = 6 * 60 * 60 * 1000;
const MIN_CHECK_MS = 8000; // une vérification au plus toutes les 8 s par commande

export function createRates(url = 'https://open.er-api.com/v6/latest/XAF') {
  let cache = null;
  return async () => {
    if (cache && Date.now() - cache.at < RATES_TTL_MS) return cache.rates;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
      const { rates } = await res.json();
      if (res.ok && rates && Object.keys(rates).length) cache = { rates, at: Date.now() };
    } catch { /* fournisseur en panne : on garde les derniers taux connus */ }
    return cache?.rates || {};
  };
}

function mapStatus(raw) {
  const s = String(raw || '').toLowerCase();
  if (['success', 'successful', 'completed', 'paid', 'approved'].includes(s)) return 'success';
  if (['cancelled', 'canceled'].includes(s)) return 'cancelled';
  if (['failed', 'failure', 'rejected', 'declined', 'expired', 'error'].includes(s)) return 'failed';
  return 'pending';
}

export function createPaymentService({ db, settings, afribapay, leekpay, sebpay, rates, audit, publicUrl }) {
  const byId = db.prepare('SELECT * FROM orders WHERE order_id = ?');
  const insert = db.prepare(`INSERT INTO orders (order_id, gateway, environment, service, package_id, label, coins, price, amount, currency, email, country, operator, delivery, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`);
  const setGatewayId = db.prepare("UPDATE orders SET gateway_id = ?, updated_at = datetime('now') WHERE order_id = ?");
  // Une commande payée le reste.
  const setStatus = db.prepare(`UPDATE orders SET status = ?, error = ?, updated_at = datetime('now'),
    paid_at = CASE WHEN ? = 'success' THEN datetime('now') ELSE paid_at END WHERE order_id = ? AND status != 'success'`);
  const setChecked = db.prepare('UPDATE orders SET checked_ms = ? WHERE order_id = ?');

  const client = { afribapay, leekpay, sebpay };
  const switchedOn = (name) => settings.get(`gateway_${name}`, name === 'afribapay' ? '1' : '0') === '1';
  // Ordre d'affichage choisi dans l'admin ; une passerelle absente du réglage passe à la fin.
  const gatewayOrder = (value = settings.get('gateway_order')) => {
    const chosen = String(value).split(',').filter((name) => GATEWAYS.includes(name));
    return [...new Set([...chosen, ...GATEWAYS])];
  };
  const enabled = () => gatewayOrder().filter((name) => switchedOn(name) && client[name].isConfigured());

  async function convert(price, currency) {
    if (currency === 'XAF' || currency === 'XOF') return price;
    const rate = Number((await rates())[currency]);
    if (!(rate > 0)) throw new HttpError(503, `Le paiement en ${currency} est indisponible pour le moment.`);
    return Math.max(1, Math.round(price * rate));
  }

  function change(order, status, error = null) {
    if (order.status !== status && setStatus.run(status, error, status, order.order_id).changes) {
      audit(null, 'commande.statut', `${order.order_id} : ${order.status} → ${status}${error ? ` (${error})` : ''}`, null);
    }
    return byId.get(order.order_id);
  }

  async function startAfribaPay(order, payer) {
    let data;
    try {
      data = await afribapay.payin({
        ...payer, amount: order.amount, currency: order.currency, orderId: order.order_id,
        notifyUrl: `${publicUrl}/webhooks/afribapay`
      });
    } catch (error) {
      const http = error instanceof AfribaPayError && !error.network ? error.httpStatus : 0;
      const refused = error.unavailable || (http >= 400 && http < 500 && http !== 408 && http !== 409);
      // Réponse incertaine : le client a peut-être reçu la demande sur son téléphone, on suit la commande.
      if (!refused) {
        console.error(`AfribaPay ${order.order_id} : ${error.message}`);
        return null;
      }
      change(order, 'failed', String(error.message).slice(0, 300));
      throw new HttpError(502, error.unavailable
        ? 'AfribaPay est momentanément indisponible. Réessayez plus tard ou choisissez un autre moyen de paiement.'
        : `AfribaPay a refusé le paiement : ${error.message}`);
    }
    if (data.transaction_id) setGatewayId.run(String(data.transaction_id), order.order_id);
    const url = String(data.provider_link || data.payment_url || data.url || '');
    return /^https:\/\//i.test(url) ? url : null;
  }

  // LeekPay et SebPay : le client paie sur la page de la passerelle, puis revient sur le site.
  async function startHosted(order, siteUrl) {
    const { gateway } = order;
    const page = (name) => `${siteUrl}/payment/${name}?orderId=${order.order_id}`;
    try {
      const checkout = await client[gateway].createCheckout({
        orderId: order.order_id,
        amount: order.amount,
        currency: order.currency,
        description: `${order.label} - PayOol (${order.order_id})`,
        returnUrl: page('confirmation'),
        cancelUrl: `${page('failure')}&status=cancelled`,
        webhookUrl: client[gateway].hasWebhook() ? `${publicUrl}/webhooks/${gateway}` : '',
        email: order.email
      });
      setGatewayId.run(checkout.id, order.order_id);
      return checkout.paymentUrl;
    } catch (error) {
      console.error(`${GATEWAY_NAMES[gateway]} ${order.order_id} : ${error.message}`);
      change(order, 'failed', String(error.message).slice(0, 300));
      throw new HttpError(502, `${GATEWAY_NAMES[gateway]} est momentanément indisponible. Réessayez plus tard ou choisissez un autre moyen de paiement.`);
    }
  }

  async function checkPayer(p) {
    let countries;
    try { countries = await afribapay.countries(); } catch {
      throw new HttpError(503, 'AfribaPay est momentanément indisponible. Réessayez plus tard ou choisissez un autre moyen de paiement.');
    }
    const country = Object.values(countries).find((c) => c.country_code === p.country);
    const entry = country && Object.entries(country.currencies || {}).find(([code]) => code === p.currency)?.[1];
    if (!entry?.operators?.some((o) => o.operator_code === p.operator)) throw new HttpError(400, 'Pays ou opérateur invalide.');
    if (!/^\d{8,15}$/.test(String(p.phone || ''))) throw new HttpError(400, 'Numéro de téléphone invalide.');
    if (p.otpCode && !/^[A-Za-z0-9]{3,12}$/.test(String(p.otpCode))) throw new HttpError(400, 'Code OTP invalide.');
    return { country: p.country, operator: p.operator, phone: String(p.phone), otpCode: p.otpCode ? String(p.otpCode) : '' };
  }

  const service = {
    enabled,
    switchedOn,
    gatewayOrder,
    get: (orderId) => (isPaymentOrderId(orderId) ? byId.get(orderId) || null : null),

    async create(input, siteUrl) {
      const gateway = input?.gateway;
      if (!enabled().includes(gateway)) throw new HttpError(409, 'Ce moyen de paiement est désactivé. Rechargez la page.');
      const product = resolveProduct(input.product);
      if (!product) throw new HttpError(400, 'Article inconnu. Rechargez la page.');
      if (!isPaymentOrderId(input.orderId) || !input.orderId.startsWith(`${PREFIX[product.service]}-`)) throw new HttpError(400, 'Numéro de commande invalide.');
      const email = String(input.email || '').trim();
      if (email.length > 200 || !EMAIL.test(email)) throw new HttpError(400, 'Adresse email invalide.');

      const payer = gateway === 'afribapay' ? await checkPayer(input.payer || {}) : null;
      const currency = payer ? input.payer.currency : 'XOF';
      const amount = await convert(product.price, currency);
      const delivery = cleanDelivery(input.delivery);
      if (byId.get(input.orderId)) throw new HttpError(409, 'Cette commande existe déjà.');
      // Enregistrée avant l'appel : aucun paiement ne peut exister sans trace.
      insert.run(input.orderId, gateway, client[gateway].environment(), product.service, product.packageId, product.label, product.coins,
        product.price, amount, currency, email, payer?.country || null, payer?.operator || null, delivery && settings.seal(JSON.stringify(delivery)));
      const order = byId.get(input.orderId);
      const paymentUrl = payer ? await startAfribaPay(order, payer) : await startHosted(order, siteUrl);
      return { order: byId.get(order.order_id), paymentUrl };
    },

    // La passerelle est la seule source de vérité. `force` : notification signée.
    async verify(order, { force = false } = {}) {
      if (order.status === 'success' || order.status === 'review') return order;
      if (!force && (order.status !== 'pending' || Date.now() - (order.checked_ms || 0) < MIN_CHECK_MS)) return order;
      // Un paiement de test ne peut jamais valider une commande réelle, et inversement.
      if (order.environment !== client[order.gateway].environment()) return order;
      const hosted = order.gateway !== 'afribapay';
      if (hosted && !order.gateway_id) return order;
      setChecked.run(Date.now(), order.order_id);

      const data = hosted
        ? await client[order.gateway].checkout(order.gateway_id)
        : await afribapay.status({ orderId: order.order_id });
      const status = mapStatus(data.status);
      if (status === 'pending') return order;
      if (status !== 'success') return change(order, status, typeof data.message === 'string' ? data.message.slice(0, 300) : null);

      // Contrôlés dès que la passerelle les renvoie.
      const amount = hosted ? data.amount : data.original_amount;
      const remoteId = hosted ? data.orderId : data.order_id;
      const mismatch = (amount != null && Number(amount) !== order.amount)
        || (data.currency && data.currency !== order.currency)
        || (remoteId && remoteId !== order.order_id);
      if (data.disputed) return change(order, 'review', 'Paiement remboursé ou contesté chez la passerelle.');
      return mismatch
        ? change(order, 'review', 'Montant, devise ou commande différents chez la passerelle.')
        : change(order, 'success');
    },

    // Rattrape les notifications perdues ou absentes (LeekPay ou SebPay sans webhook) ; l'intervalle s'allonge avec l'âge de la commande.
    async refreshOpen() {
      db.exec("UPDATE orders SET delivery = NULL WHERE delivery IS NOT NULL AND created_at < datetime('now', '-7 days')");
      const open = db.prepare(`SELECT * FROM orders WHERE status = 'pending' AND created_at > datetime('now', '-1 day')
        AND (checked_ms IS NULL OR (? - checked_ms) / 1000 > MAX(150, (strftime('%s', 'now') - strftime('%s', created_at)) / 4))
        ORDER BY created_at DESC LIMIT 10`).all(Date.now());
      for (const order of open) {
        try { await service.verify(order); } catch (error) { console.error(`Vérification ${order.order_id} : ${error.message}`); }
      }
    }
  };
  return service;
}
