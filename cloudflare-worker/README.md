# Ancien proxy de paiement (fermé)

Ce Worker répond 410 à toutes les demandes et n'utilise plus aucune clé. Les paiements passent
par `admin-server/`, voir [PAYMENT_PROVIDERS.md](../PAYMENT_PROVIDERS.md).

Il reste publié pour que les anciennes versions du site et de l'application affichent un message
clair. Ses secrets (AfribaPay, SebPay, LeekPay) peuvent être supprimés dans Cloudflare.

Déploiement : automatique à chaque push sur `main` (Cloudflare Workers Builds).
