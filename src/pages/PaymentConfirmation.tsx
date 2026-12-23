import { useEffect, useState } from 'react';
import { Clock, XCircle } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Layout } from '../components/Layout';
import { updateTransactionStatus } from '../utils/localStorage';
import { fetchOrder, PaymentApiError, ServerOrder } from '../utils/paymentApi';

const SUPPORT_WHATSAPP_URL = 'https://wa.me/237654870372';
const POLL_INTERVAL_MS = 10000;
const MAX_ATTEMPTS = 30;

const SUCCESS_TYPES: Record<ServerOrder['service'], string> = { coins: 'coins', accounts: 'account', cards: 'card', efootball: 'efootball' };

type View = 'checking' | 'slow' | 'failed' | 'unknown';

export const PaymentConfirmation = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Un prestataire peut ajouter ses paramètres à la suite : on ne garde que le numéro.
  const orderId = searchParams.get('orderId')?.match(/^[A-Z]+-[A-Z0-9]+/)?.[0] || '';
  const [view, setView] = useState<View>(orderId ? 'checking' : 'unknown');
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!orderId) return;
    let stopped = false;
    let timer = 0;

    const check = async (attempt: number) => {
      try {
        const order = await fetchOrder(orderId);
        if (stopped) return;
        if (order.status === 'success') {
          // Le serveur envoie lui-même la commande au marchand.
          updateTransactionStatus(orderId, 'success');
          navigate(`/payment/success?${new URLSearchParams({ orderId, type: SUCCESS_TYPES[order.service], price: String(order.price) })}`, { replace: true });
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
  }, [orderId, round, navigate]);

  const isError = view === 'failed' || view === 'unknown';
  const Icon = isError ? XCircle : Clock;
  const support = `${SUPPORT_WHATSAPP_URL}?text=${encodeURIComponent(`Bonjour PayOol, ma commande ${orderId}`)}`;

  return (
    <Layout balance={0} hideBalance={true}>
      <div className="max-w-2xl mx-auto mt-12 p-8 bg-[var(--card-bg)] rounded-[var(--radius-lg)] shadow-[var(--shadow-md)] border border-[var(--border-dark)] text-center">
        <Icon className={`w-16 h-16 mx-auto mb-6 ${isError ? 'text-red-400' : 'text-[var(--tiktok-blue)]'}`} />
        <h1 className="text-2xl font-bold mb-3">{t(`paymentCheck.${view}.title`)}</h1>
        <p className="text-[var(--text-secondary)] mb-4">{t(`paymentCheck.${view}.text`)}</p>
        {orderId && <p className="text-sm mb-6">{t('orderNumber', 'Numéro de commande')} : <strong>{orderId}</strong></p>}

        {view === 'checking' && (
          <div className="w-6 h-6 border-2 border-[var(--tiktok-blue)] border-t-transparent rounded-full animate-spin mx-auto" />
        )}

        <div className="flex flex-wrap justify-center gap-3">
          {view === 'slow' && (
            <button className="tiktok-button" onClick={() => { setView('checking'); setRound((value) => value + 1); }}>
              {t('paymentCheck.checkAgain')}
            </button>
          )}
          {view !== 'checking' && (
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
