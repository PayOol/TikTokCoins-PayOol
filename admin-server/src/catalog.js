// Prix officiels, en FCFA. Le montant à payer est toujours décidé ici, jamais par le navigateur.
// Ces valeurs doivent rester identiques à celles du site (src/data/ et CustomPackage.tsx) :
// tests/payments.test.mjs le vérifie.
export const COINS = {
  1: { coins: 100, price: 1124 },
  2: { coins: 350, price: 3900 },
  3: { coins: 770, price: 7900 },
  4: { coins: 1540, price: 15700 },
  5: { coins: 3850, price: 39300 },
  6: { coins: 7700, price: 78700 }
};
export const PRICE_PER_COIN = 11.24;
export const MIN_COINS = 70;
export const MAX_COINS = 1_000_000;

export const ACCOUNTS = {
  1: { name: 'forfait 1 (vierge)', price: 2000 },
  2: { name: 'forfait 2 (accès live)', price: 5000 },
  3: { name: 'forfait 3 (abonnés)', price: 8000 }
};

export const CARDS = {
  1: { name: 'Visa basique', price: 5000 },
  2: { name: 'Mastercard basique', price: 6000 },
  3: { name: 'Mastercard premium', price: 8500 },
  4: { name: 'Mastercard platinum', price: 10000 }
};

export const EFOOTBALL = {
  'mobile-137': 1428, 'mobile-315': 3228, 'mobile-578': 5748, 'mobile-788': 7788, 'mobile-1092': 10548,
  'mobile-2237': 21588, 'mobile-3413': 32388, 'mobile-5985': 52788, 'mobile-13440': 112788, 'mobile-32200': 263988,
  'steam-105': 1200, 'steam-546': 5988, 'steam-1103': 11988, 'steam-2258': 23988, 'steam-3465': 35988,
  'steam-6090': 59988, 'steam-12600': 119988, 'steam-32600': 299988
};

const own = (table, key) => (Object.hasOwn(table, String(key)) ? table[String(key)] : null);

// Renvoie { service, packageId, label, coins, price } ou null si l'article n'existe pas.
export function resolveProduct(product) {
  if (!product || typeof product !== 'object') return null;
  const { service, packageId } = product;
  if (service === 'coins') {
    if (packageId === 0) {
      const { coins } = product;
      if (!Number.isInteger(coins) || coins < MIN_COINS || coins > MAX_COINS) return null;
      return { service, packageId: '0', label: `${coins} pièces TikTok (sur mesure)`, coins, price: Math.round(coins * PRICE_PER_COIN) };
    }
    const p = own(COINS, packageId);
    return p && { service, packageId: String(packageId), label: `${p.coins} pièces TikTok`, coins: p.coins, price: p.price };
  }
  if (service === 'accounts') {
    const p = own(ACCOUNTS, packageId);
    return p && { service, packageId: String(packageId), label: `Compte TikTok ${p.name}`, coins: null, price: p.price };
  }
  if (service === 'cards') {
    const p = own(CARDS, packageId);
    return p && { service, packageId: String(packageId), label: `Carte virtuelle ${p.name}`, coins: null, price: p.price };
  }
  if (service === 'efootball') {
    const price = own(EFOOTBALL, packageId);
    if (!price) return null;
    const [platform, coins] = String(packageId).split('-');
    return { service, packageId: String(packageId), label: `${coins} Coins eFootball (${platform})`, coins: Number(coins), price };
  }
  return null;
}
