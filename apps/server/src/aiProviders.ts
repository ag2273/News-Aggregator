// Which model service answers the AI calls (digest and breaking filter).
//
// Command Code is the primary. Gemini (OpenAI-compatible endpoint) is the
// fallback: used when Command Code has no key or a call to it fails, so an
// expired subscription no longer stops the digest for days (2026-12-04..09).
//
// After Command Code refuses for an account reason (401/402/403), it is skipped
// for PRIMARY_PAUSE_MS so a 30-story digest does not pay 30 refusals first.
//
// Privacy: only public article text is sent to either service. Command Code gets
// `x-cmd-zdr: 1` (zero retention); Gemini has no such header.

import fs from 'node:fs';
import path from 'node:path';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai';
export const GEMINI_DEFAULT_MODEL = 'gemini-3.8-flash';
export const PRIMARY_PAUSE_MS = 30 * 60 * 1000;

export interface AiProvider {
  name: 'commandcode' | 'gemini';
  baseUrl: string;
  model: string;
  apiKey: string;
  /** Extra request headers (Command Code's zero-retention flag). */
  headers: Record<string, string>;
  /**
   * Gemini Flash thinks before it answers and the thinking counts against
   * max_tokens, so a small cap can leave an empty reply. Raise it to this.
   */
  minMaxTokens: number;
}

function secretsDir(env: NodeJS.ProcessEnv): string {
  const raw = env['DATA_DIR'] || env['RAILWAY_VOLUME_MOUNT_PATH'];
  return raw ? path.join(path.resolve(raw), 'secrets') : '/data/secrets';
}

/** Gemini key: env GEMINI_API_KEY, else GEMINI_API_KEY_FILE, else DATA_DIR/secrets/gemini-api-key. */
export function loadGeminiKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const fromEnv = env['GEMINI_API_KEY'];
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  const file = env['GEMINI_API_KEY_FILE'] || path.join(secretsDir(env), 'gemini-api-key');
  try {
    const key = fs.readFileSync(file, 'utf8').trim();
    return key || null;
  } catch {
    return null;
  }
}

export function geminiProvider(env: NodeJS.ProcessEnv = process.env): AiProvider | null {
  const apiKey = loadGeminiKey(env);
  if (!apiKey) return null;
  return {
    name: 'gemini',
    baseUrl: (env['GEMINI_API_BASE'] || GEMINI_API_BASE).replace(/\/$/, ''),
    model: env['GEMINI_MODEL'] || GEMINI_DEFAULT_MODEL,
    apiKey,
    headers: {},
    minMaxTokens: 2048,
  };
}

let primaryPausedUntil = 0;

export function primaryPaused(now: number = Date.now()): boolean {
  return now < primaryPausedUntil;
}

/** Call after Command Code answered `status`; pauses it on an account refusal. */
export function notePrimaryStatus(status: number, now: number = Date.now()): void {
  if (status === 401 || status === 402 || status === 403) {
    if (!primaryPaused(now)) {
      console.warn(`[ai] Command Code answered ${status}; using the fallback for the next 30 minutes`);
    }
    primaryPausedUntil = now + PRIMARY_PAUSE_MS;
  }
}

/** Tests only. */
export function _resetAiProviders(): void {
  primaryPausedUntil = 0;
}
