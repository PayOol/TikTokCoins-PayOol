# Paiements

Les paiements sont créés et vérifiés par `admin-server/` (https://srv563641.hstgr.cloud).
Le navigateur ne connaît aucune clé et ne décide jamais du prix ni du statut.

```text
Site → POST /api/orders (article, email, passerelle) → prix officiel → AfribaPay ou LeekPay
Site → GET /api/orders/:numéro → le serveur interroge la passerelle → payée / en attente / échouée
AfribaPay, LeekPay → /webhooks/… (signature obligatoire) → le serveur interroge la passerelle
```

## Activer ou couper une passerelle

Admin → **Paramètres** → **Moyens de paiement du site** : cocher ou décocher, saisir son mot de
passe (et le code 2FA s'il est activé), enregistrer. L'effet est immédiat, sans redéploiement.

LeekPay :

- clé secrète `sk_live_…` : obligatoire ;
- secret webhook `whsec_…` : facultatif, avec le webhook `https://srv563641.hstgr.cloud/webhooks/leekpay`.
  Sans lui, le serveur interroge LeekPay au retour du client, puis automatiquement pendant 24 h.

Les clés sont chiffrées en base et ne sont jamais réaffichées. Ne jamais les écrire dans ce dépôt : il est public.

## Avant de livrer

L'email de commande est envoyé par le navigateur du client : il ne prouve pas le paiement.
Chercher le numéro dans Admin → **Commandes** et livrer seulement si la commande est « Payée »
et que l'article correspond.

## Changer un prix

Modifier `src/data/` (ou `PRICE_PER_COIN` dans `CustomPackage.tsx`) **et**
`admin-server/src/catalog.js`, puis déployer les deux. `npm test` dans `admin-server/` échoue si
les prix diffèrent.

## Identifiants des clients

Les identifiants TikTok et Konami restent sur l'appareil du client jusqu'à la confirmation du
paiement (24 h maximum), partent dans l'email de commande, puis sont effacés de l'appareil.
Ils ne sont ni dans l'adresse des pages, ni envoyés aux passerelles, ni enregistrés sur le serveur.

## SebPay, SoleasPay, BkaPay

Désactivés, et non gérés par le serveur. Ne pas les réactiver dans `config.ts` sans ajouter
d'abord leur contrôle de prix et leur vérification dans `admin-server/src/payments.js`.

## Ancien Worker Cloudflare

`cloudflare-worker/` répond maintenant 410 à tout : il acceptait n'importe quel montant. Ses
secrets peuvent être supprimés dans Cloudflare. Les applications Android installées avant ce
changement doivent être mises à jour pour pouvoir payer.
