import { Capacitor } from '@capacitor/core';
import { createOrder, fetchOrder } from '../paymentApi';
import { PaymentProvider, PaymentParams, PaymentResponse, PaymentStatusResponse } from './types';
import { waitForOrder } from './waitForOrder';

/** LeekPay : page de paiement hébergée, créée par le serveur de paiement. */
export class LeekPayProvider implements PaymentProvider {
  name = 'LeekPay';

  isConfigured(): boolean {
    return true;
  }

  async initiatePayment(params: PaymentParams): Promise<PaymentResponse> {
    try {
      if (!params.product) throw new Error('Article manquant');
      const { paymentUrl } = await createOrder({
        gateway: 'leekpay',
        orderId: params.orderId,
        product: params.product,
        delivery: params.delivery,
        email: params.customerEmail
      });
      if (!paymentUrl) throw new Error('LeekPay n’a pas renvoyé de page de paiement.');

      if (Capacitor.isNativePlatform()) {
        // L'application reste ouverte : elle suit la commande pendant le paiement dans le navigateur.
        window.open(paymentUrl, '_blank');
        return await waitForOrder(params);
      }
      window.setTimeout(() => { window.location.href = paymentUrl; }, 0);
      return { success: true, paymentUrl };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Une erreur inconnue est survenue' };
    }
  }

  async checkPaymentStatus(orderId: string): Promise<PaymentStatusResponse> {
    try {
      return { orderId, status: (await fetchOrder(orderId)).status };
    } catch (error) {
      return { orderId, status: 'pending', error: error instanceof Error ? error.message : undefined };
    }
  }
}
