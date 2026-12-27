/**
 * AI assist layer — every AI feature in the app funnels through here.
 *
 * AI is hosted: calls go to the `ai-gateway` Blocks Logic function through
 * the per-tenant fn endpoint — `${VITE_BLOCKS_API_URL}/fn/v4/ai-gateway`
 * (the same blocksapi host the app already talks to). The function is
 * signed-in-only: `http.send` carries the hosted-login session cookie
 * (credentials: include, same registrable domain) plus the public project
 * key, and the function attaches the real upstream key from the Blocks
 * secret store — the browser never sees a credential, and there is nothing
 * for the user to configure or maintain.
 *
 * The function answers HTTP 200 with the envelope
 *   { ok: true, status: 200, data: <chat completion> }  or
 *   { ok: false, status: <code>, error: <message> }
 * (plain-return contract — see functions-app/functions/ai-gateway.ts).
 * Its run profile is 30 s / 128 MB, so answers arrive one-shot: chatStream
 * resolves once with the full text instead of streaming deltas.
 */
import { z } from 'zod';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { blocksClient } from '@/lib/blocks/client';
import { blocksConfig } from '@/lib/blocks/config';

const HOSTED_AI_FUNCTION_ID = import.meta.env.VITE_AI_FUNCTION_ID as string | undefined;

export function isAiConfigured(): boolean {
  return Boolean(HOSTED_AI_FUNCTION_ID);
}

/** Build-time constant (the endpoint is wired at build, not at runtime). */
export function useAiConfigured(): boolean {
  return isAiConfigured();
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
  /** Extra abort signal (e.g. a cancel button) — stops the WAIT, the server
   *  side still runs to its own 30 s limit. */
  signal?: AbortSignal;
  /** chatJson sets this: when content carries no braces but reasoning does,
   *  prefer the reasoning — thinking models sometimes leave the JSON there. */
  preferJson?: boolean;
}

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

/** `http.external` takes no signal and the run finishes server-side anyway,
 *  so this races the wait against the caller's timeout/cancel. */
function withWaitCap<T>(p: Promise<T>, opts: ChatOptions, what: string): Promise<T> {
  const timerMs = opts.timeoutMs ?? 45000;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new AiGatewayError(`${what} did not answer in time`)), timerMs);
    const onAbort = () => { clearTimeout(timer); reject(new AiGatewayError('Generation stopped')); };
    if (opts.signal) {
      if (opts.signal.aborted) { clearTimeout(timer); reject(new AiGatewayError('Generation stopped')); return; }
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }
    p.then(
      (v) => { clearTimeout(timer); opts.signal?.removeEventListener('abort', onAbort); resolve(v); },
      (e) => {
        clearTimeout(timer);
        opts.signal?.removeEventListener('abort', onAbort);
        reject(e instanceof AiGatewayError ? e : new AiGatewayError(e instanceof Error ? e.message : String(e)));
      },
    );
  });
}

/** Pull the message text out of an OpenAI-shaped chat completion. Thinking
 *  models sometimes spend everything on reasoning and leave the content
 *  without the answer — the reasoning usually carries it. */
function completionText(data: unknown, preferJson?: boolean): string {
  const msg = (data as { choices?: { message?: { content?: string; reasoning_content?: string } }[] } | null)
    ?.choices?.[0]?.message;
  let text = String(msg?.content ?? '').trim();
  const reasoning = typeof msg?.reasoning_content === 'string' ? msg.reasoning_content.trim() : '';
  if (!text && reasoning) text = reasoning;
  else if (preferJson && text && !/[{[]/.test(text) && /[{[]/.test(reasoning)) text = reasoning;
  return text;
}

/** One chat completion through the hosted ai-gateway; returns the message text. */
export async function chat(messages: ChatMessage[], opts: ChatOptions = {}): Promise<string> {
  if (!HOSTED_AI_FUNCTION_ID) throw new AiGatewayError('AI is not available in this build');
  let raw: unknown;
  try {
    raw = await withWaitCap(
      (async () => {
        // The fn app scales to zero when idle (free plan); the first call
        // after idle fails fast with 503 FN_WAKING/FN_UNAVAILABLE while pods
        // boot. Those never ran anything — wait a little and try again,
        // twice, before surfacing the error to the learner.
        for (let attempt = 0; ; attempt++) {
          // http.send (not http.external) is what makes the signed-in gate
          // work: it sends credentials: "include", so the hosted-login
          // session cookie rides along and IAM-side identifies the caller.
          // The URL shares the apiUrl origin, so the SDK's same-origin
          // guard passes.
          const res = await blocksClient.http.send(`${blocksConfig.apiUrl}/fn/v4/${HOSTED_AI_FUNCTION_ID}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-blocks-key': blocksConfig.xBlocksKey },
            body: JSON.stringify({
              messages,
              maxTokens: opts.maxTokens,
              temperature: opts.temperature,
            }),
          });
          const body: unknown = await res.json().catch(() => undefined);
          if (res.ok) return body;
          const cold = res.status === 503;
          if (!cold || attempt === 2) {
            const detail = body && typeof body === 'object' && 'message' in body ? String((body as { message?: unknown }).message) : '';
            throw new AiGatewayError(detail || `The gateway answered with status ${res.status}`, res.status);
          }
          await new Promise((r) => setTimeout(r, attempt === 0 ? 3000 : 8000));
        }
      })(),
      opts,
      'The gateway',
    );
  } catch (err) {
    throw err instanceof AiGatewayError ? err : new AiGatewayError(err instanceof Error ? err.message : String(err));
  }
  // The envelope { ok, status, data | error }; tolerate a bare completion too.
  let data: unknown = raw;
  if (raw && typeof raw === 'object' && 'ok' in (raw as object)) {
    const r = raw as { ok?: boolean; status?: number; data?: unknown; error?: string };
    if (r.ok !== true) {
      throw new AiGatewayError(r.error || `The gateway answered with status ${r.status ?? 'unknown'}`, typeof r.status === 'number' ? r.status : undefined);
    }
    data = r.data;
  }
  const text = completionText(data, opts.preferJson);
  if (!text) throw new AiGatewayError('The model returned an empty answer');
  return text;
}

/** Same endpoint, kept for the progressive-reading UIs: the hosted function
 *  answers one-shot (30 s run cap), so this resolves once with the full text
 *  and calls `onDelta` a single time. */
export async function chatStream(
  messages: ChatMessage[],
  opts: ChatOptions = {},
  onDelta: (delta: string) => void = () => {},
): Promise<string> {
  const full = await chat(messages, opts);
  onDelta(full);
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
 * the JSON, validates with Zod — and retries with the bad answer shown,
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
  // Three attempts: small models misformat JSON often enough that a round
  // with the bad answer shown turns most flaky runs good.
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
