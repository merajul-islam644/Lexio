/**
 * AI assist layer — every AI feature in the app funnels through here.
 *
 * The gateway is the user's own OpenAI-compatible endpoint, configured in
 * Settings → AI Gateway and held in sessionStorage (`ll.aiGateway`), so the
 * key never reaches the Blocks database or a JSON export. Calls go straight
 * from the browser to the gateway — never through Blocks.
 */
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';

const AI_STORAGE_KEY = 'll.aiGateway';
const AI_CONFIG_EVENT = 'll-ai-config-changed';

export interface AiGatewayConfig {
  url: string;
  apiKey: string;
  model: string;
}

export function readAiGateway(): AiGatewayConfig | null {
  try {
    const raw = sessionStorage.getItem(AI_STORAGE_KEY);
    if (!raw) return null;
    const c: Partial<AiGatewayConfig> = { url: '', apiKey: '', model: '', ...JSON.parse(raw) };
    if (!c.url || !c.apiKey || !c.model) return null;
    return { url: c.url.replace(/\/+$/, ''), apiKey: c.apiKey, model: c.model };
  } catch {
    return null;
  }
}

export function isAiConfigured(): boolean {
  return readAiGateway() !== null;
}

/** Settings dispatches this after saving the gateway, so open screens re-render. */
export function notifyAiConfigChanged(): void {
  try { window.dispatchEvent(new Event(AI_CONFIG_EVENT)); } catch { /* older browsers — ignore */ }
}

/** Reactive `isAiConfigured()` for show/hide decisions. */
export function useAiConfigured(): boolean {
  const [ok, setOk] = useState(isAiConfigured());
  useEffect(() => {
    const fn = () => setOk(isAiConfigured());
    window.addEventListener(AI_CONFIG_EVENT, fn);
    return () => window.removeEventListener(AI_CONFIG_EVENT, fn);
  }, []);
  return ok;
}

/**
 * The language AI-generated prose should be written in: whatever the user
 * picked in the topbar UI language switcher (Blocks Localization), not a
 * hardcoded default. Coach insights, mnemonics, word insights and grading
 * feedback all follow this.
 */
export function useAiOutputLanguage(): { code: string; name: string } {
  const { language, languages } = useLocalization();
  const code = language || 'en-US';
  const name = languages.find((l) => l.code === code)?.name ?? code;
  return { code, name };
}

export class AiGatewayError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'AiGatewayError';
  }
}

export interface ChatOptions {
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  /** Extra abort signal (e.g. a cancel button) — combined with the timeout. */
  signal?: AbortSignal;
  /** chatJson sets this: when content carries no braces but reasoning does,
   *  prefer the reasoning — thinking models sometimes leave the JSON there. */
  preferJson?: boolean;
}

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

/** One chat completion against the configured gateway; returns the message text. */
export async function chat(messages: ChatMessage[], opts: ChatOptions = {}): Promise<string> {
  const c = readAiGateway();
  if (!c) throw new AiGatewayError('AI Gateway is not configured');
  let res: Response;
  try {
    res = await fetch(`${c.url}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.apiKey}` },
      body: JSON.stringify({
        model: c.model,
        messages,
        max_tokens: opts.maxTokens ?? 1500,
        temperature: opts.temperature ?? 0.4,
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 30000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new AiGatewayError(/abort/i.test(msg) ? 'The gateway did not answer in time' : msg);
  }
  if (!res.ok) {
    const detail = await res.text().then((x) => x.slice(0, 300)).catch(() => '');
    throw new AiGatewayError(`HTTP ${res.status}${detail ? `: ${detail}` : ''}`, res.status);
  }
  const data = await res.json().catch(() => null) as { choices?: { message?: { content?: string; reasoning_content?: string } }[] } | null;
  const msg = data?.choices?.[0]?.message;
  let text = String(msg?.content ?? '').trim();
  // Thinking models sometimes spend everything on reasoning and leave the
  // content without the answer — the reasoning usually carries it.
  const reasoning = typeof msg?.reasoning_content === 'string' ? msg.reasoning_content.trim() : '';
  if (!text && reasoning) text = reasoning;
  else if (opts.preferJson && text && !/[{[]/.test(text) && /[{[]/.test(reasoning)) text = reasoning;
  if (!text) throw new AiGatewayError('The model returned an empty answer');
  return text;
}

/**
 * Streaming chat completion: same gateway, `stream: true` (SSE). Calls
 * `onDelta` with each content chunk as it arrives and resolves with the
 * full text. Falls back to a plain completion when the gateway answers
 * without an event stream (some gateways ignore `stream`).
 */
export async function chatStream(
  messages: ChatMessage[],
  opts: ChatOptions = {},
  onDelta: (delta: string) => void = () => {},
): Promise<string> {
  const c = readAiGateway();
  if (!c) throw new AiGatewayError('AI Gateway is not configured');
  let res: Response;
  try {
    res = await fetch(`${c.url}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.apiKey}` },
      body: JSON.stringify({
        model: c.model,
        messages,
        max_tokens: opts.maxTokens ?? 1500,
        temperature: opts.temperature ?? 0.4,
        stream: true,
      }),
      signal: opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(opts.timeoutMs ?? 600000)]) : AbortSignal.timeout(opts.timeoutMs ?? 600000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new AiGatewayError(/abort/i.test(msg) ? 'Generation stopped' : msg);
  }
  if (!res.ok) {
    const detail = await res.text().then((x) => x.slice(0, 300)).catch(() => '');
    throw new AiGatewayError(`HTTP ${res.status}${detail ? `: ${detail}` : ''}`, res.status);
  }
  // Gateways that ignore `stream` answer with a normal JSON completion.
  if (!(res.headers.get('content-type') || '').includes('event-stream')) {
    const data = await res.json().catch(() => null) as { choices?: { message?: { content?: string } }[] } | null;
    const text = String(data?.choices?.[0]?.message?.content ?? '');
    if (text) onDelta(text);
    if (!text) throw new AiGatewayError('The model returned an empty answer');
    return text;
  }
  const reader = res.body?.getReader();
  if (!reader) throw new AiGatewayError('The gateway returned no stream');
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === '[DONE]') continue;
      try {
        const delta = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] } | null;
        const piece = delta?.choices?.[0]?.delta?.content;
        if (piece) {
          full += piece;
          onDelta(piece);
        }
      } catch { /* partial SSE line across chunk boundaries — keep going */ }
    }
  }
  if (!full.trim()) throw new AiGatewayError('The model returned an empty answer');
  return full;
}

/** Pulls the first JSON value out of a model answer. Tolerates fences,
 *  surrounding prose, and <think> reasoning blocks — scans every opening
 *  brace for a balanced, parseable candidate instead of a blind slice. */
function extractJson(text: string): unknown {
  const cleaned = text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?/gi, '')
    .trim();
  try { return JSON.parse(cleaned); } catch { /* keep scanning */ }
  const opens: { start: number; open: string; close: string }[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === '{') opens.push({ start: i, open: '{', close: '}' });
    else if (cleaned[i] === '[') opens.push({ start: i, open: '[', close: ']' });
  }
  for (const { start, open, close } of opens.slice(0, 12)) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === open) depth += 1;
      else if (ch === close) {
        depth -= 1;
        if (depth === 0) {
          try { return JSON.parse(cleaned.slice(start, i + 1)); } catch { break; }
        }
      }
    }
  }
  throw new AiGatewayError('The model did not return JSON');
}

/**
 * `chat()` for structured answers: appends a strict-JSON instruction, extracts
 * the JSON, validates with Zod — and retries once with the bad answer shown,
 * because small models drop the format surprisingly often.
 */
export async function chatJson<T>(schema: z.ZodType<T>, messages: ChatMessage[], opts: ChatOptions = {}): Promise<T> {
  const strict: ChatMessage[] = [...messages];
  const last = strict[strict.length - 1];
  strict[strict.length - 1] = {
    role: last.role,
    content: `${last.content}\n\nAnswer with STRICT JSON only — no markdown fences, no prose before or after.`,
  };
  let lastError: unknown = null;
  let lastRaw = '';
  // Three attempts, not two: small gateways misformat JSON often enough that
  // one extra round with the bad answer shown turns most flaky runs good.
  for (let attempt = 0; attempt < 3; attempt++) {
    const round = attempt === 0
      ? strict
      : [...strict, { role: 'assistant' as const, content: String(lastRaw).slice(0, 800) }, {
          role: 'user' as const,
          content: 'That was not valid JSON of the required shape. Reply again with the JSON only.',
        }];
    const raw = await chat(round, { ...opts, preferJson: true });
    lastRaw = raw;
    try {
      return schema.parse(extractJson(raw));
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof AiGatewayError
    ? lastError
    : new AiGatewayError('The model kept returning malformed JSON');
}
