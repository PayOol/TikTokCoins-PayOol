import { fetchOrder } from '../paymentApi';
import { PaymentParams, PaymentResponse } from './types';

const POLL_INTERVAL_MS = 10000;
const MAX_ATTEMPTS = 27; // ~4,5 minutes

/** Attend que le serveur confirme le paiement, puis ouvre la page correspondante. */
export async function waitForOrder(params: PaymentParams): Promise<PaymentResponse> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
    // Erreur passagère : le paiement n'est pas échoué pour autant, on réessaie.
    const order = await fetchOrder(params.orderId).catch(() => null);

    if (order?.status === 'success') {
      window.location.href = params.successUrl;
      return { success: true };
    }
    if (order?.status === 'failed' || order?.status === 'cancelled') {
      const error = 'Le paiement a été rejeté ou annulé.';
      const failureUrl = new URL(params.failureUrl);
      failureUrl.searchParams.set('error', error);
      window.location.href = failureUrl.toString();
      return { success: false, error };
    }
  }
  // Toujours en attente : la page de confirmation continue la vérification.
  window.location.href = params.successUrl;
  return { success: true };
}
