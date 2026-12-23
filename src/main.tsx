import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import App from './App.tsx';
import { PaymentSuccess } from './pages/PaymentSuccess';
import { PaymentFailure } from './pages/PaymentFailure';
import { PaymentConfirmation } from './pages/PaymentConfirmation';
import { PaidOrderOnly } from './components/PaidOrderOnly';
import { purgeStoredCredentials } from './utils/paymentApi';
import './index.css';

// Import i18n configuration
import './i18n';

purgeStoredCredentials();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/pieces-tiktok" element={<App />} />
        <Route path="/comptes-tiktok" element={<App />} />
        <Route path="/cartes-virtuelles" element={<App />} />
        <Route path="/pieces-efootball" element={<App />} />
        <Route path="/payment/confirmation" element={<PaymentConfirmation />} />
        <Route path="/payment/success" element={<PaidOrderOnly><PaymentSuccess /></PaidOrderOnly>} />
        <Route path="/payment/failure" element={<PaymentFailure />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>
);
