import { useState, useEffect, ChangeEvent, FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, X, Loader2 } from 'lucide-react';
import { PaymentProviderSelector } from './PaymentProviderSelector';
import { PaymentProviderType } from '../utils/payment';
import { fetchGateways } from '../utils/paymentApi';

interface Props {
  onSubmit: (email: string, provider: PaymentProviderType) => void;
  onCancel: () => void;
  isLoading?: boolean;
  packageAmount: number;
  packagePrice: number;
  serviceType?: 'coins' | 'accounts' | 'cards' | 'efootball';
  packageLabel?: string;
  packageTranslationKey?: string;
  defaultEmail?: string;
  packageCurrency?: string;
}

export function EmailFormModal({ onSubmit, onCancel, isLoading = false, packageAmount, packagePrice, serviceType = 'coins', packageLabel, packageTranslationKey, defaultEmail = '', packageCurrency = 'FCFA' }: Props) {
  const { t } = useTranslation();
  const [email, setEmail] = useState(defaultEmail);
  const [isValid, setIsValid] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // null : liste pas encore reçue du serveur
  const [providers, setProviders] = useState<PaymentProviderType[] | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<PaymentProviderType | null>(null);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    let isMounted = true;
    fetchGateways().catch(() => []).then((gateways) => {
      if (!isMounted) return;
      const available = gateways as PaymentProviderType[];
      setProviders(available);
      setSelectedProvider(available[0] || null);
    });
    return () => { isMounted = false; };
  }, []);

  useEffect(() => {
    if (defaultEmail) {
      setEmail(defaultEmail);
      setIsValid(validateEmail(defaultEmail));
      setTouched(true);
    }
  }, [defaultEmail]);

  const validateEmail = (email: string) => {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setEmail(value);
    setIsValid(validateEmail(value));
  };

  const handleBlur = () => {
    setTouched(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isValid && selectedProvider && !isSubmitting && !isLoading) {
      setIsSubmitting(true);
      onSubmit(email, selectedProvider);
    }
  };

  return (
    <div className="fixed inset-0 modal-backdrop flex items-center justify-center p-3 sm:p-4 z-50 fade-in">
      <div className="bg-[var(--background-elevated)] rounded-[var(--radius-lg)] w-full max-w-md shadow-[var(--shadow-lg)] overflow-hidden slide-up border border-[var(--border-dark)]">
        {/* En-tête avec dégradé */}
        <div className="bg-gradient-to-r from-[var(--tiktok-red)] to-purple-600 p-4 sm:p-6 relative">
          <button 
            onClick={isSubmitting || isLoading ? undefined : onCancel}
            disabled={isSubmitting || isLoading}
            className={`absolute top-3 sm:top-4 right-3 sm:right-4 text-white bg-white bg-opacity-20 rounded-full p-1.5 ${(isSubmitting || isLoading) ? 'opacity-50 cursor-not-allowed' : 'hover:bg-opacity-30'} transition-colors`}
          >
            <X size={20} />
          </button>
          
          <h2 className="text-xl sm:text-2xl font-bold text-white mb-1">{t('emailForm.title')}</h2>
          <p className="text-white text-opacity-80 text-xs sm:text-sm">
            {t('emailForm.subtitle')}
          </p>
        </div>
        
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 sm:space-y-5">
          <div className="mb-4 sm:mb-6">
            <label htmlFor="email" className="block text-xs sm:text-sm font-medium text-[var(--text-secondary)] mb-2">
              {t('emailForm.emailLabel')}
            </label>
            
            <input
              type="email"
              id="email"
              required
              autoFocus
              className={`tiktok-input text-sm sm:text-base ${isValid ? 'border-green-500' : (touched && email && !isValid ? 'border-red-500' : '')}`}
              value={email}
              onChange={handleChange}
              onBlur={handleBlur}
              placeholder={t('emailForm.emailPlaceholder')}
            />
            
            {touched && !email && (
              <p className="text-xs text-red-400 mt-1">{t('emailForm.emailRequired', 'L\'email est requis')}</p>
            )}
            {touched && email && !isValid && (
              <p className="text-xs text-red-400 mt-1">{t('emailForm.invalidEmail', 'Veuillez entrer une adresse email valide')}</p>
            )}
            
            <div className="bg-[var(--background-elevated-2)] p-3 sm:p-4 rounded-[var(--radius-md)] mb-4 sm:mb-6 mt-3">
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                {packageTranslationKey
                  ? `${t(`accountPackagesList.${packageTranslationKey}.name`)} — ${packagePrice.toLocaleString()} FCFA`
                  : (packageLabel || (serviceType === 'accounts'
                    ? t('emailForm.packageInfoAccount', `Commande: {{amount}} pour {{price}} FCFA`, { amount: packageAmount.toLocaleString(), price: packagePrice.toLocaleString() })
                    : t('emailForm.packageInfo', { amount: packageAmount.toLocaleString(), price: packagePrice.toLocaleString() })
                  ))
                }
              </p>
            </div>
          </div>
          
          {/* Payment Provider Selector - Après l'email */}
          {providers?.length === 0 && (
            <p role="alert" className="text-sm text-red-400">{t('paymentCheck.noGateway')}</p>
          )}
          <PaymentProviderSelector
            providers={providers || []}
            selectedProvider={selectedProvider}
            onProviderChange={setSelectedProvider}
          />

          <div className="pt-4 space-y-3">
            <button
              type="submit"
              className="tiktok-button w-full flex items-center justify-center gap-2 relative text-sm sm:text-base py-2.5 sm:py-3"
              disabled={!isValid || !selectedProvider || isSubmitting || isLoading}
            >
              {(isSubmitting || isLoading) ? (
                <>
                  <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" />
                  <span>{t('processing')}</span>
                </>
              ) : (
                <>
                  <span>{t('proceedToPayment')} {packagePrice.toLocaleString()} {packageCurrency}</span>
                  <ArrowRight className="w-3 h-3 sm:w-4 sm:h-4" />
                </>
              )}
            </button>
            
            <button
              type="button"
              onClick={isSubmitting || isLoading ? undefined : onCancel}
              disabled={isSubmitting || isLoading}
              className={`w-full text-center py-2 flex items-center justify-center gap-2 text-xs sm:text-sm text-[var(--text-secondary)] ${(isSubmitting || isLoading) ? 'opacity-50 cursor-not-allowed' : 'hover:text-[var(--text-primary)]'} transition-colors`}
            >
              <ArrowLeft className="w-3 h-3 sm:w-4 sm:h-4" />
              <span>{t('cancel')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
