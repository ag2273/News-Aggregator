import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, request } from 'undici';
import {
  RELAY_KEY_HEADER,
  RelayDispatcher,
  loadRelayConfig,
  relayTarget,
  withHeader,
  type RelayConfig,
} from '../fetchRelay.js';

const cfg = (origin: string, key: string | null = 'k'): RelayConfig => ({
  origin,
  basePath: '',
  hosts: new Set(['www.aljazeera.net', 'aljazeera.net']),
  key,
});

describe('loadRelayConfig', () => {
  it('is off unless both the URL and the hosts are set', () => {
    expect(loadRelayConfig({})).toBeNull();
    expect(loadRelayConfig({ FETCH_RELAY_URL: 'https://relay.example' })).toBeNull();
    expect(loadRelayConfig({ FETCH_RELAY_HOSTS: 'www.aljazeera.net' })).toBeNull();
  });

  it('reads hosts, base path and the key file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-'));
    const keyFile = path.join(dir, 'key');
    fs.writeFileSync(keyFile, 'secret\n');
    const c = loadRelayConfig({
      FETCH_RELAY_URL: 'https://relay.example/r/',
      FETCH_RELAY_HOSTS: ' WWW.Aljazeera.net , aljazeera.net,',
      FETCH_RELAY_KEY_FILE: keyFile,
    });
    expect(c).toEqual({
      origin: 'https://relay.example',
      basePath: '/r',
      hosts: new Set(['www.aljazeera.net', 'aljazeera.net']),
      key: 'secret',
    });
  });
});

describe('relayTarget', () => {
  it('rewrites only listed hosts, keeping path and query', () => {
    const c = cfg('https://relay.example');
    expect(relayTarget('https://www.aljazeera.net', '/aljazeerarss?a=1', c)).toEqual({
      origin: 'https://relay.example',
      path: '/www.aljazeera.net/aljazeerarss?a=1',
    });
    expect(relayTarget('https://www.bbc.com', '/news', c)).toBeNull();
    expect(relayTarget('https://evil-aljazeera.net', '/', c)).toBeNull();
  });

  it('puts the base path in front', () => {
    const c = { ...cfg('https://relay.example'), basePath: '/r' };
    expect(relayTarget('https://aljazeera.net:443', '/x', c)?.path).toBe('/r/aljazeera.net/x');
  });
});

describe('withHeader', () => {
  it('handles every header shape and drops Host', () => {
    expect(withHeader(undefined, 'x', '1')).toEqual({ x: '1' });
    expect(withHeader(['Host', 'a', 'Accept', 'b'], 'x', '1')).toEqual(['Accept', 'b', 'x', '1']);
    expect(withHeader({ host: 'a', accept: 'b' }, 'x', '1')).toEqual({ accept: 'b', x: '1' });
  });
});

describe('RelayDispatcher end to end', () => {
  let server: http.Server;
  let origin = '';
  const seen: { url?: string; key?: string; host?: string }[] = [];

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      seen.push({
        url: req.url,
        key: req.headers[RELAY_KEY_HEADER] as string | undefined,
        host: req.headers.host,
      });
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(`relayed ${req.url}`);
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('sends fetch() for a relayed host to the relay, with the key', async () => {
    const dispatcher = new RelayDispatcher(new Agent(), cfg(origin, 'sekrit'));
    const res = await fetch('https://www.aljazeera.net/aljazeerarss', {
      // @ts-expect-error undici option on Node's fetch
      dispatcher,
      headers: { Accept: 'application/rss+xml' },
    });
    expect(await res.text()).toBe('relayed /www.aljazeera.net/aljazeerarss');
    expect(seen.at(-1)).toMatchObject({ key: 'sekrit', host: origin.replace('http://', '') });
  });

  it('works for undici request() with an explicit dispatcher too', async () => {
    const dispatcher = new RelayDispatcher(new Agent(), cfg(origin));
    const res = await request('https://aljazeera.net/news/1?x=2', { dispatcher });
    expect(await res.body.text()).toBe('relayed /aljazeera.net/news/1?x=2');
  });

  it('leaves other hosts alone', async () => {
    const before = seen.length;
    const dispatcher = new RelayDispatcher(new Agent(), cfg('http://127.0.0.1:1'));
    const res = await fetch(`${origin}/direct`, {
      // @ts-expect-error undici option on Node's fetch
      dispatcher,
    });
    expect(await res.text()).toBe('relayed /direct');
    expect(seen.length).toBe(before + 1);
    expect(seen.at(-1)?.key).toBeUndefined();
  });
});
