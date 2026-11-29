// Fetch relay for publishers that the server's own network cannot reach.
//
// Why this exists: the server moved to a host in Egypt, where www.aljazeera.net is
// blocked by the ISP (the router's DNS answers NXDOMAIN, and the site's IP times
// out even when it is resolved elsewhere). Measured 2026-11-29 from the new host:
// every other source answers as it does from Google Cloud; only Al Jazeera fails.
// Al Jazeera is also the one breaking source that reliably passes the push age gate,
// so losing it is not an option.
//
// How: a small Cloudflare Worker (deploy/relay-worker.js) fetches the page for us.
// A request for a relayed host is rewritten from
//   https://www.aljazeera.net/aljazeerarss
// to
//   <FETCH_RELAY_URL>/www.aljazeera.net/aljazeerarss
// with the shared key in a header. The rewrite happens in the undici dispatcher, so
// every caller (RSS fetch, reader, article text, image enrichment, source icons) is
// covered without touching each call site, and redirects that point back at the
// blocked host are relayed too.
//
// Off unless FETCH_RELAY_URL and FETCH_RELAY_HOSTS are both set, so a host that can
// reach every publisher (and every test) behaves exactly as before.

import fs from 'node:fs';
import { Dispatcher, getGlobalDispatcher, setGlobalDispatcher } from 'undici';

export const RELAY_KEY_HEADER = 'x-relay-key';
export const DEFAULT_RELAY_KEY_FILE = '/data/secrets/fetch-relay-key';

export interface RelayConfig {
  /** Relay base, e.g. https://relay.nileorbit.com (no trailing slash). */
  origin: string;
  /** Path prefix on the relay, '' or '/something'. */
  basePath: string;
  /** Lowercase hostnames to send through the relay. */
  hosts: Set<string>;
  /** Shared secret the Worker checks, or null when none is configured. */
  key: string | null;
}

export function loadRelayConfig(env: NodeJS.ProcessEnv = process.env): RelayConfig | null {
  const rawUrl = env['FETCH_RELAY_URL']?.trim();
  const rawHosts = env['FETCH_RELAY_HOSTS']?.trim();
  if (!rawUrl || !rawHosts) return null;
  let base: URL;
  try {
    base = new URL(rawUrl);
  } catch {
    console.error(`[relay] FETCH_RELAY_URL is not a URL: ${rawUrl}`);
    return null;
  }
  const hosts = new Set(
    rawHosts
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
  if (hosts.size === 0) return null;
  const keyFile = env['FETCH_RELAY_KEY_FILE'] || DEFAULT_RELAY_KEY_FILE;
  let key: string | null = null;
  try {
    key = fs.readFileSync(keyFile, 'utf8').trim() || null;
  } catch {
    console.warn(`[relay] no key at ${keyFile}; the relay will refuse requests`);
  }
  return {
    origin: base.origin,
    basePath: base.pathname.replace(/\/+$/, ''),
    hosts,
    key,
  };
}

/** Where a request for `origin` + `path` goes instead, or null to send it directly. */
export function relayTarget(
  origin: string,
  path: string,
  config: RelayConfig,
): { origin: string; path: string } | null {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!config.hosts.has(url.hostname.toLowerCase())) return null;
  const rest = path.startsWith('/') ? path : `/${path}`;
  return { origin: config.origin, path: `${config.basePath}/${url.hostname.toLowerCase()}${rest}` };
}

type Headers = Dispatcher.DispatchOptions['headers'];

/** Add one header to any of the shapes undici accepts, dropping a stale Host. */
export function withHeader(headers: Headers, name: string, value: string): Headers {
  if (headers == null) return { [name]: value };
  if (Array.isArray(headers)) {
    const out: string[] = [];
    for (let i = 0; i + 1 < headers.length; i += 2) {
      const k = String(headers[i]);
      if (k.toLowerCase() === 'host' || k.toLowerCase() === name) continue;
      out.push(k, String(headers[i + 1]));
    }
    out.push(name, value);
    return out;
  }
  const out: Record<string, string | string[] | undefined> = {};
  const entries =
    typeof (headers as Iterable<[string, string]>)[Symbol.iterator] === 'function'
      ? Array.from(headers as Iterable<[string, string | string[] | undefined]>)
      : Object.entries(headers as Record<string, string | string[] | undefined>);
  for (const [k, v] of entries) {
    if (k.toLowerCase() === 'host' || k.toLowerCase() === name) continue;
    out[k] = v;
  }
  out[name] = value;
  return out;
}

/** Wraps a dispatcher so requests for relayed hosts go to the relay instead. */
export class RelayDispatcher extends Dispatcher {
  constructor(
    private readonly inner: Dispatcher,
    private readonly config: RelayConfig,
  ) {
    super();
  }

  dispatch(opts: Dispatcher.DispatchOptions, handler: Dispatcher.DispatchHandlers): boolean {
    const target = opts.origin ? relayTarget(String(opts.origin), opts.path, this.config) : null;
    if (!target) return this.inner.dispatch(opts, handler);
    return this.inner.dispatch(
      {
        ...opts,
        origin: target.origin,
        path: target.path,
        headers: withHeader(opts.headers, RELAY_KEY_HEADER, this.config.key ?? ''),
      },
      handler,
    );
  }

  close(...args: unknown[]): Promise<void> {
    return (this.inner.close as (...a: unknown[]) => Promise<void>)(...args);
  }

  destroy(...args: unknown[]): Promise<void> {
    return (this.inner.destroy as (...a: unknown[]) => Promise<void>)(...args);
  }
}

let installedConfig: RelayConfig | null | undefined;

function config(): RelayConfig | null {
  if (installedConfig === undefined) installedConfig = loadRelayConfig();
  return installedConfig;
}

/** Wrap a dispatcher that a caller passes explicitly (e.g. the HTTP/2 agent). */
export function withRelay<T extends Dispatcher>(dispatcher: T): T | RelayDispatcher {
  const cfg = config();
  return cfg ? new RelayDispatcher(dispatcher, cfg) : dispatcher;
}

/** Route the process-wide fetch through the relay for the configured hosts. */
export function installFetchRelay(): void {
  const cfg = config();
  if (!cfg) return;
  setGlobalDispatcher(new RelayDispatcher(getGlobalDispatcher(), cfg));
  console.log(`[relay] ${[...cfg.hosts].join(', ')} -> ${cfg.origin}${cfg.basePath}`);
}
