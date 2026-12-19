/**
 * Cloudflare Worker proxy for SebPay and AfribaPay APIs
 * 
 * This proxy handles CORS and forwards requests to the respective APIs.
 * Credentials are stored as environment variables in Cloudflare Workers.
 */

export default {
  async fetch(request, env, ctx) {
    // Handle CORS preflight requests
    if (request.method === 'OPTIONS') {
      return handleCORS();
    }

    try {
      const url = new URL(request.url);

      // Route to LeekPay proxy
      if (url.pathname.startsWith('/api/leekpay')) {
        return await handleLeekPay(request, env);
      }
      
      // Route to AfribaPay proxy
      if (url.pathname.startsWith('/api/afribapay')) {
        return await handleAfribaPay(request, env);
      }

      // Route to SebPay proxy
      if (url.pathname.startsWith('/api/sebpay')) {
        return await handleSebPay(request, env);
      }

      return new Response('Not found', { status: 404, headers: corsHeaders() });

    } catch (error) {
      console.error('Proxy error:', error);
      return new Response(
        JSON.stringify({ error: 'Proxy error', message: error.message }),
        { 
          status: 500,
          headers: corsHeaders()
        }
      );
    }
  }
};

async function handleLeekPay(request, env) {
  const url = new URL(request.url);
  const leekpaySecretKey = env.LEEKPAY_SECRET_KEY;
  const leekpayBaseUrl = 'https://leekpay.fr/api/v1';

  if (!leekpaySecretKey) {
    return new Response(
      JSON.stringify({ error: 'LeekPay secret key is not configured' }),
      { status: 500, headers: corsHeaders() }
    );
  }

  if (request.method === 'POST' && url.pathname.endsWith('/checkout')) {
    try {
      const body = await request.json();
      const apiBody = compactObject({
        amount: body.amount,
        currency: body.currency || 'XOF',
        description: body.description,
        return_url: body.returnUrl || body.return_url,
        cancel_url: body.cancelUrl || body.cancel_url,
        webhook_url: body.webhookUrl || body.webhook_url || env.LEEKPAY_WEBHOOK_URL,
        customer_email: body.customerEmail || body.customer_email,
        customer_name: body.customerName || body.customer_name,
        customer_phone: body.customerPhone || body.customer_phone,
        metadata: body.metadata
      });

      if (!apiBody.amount || !apiBody.currency) {
        return new Response(
          JSON.stringify({ error: 'LeekPay amount and currency are required' }),
          { status: 400, headers: corsHeaders() }
        );
      }

      const checkoutResponse = await fetch(`${leekpayBaseUrl}/checkout`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${leekpaySecretKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(apiBody)
      });

      const responseText = await checkoutResponse.text();
      const checkoutData = parseJsonResponse(responseText);

      if (!checkoutResponse.ok) {
        return new Response(
          JSON.stringify({
            error: extractApiError(checkoutData, `LeekPay checkout failed (${checkoutResponse.status})`),
            data: checkoutData
          }),
          { status: checkoutResponse.status, headers: corsHeaders() }
        );
      }

      const checkout = checkoutData?.data || checkoutData;
      const paymentUrl = checkout?.payment_url || checkout?.paymentUrl;
      const checkoutId = checkout?.id || checkout?.checkout_id || checkout?.payment_id;

      if (!paymentUrl) {
        return new Response(
          JSON.stringify({ error: 'LeekPay did not return a payment URL', data: checkoutData }),
          { status: 502, headers: corsHeaders() }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          paymentUrl,
          checkoutId,
          status: checkout?.status,
          amount: checkout?.amount,
          currency: checkout?.currency,
          data: checkout
        }),
        { headers: corsHeaders() }
      );
    } catch (error) {
      return new Response(
        JSON.stringify({ error: error.message || 'Failed to create LeekPay checkout', message: error.message }),
        { status: 500, headers: corsHeaders() }
      );
    }
  }

  const statusMatch = url.pathname.match(/\/api\/leekpay\/checkout\/([^/]+)$/);
  if (request.method === 'GET' && statusMatch) {
    const checkoutId = decodeURIComponent(statusMatch[1]);

    try {
      const statusResponse = await fetch(`${leekpayBaseUrl}/checkout/${encodeURIComponent(checkoutId)}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${leekpaySecretKey}`,
          'Content-Type': 'application/json'
        }
      });

      const responseText = await statusResponse.text();
      const statusData = parseJsonResponse(responseText);

      if (!statusResponse.ok) {
        return new Response(
          JSON.stringify({
            error: extractApiError(statusData, `LeekPay status check failed (${statusResponse.status})`),
            data: statusData
          }),
          { status: statusResponse.status, headers: corsHeaders() }
        );
      }

      const checkout = statusData?.data || statusData;
      const rawStatus = checkout?.status;

      return new Response(
        JSON.stringify({
          success: true,
          checkoutId: checkout?.id || checkoutId,
          status: mapLeekPayStatus(rawStatus),
          rawStatus,
          amount: checkout?.amount,
          currency: checkout?.currency,
          data: checkout
        }),
        { headers: corsHeaders() }
      );
    } catch (error) {
      return new Response(
        JSON.stringify({ error: 'Failed to retrieve LeekPay checkout status', message: error.message }),
        { status: 500, headers: corsHeaders() }
      );
    }
  }

  return new Response('Not found', { status: 404, headers: corsHeaders() });
}

async function handleSebPay(request, env) {
  const url = new URL(request.url);
  // Get SebPay API credentials from environment variables
  const sebpayApiKey = env.SEBPAY_API_KEY;
  const sebpaySecretKey = env.SEBPAY_SECRET_KEY;

  if (!sebpayApiKey || !sebpaySecretKey) {
    return new Response(
      JSON.stringify({ error: 'SebPay credentials not configured' }),
      { 
        status: 500,
        headers: corsHeaders()
      }
    );
  }

  // Extract the API endpoint from the path
  // /api/sebpay/collections -> https://newapi.sebpay.bj/api/v1/collections
  const apiPath = url.pathname.replace('/api/sebpay', '');
  const sebpayApiUrl = `https://newapi.sebpay.bj/api/v1${apiPath}`;

  // Clone the request and modify headers
  const modifiedHeaders = new Headers(request.headers);
  modifiedHeaders.set('X-Public-Key', sebpayApiKey);
  modifiedHeaders.set('X-Secret-Key', sebpaySecretKey);

  // Forward the request to SebPay API
  const sebpayRequest = new Request(sebpayApiUrl, {
    method: request.method,
    headers: modifiedHeaders,
    body: request.body,
  });

  const response = await fetch(sebpayRequest);
  
  // Clone the response to modify headers
  const modifiedResponse = new Response(response.body, response);
  
  // Add CORS headers
  modifiedResponse.headers.set('Access-Control-Allow-Origin', '*');
  modifiedResponse.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  modifiedResponse.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  return modifiedResponse;
}

// Caches AfribaPay en mémoire de l'isolate (partagés entre les requêtes).
let afribaTokenCache = null; // { key, token, expiresAt }
let afribaCountriesCache = null; // { key, body, at }
const COUNTRIES_TTL_MS = 60 * 60 * 1000;

class AfribaPayUpstreamError extends Error {
  constructor(status, body) {
    super(`Failed to retrieve AfribaPay token: Status ${status} - ${String(body).slice(0, 300)}`);
    this.upstreamStatus = status;
    this.upstreamBody = String(body);
  }
}

function isAfribaRateLimit(error) {
  return error instanceof AfribaPayUpstreamError
    && (error.upstreamStatus === 429 || /exceeded the allowed number of requests/i.test(error.upstreamBody));
}

function afribaErrorResponse(error, fallback) {
  if (isAfribaRateLimit(error)) {
    return new Response(
      JSON.stringify({
        error: 'AfribaPay est momentanément saturé. Réessayez dans quelques minutes.',
        code: 'rate_limited',
        message: error.message
      }),
      { status: 503, headers: { ...corsHeaders(), 'Retry-After': '60' } }
    );
  }
  return new Response(
    JSON.stringify({ error: error.message || fallback, message: error.message }),
    { status: 500, headers: corsHeaders() }
  );
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function handleAfribaPay(request, env) {
  const url = new URL(request.url);
  const apiUser = env.AFRIBAPAY_API_USER;
  const apiKey = env.AFRIBAPAY_API_KEY;
  const apiEnv = env.AFRIBAPAY_ENVIRONMENT || 'production';

  if (!apiUser || !apiKey) {
    return new Response(
      JSON.stringify({ error: 'AfribaPay API credentials not configured in Worker environment' }),
      { status: 500, headers: corsHeaders() }
    );
  }

  // AfribaPay n'accepte que des IP autorisées et un Worker n'a pas d'IP fixe :
  // si AFRIBAPAY_RELAY_URL est défini, les appels passent par le relais nginx du VPS
  // (IP fixe), qui les retransmet tels quels à AfribaPay. Les clés restent ici.
  const relayUrl = (env.AFRIBAPAY_RELAY_URL || '').replace(/\/+$/, '');
  const baseApiUrl = relayUrl
    ? `${relayUrl}/${apiEnv === 'sandbox' ? 'afribapay-sandbox' : 'afribapay'}/v1`
    : apiEnv === 'sandbox'
      ? 'https://api-sandbox.afribapay.com/v1'
      : 'https://api.afribapay.com/v1';

  // Jeton AfribaPay mis en cache : avant, chaque appel (pays, paiement, chaque
  // vérification de statut) demandait un nouveau jeton, ce qui dépassait la limite
  // de requêtes par minute d'AfribaPay pour l'IP du relais.
  // Cache à deux niveaux : mémoire de l'isolate, puis Cache API du datacenter.
  const cacheKeyBase = `https://afribapay-cache.internal/${apiEnv}/${await sha256Hex(`${apiUser}:${apiKey}`)}`;

  async function getAccessToken(force = false) {
    const now = Date.now();
    if (!force && afribaTokenCache && afribaTokenCache.key === cacheKeyBase && afribaTokenCache.expiresAt - 5 * 60 * 1000 > now) {
      return afribaTokenCache.token;
    }

    const tokenKey = new Request(`${cacheKeyBase}/token`);
    if (!force) {
      const cached = await caches.default.match(tokenKey).catch(() => null);
      if (cached) {
        const data = await cached.json().catch(() => null);
        if (data && data.token && data.expiresAt - 5 * 60 * 1000 > now) {
          afribaTokenCache = { key: cacheKeyBase, token: data.token, expiresAt: data.expiresAt };
          return data.token;
        }
      }
    }

    const authString = btoa(`${apiUser}:${apiKey}`);
    const tokenResponse = await fetch(`${baseApiUrl}/token`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${authString}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({})
    });

    if (!tokenResponse.ok) {
      const errText = await tokenResponse.text();
      throw new AfribaPayUpstreamError(tokenResponse.status, errText);
    }

    const tokenData = await tokenResponse.json();
    const d = tokenData.data || tokenData;
    const token = d.access_token || d.token || tokenData.accessToken;
    if (!token) {
      throw new Error(`No token found in AfribaPay response: ${JSON.stringify(tokenData)}`);
    }
    const expiresIn = Number(d.expires_in) || 3600;
    const expiresAt = now + expiresIn * 1000;
    afribaTokenCache = { key: cacheKeyBase, token, expiresAt };

    const ttl = Math.max(60, expiresIn - 5 * 60);
    await caches.default.put(tokenKey, new Response(JSON.stringify({ token, expiresAt }), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${ttl}` }
    })).catch(() => {});
    return token;
  }

  // Appel authentifié : en cas de 401, un nouveau jeton est demandé une seule fois.
  async function afribaFetch(path, options = {}) {
    const doFetch = async (token) => fetch(`${baseApiUrl}${path}`, {
      ...options,
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }
    });
    let response = await doFetch(await getAccessToken());
    if (response.status === 401) {
      afribaTokenCache = null;
      response = await doFetch(await getAccessToken(true));
    }
    return response;
  }

  // Route: GET /api/afribapay/countries
  if (request.method === 'GET' && url.pathname.endsWith('/countries')) {
    try {
      // La liste des pays change rarement : cache d'une heure.
      const now = Date.now();
      if (afribaCountriesCache && afribaCountriesCache.key === cacheKeyBase && now - afribaCountriesCache.at < COUNTRIES_TTL_MS) {
        return new Response(afribaCountriesCache.body, { headers: corsHeaders() });
      }
      const countriesKey = new Request(`${cacheKeyBase}/countries`);
      const cachedCountries = await caches.default.match(countriesKey).catch(() => null);
      if (cachedCountries) {
        const body = await cachedCountries.text();
        afribaCountriesCache = { key: cacheKeyBase, body, at: now };
        return new Response(body, { headers: corsHeaders() });
      }

      const countriesResponse = await afribaFetch('/countries', { method: 'GET' });

      const responseText = await countriesResponse.text();
      let countriesData;
      try {
        countriesData = JSON.parse(responseText);
      } catch (e) {
        throw new Error(`AfribaPay countries returned non-JSON: ${responseText}`);
      }

      if (!countriesResponse.ok) {
        return new Response(
          JSON.stringify({ 
            error: countriesData.message || countriesData.error || `AfribaPay countries request failed (${countriesResponse.status})` 
          }),
          { status: countriesResponse.status, headers: corsHeaders() }
        );
      }

      const body = JSON.stringify(countriesData);
      afribaCountriesCache = { key: cacheKeyBase, body, at: now };
      await caches.default.put(countriesKey, new Response(body, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${COUNTRIES_TTL_MS / 1000}` }
      })).catch(() => {});

      return new Response(body, { headers: corsHeaders() });
    } catch (error) {
      return afribaErrorResponse(error, 'Failed to fetch countries');
    }
  }

  // Route: POST /api/afribapay/payments
  if (request.method === 'POST' && url.pathname.endsWith('/payments')) {
    try {
      const body = await request.json();

      let notifyUrl = body.successUrl;
      if (notifyUrl && (notifyUrl.includes('localhost') || notifyUrl.includes('127.0.0.1'))) {
        notifyUrl = 'https://coins.payool.net/api/notify';
      }

      const apiBody = {
        operator: body.operator,
        country: body.country,
        phone_number: body.phone,
        amount: body.amount,
        currency: body.currency || 'XOF',
        order_id: body.orderId,
        reference_id: body.orderId,
        merchant_key: env.AFRIBAPAY_MERCHANT_KEY,
        lang: body.lang || 'fr',
        notify_url: notifyUrl
      };
      
      if (body.otpCode) {
        apiBody.otp_code = body.otpCode;
      }

      const payResponse = await afribaFetch('/pay/payin', {
        method: 'POST',
        body: JSON.stringify(apiBody)
      });

      const responseText = await payResponse.text();
      let payData;
      try {
        payData = JSON.parse(responseText);
      } catch (e) {
        throw new Error(`AfribaPay returned non-JSON response: ${responseText}`);
      }

      if (!payResponse.ok) {
        let errMsg = `AfribaPay request failed with status ${payResponse.status}`;
        if (payData) {
          if (typeof payData.error === 'string') {
            errMsg = payData.error;
          } else if (payData.error && typeof payData.error === 'object') {
            errMsg = payData.error.message || payData.error.status || JSON.stringify(payData.error);
          } else if (payData.message) {
            errMsg = payData.message;
          }
        }
        return new Response(
          JSON.stringify({ error: errMsg }),
          { status: payResponse.status, headers: corsHeaders() }
        );
      }

      // Find checkout page URL (if any, e.g. for Wave)
      const paymentUrl = payData.payment_url || 
                         payData.paymentUrl || 
                         payData.checkout_url || 
                         payData.checkoutUrl || 
                         payData.url || 
                         payData.redirect_url || 
                         payData.redirectUrl || 
                         (payData.data && (payData.data.payment_url || payData.data.paymentUrl || payData.data.url || payData.data.provider_link)) ||
                         null;

      const transactionId = payData.transaction_id || 
                            payData.transactionId || 
                            payData.id || 
                            (payData.data && (payData.data.transaction_id || payData.data.transactionId || payData.data.id)) ||
                            body.orderId;

      return new Response(
        JSON.stringify({
          success: true,
          paymentUrl,
          transactionId,
          data: payData.data || payData
        }),
        { headers: corsHeaders() }
      );
    } catch (error) {
      return afribaErrorResponse(error, 'Failed to initiate payment');
    }
  }

  // Route: GET /api/afribapay/payments/:orderId
  const match = url.pathname.match(/\/api\/afribapay\/payments\/([^/]+)$/);
  if (request.method === 'GET' && match) {
    const orderId = decodeURIComponent(match[1]);
    try {
      const statusResponse = await afribaFetch(`/status?order_id=${encodeURIComponent(orderId)}`, { method: 'GET' });

      const responseText = await statusResponse.text();
      let statusData;
      try {
        statusData = JSON.parse(responseText);
      } catch (e) {
        throw new Error(`AfribaPay status check returned non-JSON: ${responseText}`);
      }

      if (!statusResponse.ok) {
        return new Response(
          JSON.stringify({ 
            error: statusData.message || statusData.error || `AfribaPay status check failed with status ${statusResponse.status}` 
          }),
          { status: statusResponse.status, headers: corsHeaders() }
        );
      }

      const rawStatus = statusData.status || (statusData.data && statusData.data.status);
      let mappedStatus = 'pending';

      if (rawStatus) {
        const lowerStatus = rawStatus.toLowerCase();
        if (['success', 'approved', 'completed', 'paid', 'successful'].includes(lowerStatus)) {
          mappedStatus = 'success';
        } else if (['failed', 'rejected', 'declined', 'error'].includes(lowerStatus)) {
          mappedStatus = 'failed';
        } else if (['cancelled', 'canceled', 'annule'].includes(lowerStatus)) {
          mappedStatus = 'cancelled';
        }
      }

      const transactionId = statusData.transaction_id || 
                            statusData.transactionId || 
                            statusData.id || 
                            (statusData.data && (statusData.data.transaction_id || statusData.data.transactionId || statusData.data.id));

      return new Response(
        JSON.stringify({
          status: mappedStatus,
          transactionId,
          rawStatus
        }),
        { headers: corsHeaders() }
      );
    } catch (error) {
      return afribaErrorResponse(error, 'Failed to retrieve payment status');
    }
  }

  return new Response('Not found', { status: 404, headers: corsHeaders() });
}

function handleCORS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
    },
  });
}

function compactObject(value) {
  return Object.fromEntries(
    Object.entries(value).filter(([, entryValue]) => (
      entryValue !== undefined
      && entryValue !== null
      && entryValue !== ''
    ))
  );
}

function parseJsonResponse(responseText) {
  if (!responseText) {
    return null;
  }

  try {
    return JSON.parse(responseText);
  } catch (error) {
    return { raw: responseText };
  }
}

function extractApiError(payload, fallback) {
  if (!payload) {
    return fallback;
  }

  if (typeof payload.error === 'string') {
    return payload.error;
  }

  if (payload.error && typeof payload.error === 'object') {
    return payload.error.message || payload.error.status || JSON.stringify(payload.error);
  }

  return payload.message || payload.raw || fallback;
}

function mapLeekPayStatus(status) {
  if (!status) {
    return 'pending';
  }

  const normalizedStatus = status.toLowerCase();

  if (['success', 'completed', 'paid', 'successful', 'approved'].includes(normalizedStatus)) {
    return 'success';
  }

  if (['cancelled', 'canceled'].includes(normalizedStatus)) {
    return 'cancelled';
  }

  if (['failed', 'failure', 'declined', 'rejected', 'expired', 'error'].includes(normalizedStatus)) {
    return 'failed';
  }

  return 'pending';
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Content-Type': 'application/json'
  };
}
