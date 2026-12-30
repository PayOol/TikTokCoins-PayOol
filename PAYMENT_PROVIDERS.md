# Paiements

Les paiements sont créés et vérifiés par `admin-server/` (https://srv563641.hstgr.cloud).
Le navigateur ne connaît aucune clé et ne décide jamais du prix ni du statut.

```text
Site → POST /api/orders (article, email, passerelle) → prix officiel → AfribaPay, LeekPay ou SebPay
Site → GET /api/orders/:numéro → le serveur interroge la passerelle → payée / en attente / échouée
Passerelles → /webhooks/… (signature obligatoire) → le serveur interroge la passerelle
```

## Activer ou couper une passerelle

Admin → **Paramètres** → **Moyens de paiement du site** : cocher ou décocher, saisir son mot de
passe (et le code 2FA s'il est activé), enregistrer. L'effet est immédiat, sans redéploiement.

LeekPay :

- clé secrète `sk_live_…` : obligatoire ;
- secret webhook `whsec_…` : facultatif, avec le webhook `https://srv563641.hstgr.cloud/webhooks/leekpay`.
  Sans lui, le serveur interroge LeekPay au retour du client, puis automatiquement pendant 24 h.

SebPay (checkout hébergé, le client paie sur la page SebPay) :

- clé publique `pk_live_…` et clé secrète `sk_live_…` : obligatoires, page « API » de SebPay ;
- secret webhook `whsec_…` : facultatif, l'adresse du webhook est envoyée avec chaque paiement.
- Une session non payée expire après 30 minutes : la commande passe alors en échec.

Les clés sont chiffrées en base et ne sont jamais réaffichées. Ne jamais les écrire dans ce dépôt : il est public.

## Avant de livrer

Chaque commande payée déclenche un email du serveur, avec les informations de livraison, même si le
client a fermé la page. Les adresses (5 au maximum) se règlent dans Admin → **Paramètres**. En cas de doute sur un email,
chercher le numéro dans Admin → **Commandes** et livrer seulement si la commande est « Payée »
et que l'article correspond.

## Changer un prix

Modifier `src/data/` (ou `PRICE_PER_COIN` dans `CustomPackage.tsx`) **et**
`admin-server/src/catalog.js`, puis déployer les deux. `npm test` dans `admin-server/` échoue si
les prix diffèrent.

## Identifiants des clients

Les identifiants TikTok et Konami partent avec la commande, sont chiffrés en base et effacés après
7 jours. Ils figurent dans l'email de commande. Ils ne sont ni gardés sur l'appareil du client, ni
dans l'adresse des pages, ni envoyés aux passerelles, ni dans les journaux.

## Email de commande

`admin-server/deploy/send-order-mails.sh` tourne chaque minute sur le VPS et remet les emails au
Postfix du serveur. À installer une fois : `sh send-order-mails.sh --install`.
Journal : `journalctl -t tiktokcoins-mail`. Un email peut être renvoyé depuis **Commandes**.

## SoleasPay, BkaPay

Désactivés, et non gérés par le serveur. Ne pas les réactiver dans `config.ts` sans ajouter
d'abord leur contrôle de prix et leur vérification dans `admin-server/src/payments.js`.

## Ancien Worker Cloudflare

`cloudflare-worker/` répond maintenant 410 à tout : il acceptait n'importe quel montant. Ses
secrets peuvent être supprimés dans Cloudflare. Les applications Android installées avant ce
changement doivent être mises à jour pour pouvoir payer.
