import http from 'node:http';

const MAX_BODY = 512 * 1024;

/**
 * Écoute les POST entrants et transmet le JSON au bot.
 * Deux façons de fournir le secret :
 *   POST http://ip:3000/<secret>
 *   POST http://ip:3000/  avec l'en-tête  X-Secret: <secret>
 */
export function startWebhookServer({ port, secret, onPayload, maxPerMinute = 120 }) {
  const hits = [];

  const rateLimited = () => {
    const now = Date.now();
    while (hits.length > 0 && now - hits[0] > 60_000) hits.shift();
    if (hits.length >= maxPerMinute) return true;
    hits.push(now);
    return false;
  };

  const server = http.createServer((request, response) => {
    if (request.method !== 'POST') {
      response.writeHead(405, { 'Content-Type': 'text/plain' }).end('Méthode non autorisée');
      return;
    }

    if (secret) {
      const pathOk = request.url.startsWith(`/${secret}`);
      const headerOk = request.headers['x-secret'] === secret;
      if (!pathOk && !headerOk) {
        response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Introuvable');
        return;
      }
    }

    if (rateLimited()) {
      response.writeHead(429, { 'Content-Type': 'text/plain' }).end('Trop de requêtes');
      return;
    }

    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY) request.destroy();
    });

    request.on('end', async () => {
      let payload;
      try {
        payload = JSON.parse(body || '{}');
      } catch {
        payload = { brut: body };
      }

      try {
        await onPayload(payload, request.headers);
        response.writeHead(204).end();
      } catch (error) {
        console.warn(`[webhooks] ${error.message}`);
        response.writeHead(500, { 'Content-Type': 'text/plain' }).end('Erreur');
      }
    });
  });

  server.on('error', (error) => {
    console.warn(`[webhooks] ${error.message}`);
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`🪝 Réception de webhooks active sur le port ${port}`);
  });

  return server;
}
