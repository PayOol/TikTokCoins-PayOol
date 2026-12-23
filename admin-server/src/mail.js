// Email envoyé au marchand pour chaque commande payée.
// Le conteneur prépare les messages ; deploy/send-order-mails.sh les remet au Postfix du VPS.

export const EMAIL = /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/;
const FIELDS = ['username', 'password', 'whatsapp', 'desiredUsername', 'cardName', 'platform'];
const GATEWAY_NAMES = { afribapay: 'AfribaPay', leekpay: 'LeekPay' };
const SERVICE_NAMES = { coins: 'TikTok Coins', accounts: 'Compte TikTok monétisable', cards: 'Carte virtuelle PayOol', efootball: 'Pièces eFootball' };

/** Garde seulement les champs connus, sur une ligne. Renvoie null si le client n'a rien transmis. */
export function cleanDelivery(input) {
  const clean = {};
  for (const name of FIELDS) {
    const value = input?.[name];
    // Le mot de passe est conservé tel quel, espaces compris.
    if (typeof value === 'string' && value.trim()) clean[name] = value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').slice(0, 200);
  }
  return Object.keys(clean).length ? clean : null;
}

const header = (text) => `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`;

function deliveryLines(order, d) {
  if (order.service === 'coins') return [['Nom d’utilisateur TikTok', d.username], ['Mot de passe TikTok', d.password]];
  if (order.service === 'accounts') return [['Nom d’utilisateur souhaité', d.desiredUsername]];
  if (order.service === 'efootball') return [['Konami ID ou email', d.username], ['Mot de passe Konami', d.password], ['Plateforme', d.platform]];
  return [['Carte', d.cardName]];
}

export function buildOrderMail(order, delivery, recipient) {
  const isTest = order.environment === 'sandbox';
  const date = new Date(`${order.paid_at.replace(' ', 'T')}Z`).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Africa/Douala' });
  const lines = (rows) => rows.map(([label, value]) => `- ${label} : ${value || '—'}`);
  const text = [
    ...(isTest ? ['PAIEMENT DE TEST : NE PAS LIVRER', ''] : []),
    'Paiement confirmé par la passerelle.',
    '',
    'COMMANDE',
    ...lines([
      ['Numéro', order.order_id], ['Service', SERVICE_NAMES[order.service]], ['Article', order.label],
      ['Prix', `${order.price.toLocaleString('fr-FR')} FCFA`],
      ...(['XAF', 'XOF'].includes(order.currency) ? [] : [['Montant payé', `${order.amount.toLocaleString('fr-FR')} ${order.currency}`]]),
      ['Payé avec', GATEWAY_NAMES[order.gateway]], ['Date', date]
    ]),
    '',
    'CLIENT',
    ...lines([['Email', order.email], ['WhatsApp', delivery?.whatsapp]]),
    '',
    'LIVRAISON',
    ...(delivery ? lines(deliveryLines(order, delivery)) : ['Informations non reçues : contactez le client par email.'])
  ].join('\n');

  return [
    'From: PayOol <noreply@payool.net>',
    `To: ${recipient}`,
    `Reply-To: ${order.email}`,
    `Subject: ${header(`${isTest ? '[TEST] ' : ''}Commande payée ${order.order_id} - ${order.label}`)}`,
    `Message-ID: <${order.order_id}.${Date.now()}@payool.net>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text, 'utf8').toString('base64').replace(/.{76}/g, '$&\n')
  ].join('\n');
}

export function createOutbox({ db, settings }) {
  const recipient = () => settings.get('order_email');
  const waiting = db.prepare("SELECT order_id FROM orders WHERE status = 'success' AND mailed_at IS NULL ORDER BY paid_at LIMIT 20");
  const byId = db.prepare("SELECT * FROM orders WHERE order_id = ? AND status = 'success' AND mailed_at IS NULL");
  const mark = db.prepare("UPDATE orders SET mailed_at = datetime('now') WHERE order_id = ? AND status = 'success'");
  return {
    list: () => (EMAIL.test(recipient()) ? waiting.all().map((o) => o.order_id) : []),
    show(orderId) {
      const order = byId.get(orderId);
      if (!order || !EMAIL.test(recipient())) return '';
      let delivery = null;
      if (order.delivery) {
        // Illisible : mieux vaut un email sans les identifiants que pas d'email.
        try { delivery = JSON.parse(settings.open(order.delivery)); } catch { /* voir ci-dessus */ }
      }
      return buildOrderMail(order, delivery, recipient());
    },
    sent: (orderId) => mark.run(orderId).changes
  };
}
