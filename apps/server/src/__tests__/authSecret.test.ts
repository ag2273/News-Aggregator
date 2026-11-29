import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveAuthSecret } from '../auth.js';

const dirs: string[] = [];
function tmpDataDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-secret-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('resolveAuthSecret', () => {
  it('uses AUTH_SECRET from the environment first', () => {
    const dir = tmpDataDir();
    expect(resolveAuthSecret({ AUTH_SECRET: 'from-env', DATA_DIR: dir, NODE_ENV: 'production' })).toBe('from-env');
    expect(fs.existsSync(path.join(dir, 'secrets', 'auth-secret'))).toBe(false);
  });

  it('never falls back to a fixed, public secret in production', () => {
    const dir = tmpDataDir();
    const secret = resolveAuthSecret({ DATA_DIR: dir, NODE_ENV: 'production' });
    expect(secret).not.toBe('dev-insecure-secret-key-change-in-prod');
    expect(secret.length).toBeGreaterThanOrEqual(40);
  });

  it('generates the secret once and keeps it across restarts', () => {
    const dir = tmpDataDir();
    const env = { DATA_DIR: dir, NODE_ENV: 'production' };
    const first = resolveAuthSecret(env);
    const file = path.join(dir, 'secrets', 'auth-secret');
    expect(fs.readFileSync(file, 'utf8').trim()).toBe(first);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(resolveAuthSecret(env)).toBe(first);
  });

  it('reads AUTH_SECRET_FILE when it is set', () => {
    const dir = tmpDataDir();
    const file = path.join(dir, 'custom-secret');
    fs.writeFileSync(file, 'from-file\n');
    expect(resolveAuthSecret({ AUTH_SECRET_FILE: file, DATA_DIR: dir, NODE_ENV: 'production' })).toBe('from-file');
  });

  it('falls back to DATA_DIR/auth-secret when the secrets folder cannot be written', () => {
    const dir = tmpDataDir();
    fs.writeFileSync(path.join(dir, 'secrets'), 'not a directory');
    const secret = resolveAuthSecret({ DATA_DIR: dir, NODE_ENV: 'production' });
    expect(fs.readFileSync(path.join(dir, 'auth-secret'), 'utf8').trim()).toBe(secret);
  });
});
