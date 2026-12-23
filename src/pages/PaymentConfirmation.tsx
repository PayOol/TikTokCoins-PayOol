import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle, Clock, XCircle } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import emailjs from '@emailjs/browser';
import { Layout } from '../components/Layout';
import { updateTransactionStatus } from '../utils/localStorage';
import { clearDelivery, DeliveryDetails, fetchOrder, PaymentApiError, readDelivery, ServerOrder } from '../utils/paymentApi';

// Configuration EmailJS
const EMAILJS_SERVICE_ID = 'service_zr57d2k';
const EMAILJS_TEMPLATE_ID = 'template_enecl1c';
const EMAILJS_PUBLIC_KEY = 'oOJl0jLVKr1t0kB23';

const SUPPORT_WHATSAPP_URL = 'https://wa.me/237654870372';
const POLL_INTERVAL_MS = 10000;
const MAX_ATTEMPTS = 30;

const SERVICE_NAMES: Record<ServerOrder['service'], string> = {
  coins: 'TikTok Coins',
  accounts: 'Compte TikTok Monétisable',
  cards: 'Carte Virtuelle PayOol',
  efootball: 'Pièces eFootball'
};
const SUCCESS_TYPES: Record<ServerOrder['service'], string> = { coins: 'coins', accounts: 'account', cards: 'card', efootball: 'efootball' };

const sentOrders = (): Array<{ order_id?: string }> => {
  try {
    return JSON.parse(localStorage.getItem('pendingOrders') || '[]');
  } catch {
    return [];
  }
};

/** L'article, les pièces et le prix viennent du serveur ; seules les informations de livraison viennent du client. */
async function sendOrderEmail(order: ServerOrder, delivery: DeliveryDetails) {
  const isEFootball = order.service === 'efootball';
  const templateParams = {
    order_id: order.orderId,
    service_type: SERVICE_NAMES[order.service],
    tiktok_username: delivery.username || '—',
    tiktok_password: delivery.password || '—',
    desired_username: (order.service === 'cards' ? delivery.cardName : isEFootball ? delivery.platform : delivery.desiredUsername) || '—',
    konami_id_or_email: (isEFootball && delivery.username) || '—',
    efootball_platform: delivery.platform || '—',
    client_email: delivery.email,
    client_whatsapp: delivery.whatsapp || '—',
    coins_amount: order.coins?.toLocaleString() || '—',
    price: order.price.toLocaleString(),
    date: new Date().toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })
  };
  await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, templateParams, EMAILJS_PUBLIC_KEY);

  // Trace locale sans identifiant ni mot de passe.
  localStorage.setItem('pendingOrders', JSON.stringify([
    ...sentOrders(),
    { order_id: order.orderId, desired_username: templateParams.desired_username, status: 'sent', sentAt: new Date().toISOString() }
  ]));
  clearDelivery(order.orderId);
}

type View = 'checking' | 'slow' | 'sending' | 'sendError' | 'noDetails' | 'failed' | 'unknown';

export const PaymentConfirmation = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Un prestataire peut ajouter ses paramètres à la suite : on ne garde que le numéro.
  const orderId = searchParams.get('orderId')?.match(/^[A-Z]+-[A-Z0-9]+/)?.[0] || '';
  const [view, setView] = useState<View>(orderId ? 'checking' : 'unknown');
  const [round, setRound] = useState(0);
  const paidOrder = useRef<ServerOrder | null>(null);
  const isDelivering = useRef(false);

  const deliver = useCallback(async (order: ServerOrder) => {
    if (isDelivering.current) return;
    isDelivering.current = true;
    paidOrder.current = order;
    updateTransactionStatus(order.orderId, 'success');

    const delivery = readDelivery(order.orderId);
    if (!sentOrders().some((sent) => sent.order_id === order.orderId)) {
      if (!delivery) {
        setView('noDetails');
        return;
      }
      setView('sending');
      try {
        await sendOrderEmail(order, delivery);
      } catch (error) {
        console.error('Envoi de la commande impossible :', error);
        isDelivering.current = false;
        setView('sendError');
        return;
      }
    }

    const params = new URLSearchParams({ orderId: order.orderId, type: SUCCESS_TYPES[order.service], price: String(order.price) });
    if (delivery?.packageId) params.set('package', delivery.packageId);
    if (delivery?.cardName) params.set('card', delivery.cardName);
    navigate(`/payment/success?${params}`, { replace: true });
  }, [navigate]);

  useEffect(() => {
    if (!orderId) return;
    let stopped = false;
    let timer = 0;

    const check = async (attempt: number) => {
      try {
        const order = await fetchOrder(orderId);
        if (stopped) return;
        if (order.status === 'success') {
          await deliver(order);
          return;
        }
        if (order.status !== 'pending') {
          updateTransactionStatus(orderId, 'failed');
          setView('failed');
          return;
        }
      } catch (error) {
        if (stopped) return;
        if (error instanceof PaymentApiError && error.status === 404) {
          setView('unknown');
          return;
        }
      }
      if (attempt >= MAX_ATTEMPTS) setView('slow');
      else timer = window.setTimeout(() => check(attempt + 1), POLL_INTERVAL_MS);
    };

    check(1);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [orderId, round, deliver]);

  const isError = view === 'failed' || view === 'unknown';
  const isPaid = view === 'sending' || view === 'sendError' || view === 'noDetails';
  const Icon = isError ? XCircle : isPaid ? CheckCircle : Clock;
  const support = `${SUPPORT_WHATSAPP_URL}?text=${encodeURIComponent(`Bonjour PayOol, ma commande ${orderId}`)}`;

  return (
    <Layout balance={0} hideBalance={true}>
      <div className="max-w-2xl mx-auto mt-12 p-8 bg-[var(--card-bg)] rounded-[var(--radius-lg)] shadow-[var(--shadow-md)] border border-[var(--border-dark)] text-center">
        <Icon className={`w-16 h-16 mx-auto mb-6 ${isError ? 'text-red-400' : isPaid ? 'text-green-400' : 'text-[var(--tiktok-blue)]'}`} />
        <h1 className="text-2xl font-bold mb-3">{t(`paymentCheck.${view}.title`)}</h1>
        <p className="text-[var(--text-secondary)] mb-4">{t(`paymentCheck.${view}.text`)}</p>
        {orderId && <p className="text-sm mb-6">{t('orderNumber', 'Numéro de commande')} : <strong>{orderId}</strong></p>}

        {(view === 'checking' || view === 'sending') && (
          <div className="w-6 h-6 border-2 border-[var(--tiktok-blue)] border-t-transparent rounded-full animate-spin mx-auto" />
        )}

        <div className="flex flex-wrap justify-center gap-3">
          {view === 'slow' && (
            <button className="tiktok-button" onClick={() => { setView('checking'); setRound((value) => value + 1); }}>
              {t('paymentCheck.checkAgain')}
            </button>
          )}
          {view === 'sendError' && paidOrder.current && (
            <button className="tiktok-button" onClick={() => paidOrder.current && deliver(paidOrder.current)}>
              {t('paymentCheck.sendAgain')}
            </button>
          )}
          {view !== 'checking' && view !== 'sending' && (
            <a href={support} target="_blank" rel="noopener noreferrer" className="tiktok-button">
              {t('paymentCheck.support')}
            </a>
          )}
          {isError && (
            <button className="tiktok-button" onClick={() => navigate('/')}>{t('paymentCheck.home')}</button>
          )}
        </div>
      </div>
    </Layout>
  );
};
