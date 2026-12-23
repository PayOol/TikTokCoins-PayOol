#!/bin/sh
# Remet au Postfix du VPS les emails des commandes payées.
#   sh send-order-mails.sh --install   installe la tâche (chaque minute), en root
# Journal : journalctl -t tiktokcoins-mail
set -eu
self=$(readlink -f "$0")

if [ "${1:-}" = --install ]; then
  [ "$(id -u)" = 0 ] || { echo "Lancez ce script en root." >&2; exit 1; }
  umask 022
  cat > /etc/cron.d/tiktokcoins-mail.new <<EOF
* * * * * root /bin/sh $self 2>&1 | /usr/bin/logger -t tiktokcoins-mail
EOF
  mv /etc/cron.d/tiktokcoins-mail.new /etc/cron.d/tiktokcoins-mail
  echo "Envoi des emails de commande installé (chaque minute)."
  exit 0
fi

exec 9>/run/lock/tiktokcoins-mail.lock
flock -n 9 || exit 0

outbox() { docker exec tiktokcoins_admin node --no-warnings src/outbox.js "$@"; }

for id in $(outbox list); do
  # Le message passe par un tube : les identifiants du client ne sont écrits dans aucun fichier.
  message=$(outbox show "$id")
  [ -n "$message" ] || continue
  if printf '%s\n' "$message" | /usr/sbin/sendmail -t -i; then
    outbox sent "$id" && echo "Email envoyé : $id"
  else
    echo "Échec de l'envoi : $id (nouvel essai dans une minute)"
  fi
done
