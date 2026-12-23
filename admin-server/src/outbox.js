// Emails de commande en attente. Utilisé par deploy/send-order-mails.sh :
//   node src/outbox.js list | show <commande> | sent <commande>
import { openDb, loadSecretKey, createSettings } from './db.js';
import { createOutbox } from './mail.js';

const path = process.env.ADMIN_DB_PATH || '/data/tiktokcoins_admin.db';
const db = openDb(path);
const outbox = createOutbox({ db, settings: createSettings(db, loadSecretKey(path)) });
const [command, orderId = ''] = process.argv.slice(2);

if (command === 'list') process.stdout.write(outbox.list().map((id) => `${id}\n`).join(''));
else if (command === 'show') process.stdout.write(outbox.show(orderId));
else if (command === 'sent') process.exitCode = outbox.sent(orderId) ? 0 : 1;
else process.exitCode = 2;
db.close();
