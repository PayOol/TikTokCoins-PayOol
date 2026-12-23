import { createOrder, fetchOrder } from '../paymentApi';
import { PaymentProvider, PaymentParams, PaymentResponse, PaymentStatusResponse } from './types';
import { waitForOrder } from './waitForOrder';

/** AfribaPay : demande Mobile Money envoyée par le serveur de paiement, au prix officiel. */
export class AfribaPayProvider implements PaymentProvider {
  name = 'AfribaPay';

  isConfigured(): boolean {
    return true;
  }

  async initiatePayment(params: PaymentParams): Promise<PaymentResponse> {
    try {
      if (!params.product) throw new Error('Article manquant');
      const phone = params.sebPay?.phone.replace(/\D/g, '');
      if (!params.sebPay || !phone) {
        throw new Error('Les informations Mobile Money (téléphone, opérateur) sont requises pour AfribaPay');
      }

      const { paymentUrl } = await createOrder({
        gateway: 'afribapay',
        orderId: params.orderId,
        product: params.product,
        delivery: params.delivery,
        email: params.customerEmail,
        payer: {
          country: params.sebPay.country,
          operator: params.sebPay.operator,
          currency: params.sebPay.currency || params.currency,
          phone,
          otpCode: params.sebPay.otpCode
        }
      });

      // Page de l'opérateur (Wave par exemple)
      if (paymentUrl) window.open(paymentUrl, '_blank', 'noopener,noreferrer');

      return await waitForOrder(params);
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
