/**
 * ai-gateway — Lexio's hosted AI endpoint.
 *
 * The browser never sees the LiteLLM key: it calls this function with the
 * project's x-blocks-key, and this handler attaches the real key from the
 * Blocks secret store before forwarding one chat completion to
 * aigateway.seliseblocks.com (LiteLLM proxy, OpenAI-compatible).
 *
 * ENVELOPE CONTRACT (verified on the live runtime — do not change):
 * the handler returns a PLAIN object. Returning {statusCode, body} gets
 * wrapped in ANOTHER shell by the platform, so every answer is
 *   { ok: true,  status: 200, data: <upstream chat completion> }  or
 *   { ok: false, status: <code>, error: <short message> }
 * and the transport answers HTTP 200 either way. Callers read `ok`.
 *
 * Visibility, rate limit and HTTP methods are platform settings, not code:
 *   blocks logic function set ai-gateway --rate-limit 20
 * (the `limits.requestsPerMinute` field in function.json is ignored).
 * The gateway key secret's access list must stay EMPTY — granting a role on
 * the secret breaks ctx secret reads for every caller (verified: 502).
 *
 * Fixed run profile: 30 s / 128 MB / 100 millicores. Upstream is cut off at
 * 22 s so the run still has room to answer. LiteLLM bills thinking inside
 * max_tokens and refuses disabling params (reasoning_effort/thinking → 400),
 * so max_tokens gets a +1200 headroom and nothing else is forwarded.
 *
 * Logs carry shapes, never contents: model, counts, durations, ids.
 */

const UPSTREAM_BASE = "https://aigateway.seliseblocks.com";
const DEFAULT_MODEL = "GLM-5.3";
const ALLOWED_MODELS = ["GLM-5.3-Flash", "GLM-5.3", "MiniMax-M3"];
const THINKING_HEADROOM = 1200;
const MAX_TOKENS_MAX = 8000; // ceiling on what we send upstream
const UPSTREAM_TIMEOUT_MS = 22000;
const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 64000;
const VALID_ROLES = ["system", "user", "assistant"];

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Resolve the upstream key: the documented surface is a {{secret.<id>}}
 *  variable landing in ctx.env; fall back to the older ctx.secrets surface
 *  seen on this runtime. Never log or echo the value. */
async function resolveKey(ctx: any): Promise<string | null> {
  const fromEnv = ctx?.env?.AI_GATEWAY_KEY;
  if (typeof fromEnv === "string" && fromEnv.trim()) return fromEnv.trim();
  try {
    const getter = ctx?.secrets?.get;
    if (typeof getter === "function") {
      const v = await getter.call(ctx.secrets, "ai-gateway-key");
      if (typeof v === "string" && v.trim()) return v.trim();
      if (v && typeof v === "object" && typeof v.value === "string" && v.value.trim()) {
        return v.value.trim();
      }
    }
  } catch {
    /* fall through — reported as a config error below */
  }
  return null;
}

function clampNumber(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Validate the caller's payload; returns an error message or null. */
function validateRequest(body: any): { error?: string; messages?: ChatMessage[]; totalChars?: number } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "body must be a JSON object" };
  const raw = body.messages;
  if (!Array.isArray(raw) || raw.length === 0) return { error: "messages must be a non-empty array" };
  if (raw.length > MAX_MESSAGES) return { error: `too many messages (max ${MAX_MESSAGES})` };
  const messages: ChatMessage[] = [];
  let totalChars = 0;
  for (const m of raw) {
    if (!m || typeof m !== "object") return { error: "each message must be an object" };
    if (!VALID_ROLES.includes(m.role)) return { error: `invalid role (use ${VALID_ROLES.join("/")})` };
    if (typeof m.content !== "string" || !m.content.trim()) return { error: "message content must be a non-empty string" };
    totalChars += m.content.length;
    if (totalChars > MAX_MESSAGE_CHARS) return { error: `conversation too large (max ${MAX_MESSAGE_CHARS} chars)` };
    messages.push({ role: m.role, content: m.content });
  }
  return { messages, totalChars };
}

/** @type {import("@seliseblocks/client/functions").FunctionHandler} */
export default async function handler(input: any, ctx: any) {
  // Transport surfaces differ: the os /api/fn gateway passes `input` as the
  // parsed body object, while the per-tenant /fn/v4/ gateway (cookie
  // authenticated) can hand it over as the raw JSON string or a wrapper.
  // Normalise before validating; logs carry shapes only, never contents.
  let body: any = input;
  try {
    if (typeof body === "string") body = JSON.parse(body);
  } catch {
    body = null;
  }
  if (body && typeof body === "object" && !Array.isArray(body) && !body.messages && body.body && typeof body.body === "object") {
    body = body.body;
  }

  if (!body || typeof body !== "object" || Array.isArray(body) || !body.messages) {
    // A body-less call doubles as the health check; a real chat body that
    // still fails normalisation lands here too, and the shape log says why.
    ctx?.log?.info?.("chat body not recognised", {
      inputType: typeof input,
      inputKeys: input && typeof input === "object" ? Object.keys(input).slice(0, 8) : null,
      hasCtxRequest: Boolean(ctx?.request),
    });
    return { ok: true, status: 200, data: { service: "ai-gateway", live: true } };
  }

  const checked = validateRequest(body);
  if (checked.error || !checked.messages) {
    return { ok: false, status: 400, error: checked.error ?? "invalid request" };
  }

  const model = ALLOWED_MODELS.includes(body.model) ? body.model : DEFAULT_MODEL;
  const maxTokens = clampNumber(body.maxTokens, 1, MAX_TOKENS_MAX - THINKING_HEADROOM, 1500);
  const temperature = clampNumber(body.temperature, 0, 2, 0.4);

  const started = Date.now();
  const key = await resolveKey(ctx);
  if (!key) {
    ctx.log.error("gateway key missing", { hasEnv: Boolean(ctx?.env?.AI_GATEWAY_KEY) });
    return { ok: false, status: 500, error: "gateway key not configured" };
  }

  let res: Response;
  try {
    res = await fetch(`${UPSTREAM_BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: checked.messages,
        max_tokens: maxTokens + THINKING_HEADROOM,
        temperature,
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const timedOut = /abort|timeout/i.test(msg);
    ctx.log.warn("upstream call failed", { timedOut, durationMs: Date.now() - started });
    return {
      ok: false,
      status: timedOut ? 504 : 502,
      error: timedOut ? "upstream did not answer in time" : "upstream unreachable",
    };
  }

  if (!res.ok) {
    // Keep the code, trim the detail to 300 chars — never echo the key or a full body.
    const detail = await res.text().then((t) => t.slice(0, 300)).catch(() => "");
    ctx.log.warn("upstream error", { status: res.status, durationMs: Date.now() - started });
    return { ok: false, status: res.status, error: `upstream HTTP ${res.status}${detail ? `: ${detail}` : ""}` };
  }

  const data = (await res.json().catch(() => null)) as any;
  if (!data) {
    return { ok: false, status: 502, error: "upstream returned unparseable JSON" };
  }

  const usage = data?.usage ?? null;
  ctx.log.info("chat ok", {
    model,
    messages: checked.messages.length,
    chars: checked.totalChars ?? 0,
    maxTokensSent: maxTokens + THINKING_HEADROOM,
    promptTokens: usage?.prompt_tokens ?? null,
    completionTokens: usage?.completion_tokens ?? null,
    callerUserId: ctx?.context?.userId ?? null,
    authenticated: Boolean(ctx?.context?.isAuthenticated),
    durationMs: Date.now() - started,
  });

  return { ok: true, status: 200, data };
}
