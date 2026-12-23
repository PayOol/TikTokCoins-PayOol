/**
 * Ancien proxy de paiement, fermé.
 *
 * Il acceptait n'importe quel montant de n'importe quel visiteur. Les paiements sont maintenant
 * créés et vérifiés par admin-server/ (prix décidés côté serveur, clés chiffrées, passerelles
 * activables dans l'admin). Ce Worker n'utilise plus aucune clé : ses secrets peuvent être supprimés.
 */
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store'
};

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    return new Response(
      JSON.stringify({ error: 'Cette version du site n’est plus prise en charge. Rechargez la page ou mettez l’application à jour, puis réessayez.' }),
      { status: 410, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
};
