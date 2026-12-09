/**
 * Gemini fallback for the AI calls: used when Command Code has no key or fails,
 * and Command Code is paused after an account refusal (expired subscription,
 * 2026-12-04..09).
 */

import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyzeStory } from '../digestAi.js';
import { askBreaking } from '../breakingAi.js';
import {
  _resetAiProviders,
  GEMINI_API_BASE,
  geminiProvider,
  loadGeminiKey,
  primaryPaused,
  type AiProvider,
} from '../aiProviders.js';
import type { Article } from '../types.js';

const STORY = { title: 'عنوان', sourceName: 'مصدر', text: 'نص الخبر.' };
const GOOD = JSON.stringify({ important: true, category: 'misc', summary: 'ملخص الخبر.', why: 'سبب الأهمية.' });

const GEMINI: AiProvider = {
  name: 'gemini',
  baseUrl: GEMINI_API_BASE,
  model: 'gemini-test',
  apiKey: 'g-key',
  headers: {},
  minMaxTokens: 2048,
};

/** Command Code answers `primaryStatus`; Gemini answers `reply`. */
function twoProviders(primaryStatus: number, reply = GOOD) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url.includes('commandcode')) return new Response('subscription expired', { status: primaryStatus });
    return new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

beforeEach(() => _resetAiProviders());

describe('AI fallback to Gemini', () => {
  it('answers from Gemini when Command Code refuses, without the zero-retention header', async () => {
    const { impl, calls } = twoProviders(402);
    const res = await analyzeStory(STORY, { apiKey: 'cc', fetchImpl: impl, fallback: GEMINI });
    expect(res.verdict?.important).toBe(true);
    expect(calls).toHaveLength(2);
    const gem = calls[1]!;
    expect(gem.url).toBe(`${GEMINI_API_BASE}/chat/completions`);
    const headers = gem.init.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer g-key');
    expect(headers['x-cmd-zdr']).toBeUndefined();
    const body = JSON.parse(String(gem.init.body)) as { model: string; max_tokens: number };
    expect(body.model).toBe('gemini-test');
    // Room for Flash's thinking before the JSON answer.
    expect(body.max_tokens).toBe(2048);
  });

  it('skips Command Code for a while after an account refusal', async () => {
    const { impl, calls } = twoProviders(401);
    await analyzeStory(STORY, { apiKey: 'cc', fetchImpl: impl, fallback: GEMINI });
    expect(primaryPaused()).toBe(true);
    await analyzeStory(STORY, { apiKey: 'cc', fetchImpl: impl, fallback: GEMINI });
    expect(calls.map((c) => (c.url.includes('commandcode') ? 'cc' : 'gemini'))).toEqual(['cc', 'gemini', 'gemini']);
  });

  it('uses Gemini alone when there is no Command Code key', async () => {
    const { impl, calls } = twoProviders(200);
    const res = await analyzeStory(STORY, { apiKey: null, fetchImpl: impl, fallback: GEMINI });
    expect(res.verdict).not.toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('reports both failures when Gemini fails too', async () => {
    const impl = (async () => new Response('nope', { status: 403 })) as unknown as typeof fetch;
    const res = await analyzeStory(STORY, { apiKey: 'cc', fetchImpl: impl, fallback: GEMINI });
    expect(res.verdict).toBeNull();
    expect(res.error).toContain('gemini:');
  });

  it('keeps the old behaviour with no fallback configured', async () => {
    const { impl, calls } = twoProviders(402);
    const res = await analyzeStory(STORY, { apiKey: 'cc', fetchImpl: impl, fallback: null });
    expect(res.verdict).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('the breaking filter falls back too', async () => {
    const { impl } = twoProviders(402, '{"breaking": true}');
    const article = { id: 'a', title: 'عاجل', summary: '', sourceName: 'مصدر' } as unknown as Article;
    await expect(askBreaking(article, { apiKey: 'cc', fetchImpl: impl, fallback: GEMINI })).resolves.toBe(true);
  });
});

describe('Gemini key', () => {
  it('reads DATA_DIR/secrets/gemini-api-key, next to the other secrets', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gem-'));
    fs.mkdirSync(path.join(dir, 'secrets'));
    fs.writeFileSync(path.join(dir, 'secrets', 'gemini-api-key'), '  abc123\n');
    expect(loadGeminiKey({ DATA_DIR: dir })).toBe('abc123');
    expect(geminiProvider({ DATA_DIR: dir, GEMINI_MODEL: 'm' })?.model).toBe('m');
  });

  it('prefers the env var and is null when nothing is set', () => {
    expect(loadGeminiKey({ GEMINI_API_KEY: 'env-key' })).toBe('env-key');
    expect(loadGeminiKey({ DATA_DIR: '/nonexistent-dir' })).toBeNull();
  });
});
