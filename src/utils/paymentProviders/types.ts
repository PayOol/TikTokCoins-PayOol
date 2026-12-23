import type { DeliveryDetails, OrderProduct } from '../paymentApi';

/**
 * Common payment parameters interface
 */
export interface PaymentParams {
  amount: number;
  currency: string;
  description: string;
  orderId: string;
  customerName: string;
  customerEmail: string;
  successUrl: string;
  failureUrl: string;
  shopName?: string;
  message?: string;
  sebPay?: SebPayPaymentDetails;
  product?: OrderProduct; // article commandé : le serveur en déduit le prix
  delivery?: DeliveryDetails;
}

/**
 * SebPay collection-specific data.
 */
export interface SebPayPaymentDetails {
  phone: string;
  operator: string;
  country: string;
  currency?: string;
  amount?: number;
  callbackUrl?: string;
  otpCode?: string;
}

/**
 * Payment provider response
 */
export interface PaymentResponse {
  success: boolean;
  paymentUrl?: string;
  gatewayId?: string;
  error?: string;
}

/**
 * Payment status response
 */
export interface PaymentStatusResponse {
  orderId: string;
  status: 'pending' | 'success' | 'failed' | 'cancelled';
  transactionId?: string;
  error?: string;
}

/**
 * Payment provider interface that all providers must implement
 */
export interface PaymentProvider {
  name: string;
  
  /**
   * Initialize a payment
   */
  initiatePayment(params: PaymentParams): Promise<PaymentResponse>;
  
  /**
   * Check payment status
   */
  checkPaymentStatus(orderId: string): Promise<PaymentStatusResponse>;
  
  /**
   * Validate provider configuration
   */
  isConfigured(): boolean;
}

/**
 * Payment provider types
 */
export enum PaymentProviderType {
  LEEKPAY = 'leekpay',
  SOLEASPAY = 'soleaspay',
  BKAPAY = 'bkapay',
  SEBPAY = 'sebpay',
  AFRIBAPAY = 'afribapay'
}

