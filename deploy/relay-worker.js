// Cloudflare Worker: fetch relay for publishers the server's own network cannot reach
// (see apps/server/src/fetchRelay.ts).
//
// Request:  GET https://<this worker>/<host>/<path>?<query>
//           header x-relay-key: <RELAY_KEY>
// Response: the publisher's response for https://<host>/<path>?<query>, redirects
//           followed here, status and body passed through.
//
// Deploy: Cloudflare dashboard > Workers & Pages > Create > "Hello World" Worker,
// paste this file, then Settings > Variables and Secrets > add a Secret named
// RELAY_KEY (the same value as /data/secrets/fetch-relay-key on the server).
// Only the hosts below can be fetched, so the Worker is not an open proxy.

const ALLOWED_HOSTS = new Set(['www.aljazeera.net', 'aljazeera.net']);

// Headers that describe the hop to this Worker, not the publisher request.
const DROP_HEADERS = ['host', 'x-relay-key', 'cf-connecting-ip', 'x-forwarded-for', 'x-real-ip'];

export default {
  async fetch(request, env) {
    if (!env.RELAY_KEY || request.headers.get('x-relay-key') !== env.RELAY_KEY) {
      return new Response('forbidden', { status: 403 });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('method not allowed', { status: 405 });
    }
    const url = new URL(request.url);
    const [, host, ...rest] = url.pathname.split('/');
    if (!host || !ALLOWED_HOSTS.has(host.toLowerCase())) {
      return new Response('host not allowed', { status: 403 });
    }
    const target = `https://${host.toLowerCase()}/${rest.join('/')}${url.search}`;

    const headers = new Headers(request.headers);
    for (const name of DROP_HEADERS) headers.delete(name);
    for (const name of [...headers.keys()]) {
      if (name.startsWith('cf-')) headers.delete(name);
    }

    const upstream = await fetch(target, { method: request.method, headers, redirect: 'follow' });
    const out = new Headers(upstream.headers);
    out.set('x-relay-final-url', upstream.url);
    return new Response(upstream.body, { status: upstream.status, headers: out });
  },
};
