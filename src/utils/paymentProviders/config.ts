import { PAYMENT_API } from '../paymentApi';
import { PaymentProviderType } from './types';

/**
 * Payment provider configuration
 */
export interface ProviderConfig {
  type: PaymentProviderType;
  apiKey: string;
  secretKey?: string;
  enabled: boolean;
  recommended?: boolean; // Marks the provider as recommended in the selector
  proxyUrl?: string; // Backend proxy URL for providers that need server-side secrets
}

/**
 * Configuration for all payment providers.
 *
 * AfribaPay et LeekPay s'activent dans l'admin (Paramètres > Moyens de paiement du site) :
 * le site demande la liste au serveur. Les autres ne sont pas gérés par le serveur ; ne pas les
 * activer ici sans y ajouter d'abord le contrôle du prix et la vérification du paiement.
 */
export const paymentProvidersConfig: Record<PaymentProviderType, ProviderConfig> = {
  [PaymentProviderType.AFRIBAPAY]: {
    type: PaymentProviderType.AFRIBAPAY,
    apiKey: '', // Les clés sont chiffrées sur le serveur de paiement
    enabled: true,
    recommended: true,
    proxyUrl: `${PAYMENT_API}/afribapay`
  },
  [PaymentProviderType.SEBPAY]: {
    type: PaymentProviderType.SEBPAY,
    apiKey: '', // Credentials now in Cloudflare Worker proxy
    secretKey: '', // Credentials now in Cloudflare Worker proxy
    enabled: false,
    recommended: false
  },
  [PaymentProviderType.SOLEASPAY]: {
    type: PaymentProviderType.SOLEASPAY,
    apiKey: 'D9flUR0hr0HZF63QKtO2g2-CqQGebos04R-bPRf63K8-AP',
    enabled: false
  },
  [PaymentProviderType.LEEKPAY]: {
    type: PaymentProviderType.LEEKPAY,
    apiKey: '', // Les clés sont chiffrées sur le serveur de paiement
    enabled: true
  },
  [PaymentProviderType.BKAPAY]: {
    type: PaymentProviderType.BKAPAY,
    apiKey: 'pk_live_0ce8acd1-ee69-4787-993e-180668077821',
    enabled: false
  }
};

/**
 * Get the default payment provider
 */
export function getDefaultProvider(): PaymentProviderType {
  // Return the first enabled provider
  const enabledProviders = Object.values(paymentProvidersConfig).filter(config => config.enabled);
  
  if (enabledProviders.length === 0) {
    throw new Error('No payment provider is enabled');
  }
  
  return enabledProviders[0].type;
}

/**
 * Get all enabled payment providers
 */
export function getEnabledProviders(): PaymentProviderType[] {
  return Object.values(paymentProvidersConfig)
    .filter(config => config.enabled)
    .map(config => config.type);
}

/**
 * Check if a provider is enabled
 */
export function isProviderEnabled(provider: PaymentProviderType): boolean {
  return paymentProvidersConfig[provider]?.enabled || false;
}

/**
 * Get provider configuration
 */
export function getProviderConfig(provider: PaymentProviderType): ProviderConfig | null {
  return paymentProvidersConfig[provider] || null;
}
