// Email envoyé au marchand pour chaque commande payée.
// Le conteneur prépare les messages ; deploy/send-order-mails.sh les remet au Postfix du VPS.

export const EMAIL = /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/;
const MAX_RECIPIENTS = 5;

/** Adresses séparées par des virgules, sans doublon. Renvoie null si l'une est invalide ou s'il y en a trop. */
export function parseRecipients(input) {
  const list = [...new Set(String(input || '').toLowerCase().split(/[\s,;]+/).filter(Boolean))];
  return list.length <= MAX_RECIPIENTS && list.every((email) => email.length <= 200 && EMAIL.test(email)) ? list : null;
}

const FIELDS = ['username', 'password', 'whatsapp', 'desiredUsername', 'cardName', 'platform'];
const GATEWAY_NAMES = { afribapay: 'AfribaPay', leekpay: 'LeekPay', sebpay: 'SebPay' };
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

const base64 = (text) => Buffer.from(text, 'utf8').toString('base64').replace(/.{76}/g, '$&\n');
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Couleurs des cartes : [fond, bordure, texte]
const INDIGO = ['#f8fafc', '#6366f1', '#1e293b'];
const RED = ['#fef2f2', '#ef4444', '#1e293b'];
const BLUE = ['#eff6ff', '#3b82f6', '#1e293b'];
const GREEN = ['#ecfdf5', '#10b981', '#1e293b'];

/** Informations à livrer : [icône, libellé, valeur, couleurs]. */
function deliveryRows(order, d) {
  if (order.service === 'coins') return [['👤', 'Nom d’utilisateur TikTok', d.username, RED], ['🔐', 'Mot de passe TikTok', d.password, RED]];
  if (order.service === 'accounts') return [['✨', 'Nom d’utilisateur souhaité', d.desiredUsername, BLUE]];
  if (order.service === 'efootball') return [['👤', 'Konami ID ou email', d.username, RED], ['🔐', 'Mot de passe Konami', d.password, RED], ['🎮', 'Plateforme', d.platform, BLUE]];
  return [['💳', 'Carte', d.cardName, BLUE]];
}

function cell([icon, label, value, [background, border, color]], { width = '', size = 16, link = '' } = {}) {
  const shown = escape(value || '—');
  return `<td${width && ` width="${width}"`} bgcolor="${background}" style="background:${background};padding:15px;border-left:4px solid ${border};border-radius:8px;vertical-align:top;">
<p style="margin:0;font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.5px;">${icon} ${escape(label)}</p>
<p style="margin:5px 0 0 0;font-size:${size}px;color:${color};font-weight:600;word-break:break-word;white-space:pre-wrap;">${link ? `<a href="${escape(link)}" style="color:${color};">${shown}</a>` : shown}</p></td>`;
}
const table = (cells) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;"><tr>${cells}</tr></table>`;
const card = (row, options) => table(cell(row, options));
const notice = (title, text, [background, border, color]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;"><tr><td bgcolor="${background}" style="background:${background};border:2px solid ${border};padding:18px;border-radius:12px;">
<p style="margin:0;color:${color};font-weight:600;font-size:14px;">${title}</p>
<p style="margin:8px 0 0 0;color:${color};font-size:13px;line-height:1.5;">${text}</p></td></tr></table>`;

export function buildOrderMail(order, delivery, recipient) {
  const isTest = order.environment === 'sandbox';
  const service = SERVICE_NAMES[order.service];
  const price = `${order.price.toLocaleString('fr-FR')} FCFA`;
  const paid = ['XAF', 'XOF'].includes(order.currency) ? '' : `${order.amount.toLocaleString('fr-FR')} ${order.currency}`;
  const date = new Date(`${order.paid_at.replace(' ', 'T')}Z`).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Africa/Douala' });
  const rows = delivery ? deliveryRows(order, delivery) : [];
  const whatsapp = delivery?.whatsapp || '';
  const digits = whatsapp.replace(/\D/g, '');
  const missing = 'Informations non reçues : contactez le client par email.';

  // Version texte, pour les messageries qui n'affichent pas le HTML.
  const lines = (list) => list.map(([label, value]) => `- ${label} : ${value || '—'}`);
  const text = [
    ...(isTest ? ['PAIEMENT DE TEST : NE PAS LIVRER', ''] : []),
    'Paiement confirmé par la passerelle.',
    '',
    'COMMANDE',
    ...lines([
      ['Numéro', order.order_id], ['Service', service], ['Article', order.label], ['Prix', price],
      ...(paid ? [['Montant payé', paid]] : []),
      ['Payé avec', GATEWAY_NAMES[order.gateway]], ['Date', date]
    ]),
    '',
    'CLIENT',
    ...lines([['Email', order.email], ['WhatsApp', whatsapp]]),
    '',
    'LIVRAISON',
    ...(delivery ? lines(rows.map(([, label, value]) => [label, value])) : [missing])
  ].join('\n');

  // Styles en ligne et tableaux : les messageries ignorent les feuilles de style.
  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escape(service)}</title></head>
<body style="margin:0;padding:0;background-color:#f5f5f5;font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;">${escape(`${order.label} · ${price}`)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f5f5f5" style="background-color:#f5f5f5;"><tr><td align="center" style="padding:20px 10px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.1);">
<tr><td align="center" bgcolor="#8b5cf6" style="background:linear-gradient(135deg,#6366f1 0%,#8b5cf6 50%,#ec4899 100%);padding:30px 20px;text-align:center;">
<h1 style="color:#ffffff;margin:0;font-size:22px;font-weight:700;">${escape(service)}</h1>
<p style="color:#ffffff;margin:10px 0 0 0;font-size:14px;">PayOol™</p>
<span style="display:inline-block;margin-top:15px;padding:8px 20px;background:rgba(255,255,255,0.2);color:#ffffff;border-radius:20px;font-size:12px;font-weight:600;">${isTest ? 'PAIEMENT DE TEST' : 'COMMANDE PAYÉE ✓'}</span>
</td></tr>
<tr><td style="padding:25px 20px;">
${[
    isTest ? notice('🧪 PAIEMENT DE TEST', 'Aucun argent reçu : ne livrez pas cette commande.', RED.with(2, '#991b1b')) : '',
    delivery ? '' : notice('⚠️ INFORMATIONS NON REÇUES', 'Le client a payé, mais ses informations de livraison manquent. Contactez-le par email.', RED.with(2, '#991b1b')),
    card(['📋', 'Numéro de commande', order.order_id, INDIGO]),
    ...rows.map((row) => card(row)),
    card(['📧', 'Email du client', order.email, INDIGO], { size: 14, link: `mailto:${order.email}` }),
    order.service === 'cards' && !whatsapp ? '' : card(['📱', 'Numéro WhatsApp', whatsapp, GREEN], digits.length >= 8 ? { link: `https://wa.me/${digits}` } : {}),
    table(`${cell(['💎', 'Article', order.label, ['#f0fdf4', '#22c55e', '#15803d']], { width: '48%' })}<td width="4%"></td>${cell(['💰', 'Prix', price, ['#fffbeb', '#f59e0b', '#b45309']], { width: '48%' })}`),
    paid ? card(['💱', 'Montant payé', paid, INDIGO], { size: 14 }) : '',
    card(['✅', 'Payé avec', GATEWAY_NAMES[order.gateway], INDIGO], { size: 14 }),
    card(['📅', 'Date', date, INDIGO], { size: 14 }),
    notice('⚠️ IMPORTANT', 'Traitez cette commande rapidement. Les informations du client sont confidentielles : supprimez cet email après la livraison.', ['#fef3c7', '#f59e0b', '#92400e'])
  ].filter(Boolean).join('\n')}
</td></tr>
<tr><td align="center" bgcolor="#f8fafc" style="background:#f8fafc;padding:20px;text-align:center;border-top:1px solid #e2e8f0;"><p style="margin:0;font-size:13px;color:#64748b;font-weight:600;">PayOol™ - TikTok Coins &amp; Comptes</p></td></tr>
</table></td></tr></table></body></html>`;

  const boundary = `payool-${order.order_id}`;
  const part = (type, content) => [`--${boundary}`, `Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', base64(content)];
  return [
    'From: PayOol <noreply@payool.net>',
    `To: ${recipient}`,
    `Reply-To: ${order.email}`,
    `Subject: ${header(`${isTest ? '[TEST] ' : ''}Commande payée ${order.order_id} - ${order.label}`)}`,
    `Message-ID: <${order.order_id}.${Date.now()}@payool.net>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    ...part('text/plain', text),
    ...part('text/html', html),
    `--${boundary}--`
  ].join('\n');
}

export function createOutbox({ db, settings }) {
  const recipients = () => (parseRecipients(settings.get('order_email')) || []).join(', ');
  const waiting = db.prepare("SELECT order_id FROM orders WHERE status = 'success' AND mailed_at IS NULL ORDER BY paid_at LIMIT 20");
  const byId = db.prepare("SELECT * FROM orders WHERE order_id = ? AND status = 'success' AND mailed_at IS NULL");
  const mark = db.prepare("UPDATE orders SET mailed_at = datetime('now') WHERE order_id = ? AND status = 'success'");
  return {
    list: () => (recipients() ? waiting.all().map((o) => o.order_id) : []),
    show(orderId) {
      const order = byId.get(orderId);
      const to = recipients();
      if (!order || !to) return '';
      let delivery = null;
      if (order.delivery) {
        // Illisible : mieux vaut un email sans les identifiants que pas d'email.
        try { delivery = JSON.parse(settings.open(order.delivery)); } catch { /* voir ci-dessus */ }
      }
      return buildOrderMail(order, delivery, to);
    },
    sent: (orderId) => mark.run(orderId).changes
  };
}
