// Tests de bout en bout : vrai serveur, fausses passerelles AfribaPay et LeekPay. node --test tests/*.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { ACCOUNTS, CARDS, COINS, EFOOTBALL, PRICE_PER_COIN } from '../src/catalog.js';
import worker from '../../cloudflare-worker/sebpay-proxy.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const ORIGIN = 'https://payool.github.io';
const PASSWORD = 'Essai-fictif-7391';
const WHSEC = `whsec_${'t'.repeat(24)}`;
const API_KEY = 'cle-api-fictive';
const CLIENT_PASSWORD = 'mot de passe é#1 ';
const PORT = 20000 + Math.floor(Math.random() * 20000);
const base = `http://localhost:${PORT}`;
const dir = mkdtempSync(join(tmpdir(), 'tkc-'));

const mock = { tokenStatus: 200, payinStatus: 200, payins: [], checkouts: [], afriba: {}, leek: {}, seb: {}, sessions: [] };
let gateway;
let server;
let cookie = '';
let logs = '';

const orderId = (prefix = 'TKT') => `${prefix}-${randomBytes(6).toString('hex').toUpperCase()}`;
const json = async (res) => ({ status: res.status, headers: res.headers, body: await res.json() });
let visitor = '10.0.0.1'; // la limite anti-abus compte les commandes par adresse
const api = (path, body, origin = ORIGIN) => fetch(`${base}/api${path}`, {
  method: body ? 'POST' : 'GET', headers: { Origin: origin, 'X-Real-IP': visitor, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined
}).then(json);
const page = async (path) => (await fetch(base + path, { headers: { Cookie: cookie }, redirect: 'manual' })).text();
async function form(path, fields) {
  const csrf = /name="_csrf" value="([^"]+)"/.exec(await page('/settings'))?.[1] || '';
  const res = await fetch(base + path, {
    method: 'POST', redirect: 'manual', headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ _csrf: csrf, ...fields })
  });
  const flash = res.headers.getSetCookie().find((c) => c.startsWith('tkc_flash='));
  return { res, flash: flash ? JSON.parse(decodeURIComponent(flash.split(';')[0].slice(10))) : null };
}
const gateways = (afribapay, leekpay, more = {}) => form('/settings/gateways', {
  password: PASSWORD, ...(afribapay && { gateway_afribapay: '1' }), ...(leekpay && { gateway_leekpay: '1' }), ...more
});
const payer = { country: 'CM', operator: 'mtn', phone: '237690000000', currency: 'XAF' };
const coins = (id, extra = {}) => ({ gateway: 'afribapay', orderId: orderId(), product: { service: 'coins', packageId: id }, email: 'client@example.com', payer, ...extra });
const sign = (raw, ts = Math.floor(Date.now() / 1000), secret = WHSEC) => `t=${ts},v1=${createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex')}`;
const leekHook = (id, header) => {
  const raw = JSON.stringify({ event: 'payment.completed', data: { metadata: { order_id: id } } });
  return fetch(`${base}/webhooks/leekpay`, { method: 'POST', body: raw, headers: { 'X-LeekPay-Signature-V2': header?.(raw) ?? sign(raw) } });
};

const outbox = (...args) => {
  const { status, stdout } = spawnSync(process.execPath, ['--no-warnings', 'src/outbox.js', ...args], {
    cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, ADMIN_DB_PATH: join(dir, 'admin.db') }, encoding: 'utf8'
  });
  return { status, out: stdout };
};

before(async () => {
  gateway = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const url = new URL(req.url, 'http://x');
    const reply = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (url.pathname === '/rates') return reply(200, { rates: { GNF: 15 } });
    if (url.pathname === '/afriba/token') return reply(mock.tokenStatus, { data: { access_token: 'jeton', expires_in: 3600 } });
    if (url.pathname === '/afriba/balance') return reply(200, { data: [] });
    if (url.pathname === '/afriba/countries') {
      const operators = [{ operator_code: 'mtn' }];
      return reply(200, { data: {
        CM: { country_code: 'CM', prefix: '237', currencies: { XAF: { currency: 'XAF', operators } } },
        GN: { country_code: 'GN', prefix: '224', currencies: { GNF: { currency: 'GNF', operators } } }
      } });
    }
    if (url.pathname === '/afriba/pay/payin') {
      mock.payins.push(JSON.parse(raw));
      return reply(mock.payinStatus, mock.payinStatus === 200 ? { data: { transaction_id: 'T1', status: 'PENDING' } } : { error: { message: 'refus simulé' } });
    }
    if (url.pathname === '/afriba/status') return reply(200, { data: mock.afriba[url.searchParams.get('order_id')] || { status: 'PENDING' } });
    if (url.pathname === '/leek/checkout' && req.method === 'POST') {
      const body = JSON.parse(raw);
      mock.checkouts.push(body);
      return reply(201, { data: { id: `chk_${body.metadata.order_id}`, payment_url: 'https://pay.example/p' } });
    }
    if (url.pathname.startsWith('/leek/checkout/')) return reply(200, { data: mock.leek[url.pathname.split('chk_')[1]] || { status: 'pending' } });
    if (url.pathname === '/seb/checkout/sessions' && req.method === 'POST') {
      const body = JSON.parse(raw);
      mock.sessions.push({ body, keys: [req.headers['x-public-key'], req.headers['x-secret-key']] });
      if (mock.sebDown) return reply(403, { success: false, message: 'refus simulé', errors: { code: 'KYC_REQUIRED' } });
      return reply(201, { success: true, data: { id: `cs_${body.external_reference}`, status: 'open', checkout_url: 'https://pay.example/seb' } });
    }
    if (url.pathname.startsWith('/seb/checkout/sessions/')) {
      const id = url.pathname.split('cs_')[1];
      const { body } = mock.sessions.find((x) => x.body.external_reference === id);
      return reply(200, { success: true, data: { status: 'open', transaction_status: null, external_reference: id, amount: body.amount, currency: body.currency, refund: null, dispute: null, ...mock.seb[id] } });
    }
    reply(404, {});
  });
  await new Promise((resolve) => gateway.listen(0, '127.0.0.1', resolve));
  const g = `http://127.0.0.1:${gateway.address().port}`;

  server = spawn(process.execPath, ['src/server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, PORT: String(PORT), ADMIN_DB_PATH: join(dir, 'admin.db'), PUBLIC_URL: 'https://admin.example', AFRIBAPAY_TEST_URL: `${g}/afriba`, LEEKPAY_API_URL: `${g}/leek`, SEBPAY_API_URL: `${g}/seb`, RATES_URL: `${g}/rates` }
  });
  server.stdout.on('data', (d) => { logs += d; });
  server.stderr.on('data', (d) => { logs += d; });
  for (let i = 0; i < 100 && !/à l’écoute/.test(logs); i += 1) await new Promise((r) => setTimeout(r, 100));

  const code = /Code d'installation : (\S+)/.exec(logs)[1];
  const res = await fetch(`${base}/setup`, {
    method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ setup_code: code, username: 'patron', password: PASSWORD, password_confirm: PASSWORD })
  });
  cookie = res.headers.getSetCookie()[0].split(';')[0];
});

after(async () => {
  server.kill();
  await new Promise((resolve) => server.once('exit', resolve));
  gateway.close();
  rmSync(dir, { recursive: true, force: true });
});

test('le catalogue du serveur est identique aux prix du site', () => {
  const read = (f) => readFileSync(join(root, 'src', f), 'utf8');
  const site = {};
  for (const m of read('data/coinPackages.ts').matchAll(/id: (\d+), amount: (\d+), price: (\d+)(?:, bonus: (\d+))?/g)) site[m[1]] = { coins: Number(m[2]) + Number(m[4] || 0), price: Number(m[3]) };
  assert.deepEqual(COINS, site);
  const prices = (f) => Object.fromEntries([...read(f).matchAll(/^ {4}id: (\d+),[\s\S]*?^ {4}price: (\d+),/gm)].map((m) => [m[1], Number(m[2])]));
  const own = (table) => Object.fromEntries(Object.entries(table).map(([id, p]) => [id, p.price]));
  assert.deepEqual(own(ACCOUNTS), prices('data/accountPackages.ts'));
  assert.deepEqual(own(CARDS), prices('data/virtualCardPackages.ts'));
  assert.deepEqual(EFOOTBALL, Object.fromEntries([...read('data/efootballPackages.ts').matchAll(/id: '([^']+)', coins: \d+, price: (\d+)/g)].map((m) => [m[1], Number(m[2])])));
  assert.equal(PRICE_PER_COIN, Number(/PRICE_PER_COIN = ([\d.]+)/.exec(read('components/CustomPackage.tsx'))[1]));
});

test('réglages : connexion et mot de passe obligatoires, clés jamais réaffichées', async () => {
  assert.deepEqual((await api('/gateways')).body.gateways, []);
  for (const path of ['/orders', '/settings']) assert.equal((await fetch(base + path, { redirect: 'manual' })).headers.get('location'), '/login');
  assert.equal((await fetch(`${base}/settings/gateways`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ gateway_leekpay: '1' }) })).headers.get('location'), '/login');

  const keys = { environment: 'production', api_user: 'pk_fictif', api_key: API_KEY, merchant_key: 'mk_fictif' };
  assert.equal((await form('/settings', { ...keys, password: 'mauvais' })).flash.type, 'error');
  assert.deepEqual((await api('/gateways')).body.gateways, []);
  assert.equal((await form('/settings', { ...keys, password: PASSWORD })).flash.type, 'success');
  assert.deepEqual((await api('/gateways')).body.gateways, ['afribapay']);

  assert.match((await gateways(true, true)).flash.text, /clé secrète avant d’activer LeekPay/);
  assert.match((await gateways(true, true, { leekpay_secret_key: 'pk_live_1234567890123' })).flash.text, /invalide/);
  const secret = `sk_live_${'k'.repeat(24)}`;
  // Sans secret webhook : activation possible, paiement confirmé en interrogeant LeekPay, webhooks refusés.
  assert.equal((await gateways(true, true, { leekpay_secret_key: secret })).flash.type, 'success');
  assert.deepEqual((await api('/gateways')).body.gateways, ['afribapay', 'leekpay']);
  const input = { gateway: 'leekpay', orderId: orderId('CARD'), product: { service: 'cards', packageId: 2 }, email: 'client@example.com' };
  assert.equal((await api('/orders', input)).status, 201);
  assert.ok(!('webhook_url' in mock.checkouts.at(-1)));
  mock.leek[input.orderId] = { status: 'paid' };
  for (const header of [undefined, (raw) => sign(raw, undefined, '')]) assert.equal((await leekHook(input.orderId, header)).status, 401);
  assert.equal((await api(`/orders/${input.orderId}`)).body.order.status, 'success');

  assert.equal((await gateways(true, true, { leekpay_webhook_secret: WHSEC })).flash.type, 'success');
  assert.deepEqual((await api('/gateways')).body.gateways, ['afribapay', 'leekpay']);
  const html = await page('/settings');
  for (const value of [secret, WHSEC, API_KEY, 'mk_fictif']) assert.ok(!html.includes(value));
  assert.ok(!readFileSync(join(dir, 'admin.db')).includes(secret));
});

test('AfribaPay désactivé, LeekPay activé : seul LeekPay reste utilisable', async () => {
  await gateways(false, true);
  assert.deepEqual((await api('/gateways')).body.gateways, ['leekpay']);
  assert.equal((await api('/orders', coins(1))).status, 409);
  assert.equal((await api('/afribapay/countries')).status, 409);
  await gateways(true, true);
});

test('le prix vient du serveur, quoi que le navigateur envoie', async () => {
  const input = coins(3, { amount: 1, price: 1, product: { service: 'coins', packageId: 3, price: 1, amount: 1 } });
  const { status, body } = await api('/orders', input);
  assert.equal(status, 201);
  assert.equal(body.order.amount, 7900);
  assert.equal(mock.payins.at(-1).amount, 7900);
  assert.equal(mock.payins.at(-1).notify_url, 'https://admin.example/webhooks/afribapay');

  const custom = await api('/orders', coins(0, { product: { service: 'coins', packageId: 0, coins: 1000 } }));
  assert.equal(custom.body.order.amount, 11240);
  const gnf = await api('/orders', coins(1, { payer: { ...payer, country: 'GN', currency: 'GNF', phone: '224600000000' } }));
  assert.equal(gnf.body.order.amount, 1124 * 15);
});

test('commandes invalides refusées sans appeler la passerelle', async () => {
  const before = mock.payins.length;
  const bad = [
    coins(99), coins('__proto__'), coins(0, { product: { service: 'coins', packageId: 0, coins: 1 } }), coins(0, { product: { service: 'coins', packageId: 0, coins: 70.5 } }),
    coins(1, { product: { service: 'constructor', packageId: 1 } }), coins(1, { orderId: 'TKT-ABC' }), coins(1, { orderId: orderId('CARD') }), coins(1, { email: 'x' }),
    coins(1, { payer: { ...payer, operator: 'inconnu' } }), coins(1, { payer: { ...payer, phone: 'abc' } }), coins(1, { payer: undefined })
  ];
  for (const input of bad) assert.equal((await api('/orders', input)).status, 400, JSON.stringify(input));
  assert.equal((await api('/orders', coins(1), 'https://pirate.example')).status, 403);
  assert.equal((await api('/gateways', null, 'https://pirate.example')).headers.get('access-control-allow-origin'), null);
  assert.equal(mock.payins.length, before);
});

test('AfribaPay : payée seulement après confirmation, montant contrôlé', async () => {
  const input = coins(2);
  await api('/orders', input);
  assert.equal((await api('/orders', input)).status, 409);
  mock.afriba[input.orderId] = { status: 'SUCCESS', order_id: input.orderId, original_amount: 3900, currency: 'XAF' };
  assert.equal((await api(`/orders/${input.orderId}`)).body.order.status, 'success');

  const cheap = coins(2);
  await api('/orders', cheap);
  mock.afriba[cheap.orderId] = { status: 'SUCCESS', original_amount: 100, currency: 'XAF' };
  assert.equal((await api(`/orders/${cheap.orderId}`)).body.order.status, 'pending');
  assert.match(await page(`/orders?q=${cheap.orderId}`), /À vérifier<\/span>/);
  assert.equal((await api(`/orders/${orderId()}`)).status, 404);
});

test('notification AfribaPay : signature obligatoire et statut redemandé', async () => {
  const input = coins(1);
  await api('/orders', input);
  const raw = JSON.stringify({ data: { order_id: input.orderId, status: 'SUCCESS' } });
  const hook = (sig) => fetch(`${base}/webhooks/afribapay`, { method: 'POST', body: raw, headers: { 'Afribapay-Sign': sig } });
  assert.equal((await hook('0'.repeat(64))).status, 403);
  const good = createHmac('sha256', API_KEY).update(raw).digest('hex');
  assert.equal((await hook(good)).status, 200);
  assert.equal((await api(`/orders/${input.orderId}`)).body.order.status, 'pending');
  mock.afriba[input.orderId] = { status: 'SUCCESS' };
  assert.equal((await hook(good)).status, 200);
  assert.equal((await api(`/orders/${input.orderId}`)).body.order.status, 'success');
});

test('refus AfribaPay : commande échouée ; réponse incertaine : commande suivie', async () => {
  mock.payinStatus = 400;
  const refused = coins(1);
  assert.equal((await api('/orders', refused)).status, 502);
  assert.equal((await api(`/orders/${refused.orderId}`)).body.order.status, 'failed');
  mock.payinStatus = 500;
  const unsure = coins(1);
  assert.equal((await api('/orders', unsure)).status, 201);
  assert.equal((await api(`/orders/${unsure.orderId}`)).body.order.status, 'pending');
  mock.payinStatus = 200;
});

test('LeekPay : création, webhook signé, vérification et rejeu', async () => {
  const input = { gateway: 'leekpay', orderId: orderId('CARD'), product: { service: 'cards', packageId: 4 }, email: 'client@example.com' };
  const { status, body } = await api('/orders', input);
  assert.equal(status, 201);
  assert.equal(body.paymentUrl, 'https://pay.example/p');
  const sent = mock.checkouts.at(-1);
  assert.equal(sent.amount, 10000);
  assert.equal(sent.currency, 'XOF');
  assert.equal(sent.return_url, `https://payool.github.io/TikTokCoins-PayOol/payment/confirmation?orderId=${input.orderId}`);
  assert.equal(sent.webhook_url, 'https://admin.example/webhooks/leekpay');

  mock.leek[input.orderId] = { status: 'paid' };
  const old = Math.floor(Date.now() / 1000) - 600;
  for (const header of [() => '', (raw) => sign(raw, old), (raw) => sign(raw, undefined, 'whsec_autre-secret')]) assert.equal((await leekHook(input.orderId, header)).status, 401);
  assert.equal((await leekHook(orderId('CARD'))).status, 404);
  mock.leek[input.orderId] = { status: 'pending' };
  assert.equal((await leekHook(input.orderId)).status, 200);
  assert.equal((await api(`/orders/${input.orderId}`)).body.order.status, 'pending');
  mock.leek[input.orderId] = { status: 'paid' };
  assert.equal((await leekHook(input.orderId)).status, 200);
  assert.equal((await api(`/orders/${input.orderId}`)).body.order.status, 'success');
  mock.leek[input.orderId] = { status: 'failed' };
  await leekHook(input.orderId);
  assert.equal((await api(`/orders/${input.orderId}`)).body.order.status, 'success');
});

test('une clé de test ne valide pas une commande réelle', async () => {
  const input = { gateway: 'leekpay', orderId: orderId('CARD'), product: { service: 'cards', packageId: 1 }, email: 'client@example.com' };
  await api('/orders', input);
  await gateways(true, true, { leekpay_secret_key: `sk_test_${'k'.repeat(24)}` });
  mock.leek[input.orderId] = { status: 'paid' };
  await leekHook(input.orderId);
  assert.equal((await api(`/orders/${input.orderId}`)).body.order.status, 'pending');
  assert.match(await page('/settings'), /Clé LeekPay de test/);
});

test('AfribaPay bloqué : erreur claire, une seule demande de jeton par minute', async () => {
  mock.tokenStatus = 403;
  await form('/settings', { environment: 'production', api_user: 'pk_autre', password: PASSWORD });
  let calls = 0;
  gateway.on('request', (req) => { if (req.url === '/afriba/token') calls += 1; });
  for (let i = 0; i < 3; i += 1) assert.equal((await api('/afribapay/countries')).status, 503);
  assert.equal((await api('/orders', coins(1))).status, 503);
  assert.equal(calls, 1);
});

const readMail = (raw) => {
  const head = raw.slice(0, raw.indexOf('\n\n'));
  const boundary = /boundary="(.+)"/.exec(head)[1];
  assert.ok(raw.trimEnd().endsWith(`--${boundary}--`));
  const [text, html] = raw.split(`--${boundary}\n`).slice(1).map((p) => Buffer.from(p.split('\n\n')[1].split('\n--')[0], 'base64').toString());
  const subject = Buffer.from(/^Subject: =\?UTF-8\?B\?(.+)\?=$/m.exec(head)[1], 'base64').toString();
  return { head, subject, text, html };
};

test('email : un seul par commande payée, avec les informations de livraison', async () => {
  await gateways(true, true, { leekpay_secret_key: `sk_live_${'k'.repeat(24)}` });
  const buy = async (product, prefix, delivery) => {
    const input = { gateway: 'leekpay', orderId: orderId(prefix), product, email: 'client@example.com', delivery };
    assert.equal((await api('/orders', input)).status, 201);
    return input.orderId;
  };
  const paid = await buy({ service: 'coins', packageId: 1 }, 'TKT', { username: '@client <img src=x>', password: CLIENT_PASSWORD, whatsapp: '+237600000000\nBcc: pirate@example.com', admin: 'x' });
  const unpaid = await buy({ service: 'coins', packageId: 1 }, 'TKT', { username: '@autre' });
  const bare = await buy({ service: 'cards', packageId: 1 }, 'CARD');
  for (const id of [paid, bare]) {
    mock.leek[id] = { status: 'paid' };
    // La réponse publique ne contient jamais les informations de livraison.
    const { body } = await api(`/orders/${id}`);
    assert.equal(body.order.status, 'success');
    assert.ok(!JSON.stringify(body).includes('client'));
  }

  assert.equal(outbox('list').out, '', 'aucune adresse réglée');
  assert.match(await page('/orders'), /Aucun email de commande ne part/);
  for (const bad of ['a@example.com, b', 'a@example.com\r\nBcc: x', [1, 2, 3, 4, 5, 6].map((n) => `a${n}@example.com`).join(',')]) {
    assert.match((await gateways(true, true, { order_email: bad })).flash.text, /invalides/);
  }
  assert.equal((await form('/settings/gateways', { order_email: 'pirate@example.com', password: 'mauvais' })).flash.type, 'error');
  assert.equal((await gateways(true, true, { order_email: 'marchand@example.com,Equipe@example.com ; marchand@example.com' })).flash.type, 'success');

  const waiting = outbox('list').out.trim().split('\n');
  assert.ok(waiting.includes(paid) && waiting.includes(bare) && !waiting.includes(unpaid));
  assert.equal(outbox('show', unpaid).out, '');

  const mail = readMail(outbox('show', paid).out);
  assert.match(mail.head, /^To: marchand@example\.com, equipe@example\.com$/m);
  assert.match(mail.head, /^Reply-To: client@example\.com$/m);
  assert.doesNotMatch(mail.head, /Bcc/);
  assert.equal(mail.subject, `Commande payée ${paid} - 100 pièces TikTok`);
  for (const part of ['@client', CLIENT_PASSWORD, '+237600000000', 'client@example.com', 'LeekPay', '100 pièces TikTok']) assert.ok(mail.text.includes(part) && mail.html.includes(part), part);
  // Ce que saisit le client ne peut pas modifier la mise en page de l'email.
  assert.ok(mail.text.includes('<img src=x>') && !mail.html.includes('<img') && mail.html.includes('&#60;img src=x&#62;'));
  const incomplete = readMail(outbox('show', bare).out);
  assert.match(incomplete.text, /Informations non reçues/);
  assert.match(incomplete.html, /INFORMATIONS NON REÇUES/);

  assert.equal(outbox('sent', paid).status, 0);
  assert.ok(!outbox('list').out.includes(paid));
  assert.match(await page(`/orders?q=${paid}`), /Email envoyé/);
  assert.equal((await form('/orders/resend', { order_id: paid })).flash.type, 'success');
  assert.ok(outbox('list').out.includes(paid));
  assert.equal((await form('/orders/resend', { order_id: unpaid })).flash.type, 'error');
});

test('SebPay : clés, activation, paiement, nouvel essai, expiration et litige', async () => {
  visitor = '10.0.0.2';
  const pk = `pk_live_${'p'.repeat(24)}`;
  const sk = `sk_live_${'s'.repeat(24)}`;
  const hook = `whsec_${'w'.repeat(24)}`;
  const seb = (more = {}) => gateways(true, true, { gateway_sebpay: '1', order_email: 'marchand@example.com', ...more });
  assert.match((await seb()).flash.text, /avant d’activer SebPay/);
  assert.match((await seb({ sebpay_public_key: sk })).flash.text, /publique SebPay invalide/);
  assert.match((await seb({ sebpay_public_key: pk, sebpay_secret_key: `sk_test_${'s'.repeat(24)}` })).flash.text, /même type/);
  assert.equal((await seb({ sebpay_public_key: pk, sebpay_secret_key: sk })).flash.type, 'success');
  assert.deepEqual((await api('/gateways')).body.gateways, ['afribapay', 'leekpay', 'sebpay']);

  const buy = async () => {
    const input = { gateway: 'sebpay', orderId: orderId(), product: { service: 'coins', packageId: 1, price: 1 }, email: 'client@example.com' };
    const { status, body } = await api('/orders', input);
    assert.equal(status, 201);
    assert.equal(body.paymentUrl, 'https://pay.example/seb');
    return input.orderId;
  };
  const send = (id, header, event = 'checkout.approved') => {
    const raw = JSON.stringify({ event, external_reference: id, status: 'approved', metadata: { order_id: id } });
    return fetch(`${base}/webhooks/sebpay`, { method: 'POST', body: raw, headers: { 'X-SebPay-Webhook-Signature': header?.(raw) ?? sign(raw, undefined, hook) } });
  };
  const force = async (id) => { assert.equal((await send(id)).status, 200); return (await api(`/orders/${id}`)).body.order.status; };

  const first = await buy();
  const sent = mock.sessions.at(-1);
  assert.deepEqual(sent.keys, [pk, sk]);
  assert.equal(sent.body.amount, 1124);
  assert.equal(sent.body.currency, 'XOF');
  assert.equal(sent.body.redirect_url, `https://payool.github.io/TikTokCoins-PayOol/payment/confirmation?orderId=${first}`);
  assert.ok(!('callback_url' in sent.body));
  // Sans secret webhook : notifications refusées, paiement confirmé en interrogeant SebPay.
  assert.equal((await send(first)).status, 401);
  mock.seb[first] = { status: 'completed', transaction_status: 'approved' };
  assert.equal((await api(`/orders/${first}`)).body.order.status, 'success');
  assert.ok(outbox('list').out.includes(first));

  assert.equal((await seb({ sebpay_webhook_secret: hook })).flash.type, 'success');
  const retry = await buy();
  assert.equal(mock.sessions.at(-1).body.callback_url, 'https://admin.example/webhooks/sebpay');
  const old = Math.floor(Date.now() / 1000) - 600;
  for (const header of [() => '', (raw) => sign(raw, old, hook), (raw) => sign(raw)]) assert.equal((await send(retry, header)).status, 401);
  assert.equal((await send(orderId())).status, 404);
  // Pendant un changement de secret, SebPay envoie deux signatures.
  assert.equal((await send(retry, (raw) => `${sign(raw, undefined, hook)},v1=${'0'.repeat(64)}`)).status, 200);
  // Une tentative refusée laisse la commande ouverte : le client peut réessayer.
  mock.seb[retry] = { transaction_status: 'rejected' };
  assert.equal(await force(retry), 'pending');
  mock.seb[retry] = { status: 'expired', transaction_status: 'pending' };
  assert.equal(await force(retry), 'pending');
  mock.seb[retry] = { status: 'expired', transaction_status: 'rejected' };
  assert.equal(await force(retry), 'failed');
  mock.seb[retry] = { status: 'completed', transaction_status: 'approved' };
  assert.equal(await force(retry), 'success');

  // Montant différent ou paiement remboursé : jamais livré automatiquement.
  for (const change of [{ amount: 5 }, { external_reference: 'TKT-AUTRE' }, { refund: { status: 'full' } }]) {
    const id = await buy();
    mock.seb[id] = { status: 'completed', transaction_status: 'approved', ...change };
    assert.equal(await force(id), 'pending');
    assert.match(await page(`/orders?q=${id}`), /À vérifier<\/span>/);
    assert.ok(!outbox('list').out.includes(id));
  }

  mock.sebDown = true;
  const refused = { gateway: 'sebpay', orderId: orderId(), product: { service: 'coins', packageId: 1 }, email: 'client@example.com' };
  assert.match((await api('/orders', refused)).body.error, /SebPay est momentanément indisponible/);
  mock.sebDown = false;
  const html = await page('/settings');
  for (const value of [pk, sk, hook]) assert.ok(!html.includes(value) && !logs.includes(value));
});

test('ordre d’affichage des moyens de paiement', async () => {
  const list = async () => (await api('/gateways')).body.gateways;
  const all = (more) => gateways(true, true, { gateway_sebpay: '1', ...more });
  assert.equal((await all({ gateway_order: 'sebpay,afribapay,leekpay' })).flash.type, 'success');
  assert.deepEqual(await list(), ['sebpay', 'afribapay', 'leekpay']);
  const html = await page('/settings');
  assert.deepEqual([...html.matchAll(/data-gateway="(\w+)"/g)].map((m) => m[1]), ['sebpay', 'afribapay', 'leekpay']);
  // Formulaire sans ordre : l'ordre enregistré reste.
  await all();
  assert.deepEqual(await list(), ['sebpay', 'afribapay', 'leekpay']);
  // Valeurs inconnues ou en double ignorées, passerelles oubliées ajoutées à la fin.
  await all({ gateway_order: 'leekpay,pirate,leekpay' });
  assert.deepEqual(await list(), ['leekpay', 'afribapay', 'sebpay']);
  await gateways(false, true, { gateway_sebpay: '1', gateway_order: 'sebpay,afribapay,leekpay' });
  assert.deepEqual(await list(), ['sebpay', 'leekpay']);
});

test('rien de sensible dans la base ni dans les journaux', () => {
  const db = new DatabaseSync(join(dir, 'admin.db'), { readOnly: true });
  const columns = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
  db.close();
  for (const name of ['password', 'phone', 'username']) assert.ok(!columns.includes(name));
  for (const secret of [WHSEC, API_KEY, PASSWORD, CLIENT_PASSWORD]) assert.ok(!logs.includes(secret));
  for (const file of readdirSync(dir)) assert.ok(!readFileSync(join(dir, file)).includes(CLIENT_PASSWORD), file);
});

test('l’ancien Worker n’appelle plus aucune passerelle', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => assert.fail('appel sortant');
  try {
    for (const path of ['/api/afribapay/payments', '/api/sebpay/collections', '/api/leekpay/checkout']) {
      assert.equal((await worker.fetch(new Request(`https://w.example${path}`, { method: 'POST', body: '{}' }), { AFRIBAPAY_API_KEY: 'x' })).status, 410);
    }
  } finally { globalThis.fetch = realFetch; }
});
