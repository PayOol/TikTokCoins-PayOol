import { ReactNode, useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { fetchOrder } from '../utils/paymentApi';

/** Affiche la page de succès seulement si le serveur confirme le paiement. */
export function PaidOrderOnly({ children }: { children: ReactNode }) {
  const [searchParams] = useSearchParams();
  const orderId = searchParams.get('orderId') || '';
  const [isPaid, setIsPaid] = useState<boolean | null>(orderId ? null : false);

  useEffect(() => {
    if (!orderId) return;
    let isMounted = true;
    fetchOrder(orderId)
      .then((order) => isMounted && setIsPaid(order.status === 'success'))
      .catch(() => isMounted && setIsPaid(false));
    return () => { isMounted = false; };
  }, [orderId]);

  if (isPaid === null) {
    return <div className="w-8 h-8 border-2 border-[var(--tiktok-red)] border-t-transparent rounded-full animate-spin mx-auto mt-24" />;
  }
  return isPaid ? <>{children}</> : <Navigate to={`/payment/confirmation?orderId=${encodeURIComponent(orderId)}`} replace />;
}
