# SELISE Blocks Functions IDE — Reference (distilled from the in-IDE Guide)

> Source: the **Guide** panel of the new-version Functions IDE at
> `stg-os.blocksdevelopers.com/app/d01c6784-…/functions` (project *Blocks Services*, env *dev*),
> read in full on 2026-12-20. Kept in English because it documents English API surface.

## Mental model

- A function = **one TypeScript file** in `functions/`. First arg `input`, second `ctx`.
- `export default async (input, ctx) => { … }` — return value is the HTTP JSON answer.
- `type FnHandler<I = unknown, O = unknown> = (input: I, ctx: FnContext) => O | Promise<O>;`
- Types are **built in** — no imports needed for `FnHandler`, `FnMiddleware`, `FnContext`, etc.
- Deploy flow: **Save version → Deploy**. Saving alone never deploys. Last live version keeps running until the new deploy is ready.
- `middleware/default.ts` + `lib/` files exist alongside `functions/`.
- Middleware files use `export default { before, after, error }` (`FnMiddleware`), attached by **tags** (e.g. tag a function `secured` to include it in a sign-in gate).

## ctx — full API surface (9 groups, 30 entries)

### Request & answer
- `input` — parsed body (HTTP), payload (queue/schedule/action), event (WebSocket).
- `ctx.request` — method, path, route `params`, `query`, `headers`, `headerLines`, `rawQuery`, `ip`, `json<T>()`, `text()`, `arrayBuffer()`, `formData()`, `idempotencyKey?`.
  - Platform headers (key, authorization, proxy, trace) are hidden.
  - **Workflow steps send `Idempotency-Key` (`executionId:nodeId:itemIndex`) and retry on 429/502/503 → a POST can arrive twice.** Store the key in `ctx.db` with a unique index; duplicate → error code `FN_DB_DUPLICATE_KEY` → skip. Delete the key if work fails. Platform does *not* dedupe; any caller can send the header.
  - Route syntax `/orders/:orderId`, optional part `/start/:id?`.
- `ctx.response.setStatus(code).setHeader(n,v).setCookie(n,v,opts)` — chainable; CORS/security headers are platform-owned.
- Return value: plain JSON **or a `Response`** (streams / SSE).
- `ctx.throwError(status, code, message, fix?)` → caller gets `{ code, message, fix, requestId }`.

### Who is calling
- `ctx.user: FnUser | null` — **null on public calls; always null-check**. Blocks-context shape: `tenantId, userId, roles, permissions, organizationId, email, userName, displayName, phoneNumber, isAuthenticated, expireOn, requestUri, applicationDomain, impersonated, originalTenantId, impersonationSessionId, clientId, sessionId, sub?, claims`. Raw claims in `ctx.user.claims`.
  - Background runs: `ctx.user` = the user the event was for, **ids only** (no roles/permissions/email). Use `ctx.blocks` for rights checks.
- `ctx.token: string | undefined` — raw caller token (HTTP) for pass-through calls; in background runs a **run key valid only for Blocks API calls during that run**. Never log/return/store. Undefined for schedules / no-user events / anonymous public calls. Impersonating root admin gets no token unless `allowImpersonatedToken` is on.
- `ctx.auth.roles` / `ctx.auth.permissions` — readonly lists from the token (empty without token). Role ≠ permission; check each list separately.
- `ctx.auth.hasRole(role)` / `ctx.auth.hasPermission(perm)` — exact match, never throws; use to vary the answer.
- Whole-function gating belongs in Settings → Trigger (roles/permissions), not in code.

### Run info
- `ctx.requestId` (also in answer header `x-request-id` and Runs tab), `ctx.functionId` (file name w/o .ts), `ctx.tenantId`.
- `ctx.trigger`: `{ type: 'http'|'action'|'queue'|'schedule'|'websocket', messageId?, attempt?, sender? }`.
  - `attempt` counts up from 0 on queue retries; `sender` (Actions only) is **untrusted input**; Who-can-call rules do **not** apply to action runs.

### Settings
- `ctx.config: Readonly<Record<string,string>>` — project config values (set in Secrets & Configs); live on next call.
- `await ctx.secrets.get(name)` — errors `FN_SECRET_NOT_FOUND`, `FN_SECRET_INVALID`. Never log/return.

### Data
- `ctx.db` — the project environment's one database. `collection<T>(name)`, `transaction(work)`, `toObjectId(hex)`, `newObjectId()`.
  - Collection API: find, findOne, insertOne, insertMany (≤1000), updateOne, updateMany, deleteOne, deleteMany, countDocuments, aggregate (restricted stages; `$out/$merge/$function/$accumulator/$where` refused), createIndex.
  - Limits: find ≤1000 docs (default 100), skip ≤100k; answer ≤900 KB/1000 docs; query 5 s; transaction 10 s (use only `tx` inside); 20 indexes/collection (8 fields each); 200 collections (plan); names `[A-Za-z0-9_.-]` ≤120 chars, no `$`.
  - **Protected collections refused**: IAM (users, roles, permissions, orgs…), Secrets, Data schemas/policies/validations, any `Function*`, `system.*`.
  - Error codes: `FN_DB_INVALID, FN_DB_FORBIDDEN, FN_DB_SYSTEM_COLLECTION, FN_DB_UNAVAILABLE, FN_DB_TOO_LARGE, FN_DB_TX_EXPIRED, FN_DB_DUPLICATE_KEY`.
- `ctx.cache` — TTL store: `get/set/delete/increment/setExpiry/getMany`. Key ≤256 chars, value ≤512 KB, TTL 1 s–7 days, getMany ≤100 keys. Error `FN_CACHE_INVALID`.

### Messaging
- `ctx.queue.add(functionId, payload?, { delaySeconds?, idempotencyKey? })` — background job, **at-least-once**, 5 retries w/ backoff, then Failed in Events (kept 7 days, re-runnable). Payload ≤256 KB, delay ≤30 days, key dedupes 24 h. Targets any function of the app, no setting needed.
- `ctx.schedule.runAt(time, functionId, payload?, { idempotencyKey? })` — one-shot, ≤30 days ahead. Repeating schedules are "planned" (not yet released in this staging build).
- `ctx.channels.publish(channel, msg)` / `subscribe(channel, listener)` — fire-and-forget pub/sub; channel `[A-Za-z0-9_.:-]` ≤128 chars, msg ≤64 KB, ≤1000 channels/instance.
- `ctx.send.workflow.<action>(data)` / `ctx.send.function.<functionId>(data)` → `{ eventId }`.
  - Workflow actions must be **declared in `.blocks/actions.json`** (`[{ name, label?, payload }]`); a deploy registers the Blocks action `fn.<name>` as a workflow trigger; deploy **stops** if it removes an action a published workflow uses; wrong name/field = type error.
  - `ctx.send.function` targets any function of the app, no setting.
  - Limits: data ≤64 KB, ≤100 sends/run, 20 sends/s per project, depth 5, refused send throws (`FN_SEND_INVALID`, `FN_SEND_LIMIT`).
  - Choose: workflow = business process w/ steps/approvals; `ctx.send.function` = own code async; `ctx.queue.add` = retried job w/ delay/idempotency.
- `ctx.notify(request)` — Blocks notification: create config first (Secrets & Configs → Notification → Add). Fields: `name, namedUserIds? (≤500), organizationId?, payload? (≤256 KB), subscriptionFilters? [{context?, actionName?, value?}], responseKey?, responseValue?` → `{ accepted, reason?: 'disabled' }`. Own configs only (built-in refused); 50/s per instance. Errors: `FN_NOTIFY_INVALID/UNKNOWN/BUILT_IN/LIMIT/UNAVAILABLE`.
- `ctx.websocket` (only on WebSocket-trigger runs, else null): `id, send(data), close(code?, reason?), subscribe(channel), unsubscribe(channel)`. Text ≤64 KB, 20 msg/s, ≤20 channels/socket. Event types: `open | message | close` (`FnWebSocketEvent`).

### Platform
- `ctx.blocks` — ready `@seliseblocks/client` (`iam, data, mail, notifier, logic, mfa, localization, http, auth, config`), calls **as ctx.token's user**; `ctx.blocks.baseUrl` for wiring another client instance (`createBlocksClient({ apiUrl, xBlocksKey: ctx.tenantId, accessToken: ctx.token })`). Token only ever sent to this address. Errors `FN_BLOCKS_UNAVAILABLE/INVALID`, `FN_NO_TOKEN`.
- `fetch` — the **only** outbound HTTP path. `http/https/http2/net/tls/dgram/dns/child_process/worker_threads/cluster/vm/inspector` are refused at lint. Libraries need fetch mode (axios: `adapter: "fetch"`). Raw connections (AMQP, SMTP, Redis/Mongo/SQL drivers, MQTT) fail at runtime → use the service's HTTP API. Body ≤100 MB each way, whole call ≤5 min. Errors `FN_FETCH_INVALID/BLOCKED/TOO_LARGE/FAILED`, `FN_FETCH_LOOP`.

### Helpers
- `ctx.log.debug|info|warn|error(msg, data?)` — msg ≤2048 chars, data ≤4 KB JSON, 20 lines/s; secret-looking values auto-hidden; `debug` only reaches instance log, not the Logs panel.
- `ctx.state` — per-run scratch shared with middleware.

### Middleware (`FnMiddleware`)
- `before(input, ctx, next)` — in order; `next()` to continue, return w/o next = answer now; `next(newInput)` mutates input; call at most once; 5 s/hook → `FN_MIDDLEWARE_TIMEOUT` (504).
- `after(result, input, ctx)` — reverse order, HTTP only; return new result to replace.
- `error(error, input, ctx)` — on throw; return a value to recover, else standard error answer.

## Triggers (per-function Settings)

Turn on one or more:
- **Web address (HTTP)** — path under `…/api/fn`, editable tail; params `:id`, optional `:id?`; methods GET/POST/PUT/PATCH/DELETE.
- **Who can call it** — `Public` (anyone, no token) / `Signed-in` / `Restricted` (roles/permissions).
- **When something happens** — Blocks action trigger (event = first arg; untrusted).
- **On a schedule** — cron `minute hour day month weekday`; **"Planned"** — not yet released in staging.
- Background jobs (`ctx.queue.add`, `ctx.send.function`) need **no** setting.
- Other settings tabs: Web address, Middleware, Uses, Limits, Pause.

## Limits & plan (Free, this staging project)

| Area | Value |
|---|---|
| Instance | 0.25 CPU / 384 MB; Free = 0–1 instance; sleeps after 30 min idle (4xx keeps nothing warm; wake on next call/job) |
| HTTP call time | **120 s** |
| Background job time | **30 min**, then fail → retry up to 5× |
| Request body | 1 MB default, ≤10 MB per function (413 `FN_BODY_TOO_LARGE`) |
| Middleware hook | 5 s |
| ctx.db | query 5 s; find ≤1000; 20 indexes/collection; 200 collections; call ≤1 MB, answer ≤900 KB |
| Call rate | 500/s per instance (burst 1000) |
| History | single runs 7 days; daily summary 365 days; deploy reports: live + previous + last 10; 20 builds/hour; Playground saved requests ≤200 |
| ctx.db storage | 512 MB quota (16 MB used) |
| Cache TTL | 1 s–7 days |

Who-can-call rules apply to **web calls only**, not background runs.

## Examples catalog (10, one-click add)

| Example | File added | Start | Access | Needs |
|---|---|---|---|---|
| REST API with validation | `functions/orders-api.ts` | GET/POST `/orders` | Signed-in | `orders` collection |
| Webhook with signature check | `functions/stripe-webhook.ts` | POST `/webhooks/payments` | **Public** | secret `WEBHOOK_SECRET` (HMAC-sha256, `timingSafeEqual`) |
| Daily report on a schedule | `functions/daily-report.ts` | Schedule 06:00 UTC | Signed-in | `orders`, `reports` |
| React to a Blocks action | `functions/on-user-signup.ts` | Blocks action | Signed-in | `welcome` |
| Background job with queue | `functions/send-mail-job.ts` | none (queue target) | Signed-in | `orders` |
| Rate limit with cache | `functions/limited-search.ts` | GET `/search` | Public | `products` |
| Live updates with WebSocket | `functions/chat-room.ts` | GET `/chat/:room` (WS) | Signed-in | `ctx.websocket` + `ctx.channels` |
| Sign-in check middleware | `middleware/require-sign-in.ts` | before-hook | — | tag functions `secured` |
| Call a Blocks API | `functions/who-am-i.ts` | GET `/me` | Signed-in | `ctx.blocks.iam.me()` |
| Store data with ctx.db + transaction | `functions/transfer-stock.ts` | POST `/stock/transfer` | Signed-in | `stock` |

Key idioms from the examples: manual validation with `ctx.throwError(400, CODE, msg, fix)`; idempotent queue jobs via `idempotencyKey`; `ctx.cache.increment` for rate limiting + `retry-after` header; inside `transaction` use **only `tx`**; WS handler branches on `event.type` (`open` → `ctx.websocket!.subscribe(channel)`, `message` → `ctx.channels.publish`).

## Error-code vocabulary (platform-thrown)

`FN_INVALID_INPUT, FN_ERROR, FN_NO_TOKEN, FN_BAD_TOKEN, FN_WRONG_TENANT, FN_BODY_TOO_LARGE, FN_ROUTE_NOT_FOUND, FN_SECRET_NOT_FOUND, FN_SECRET_INVALID, FN_DB_* (INVALID/FORBIDDEN/SYSTEM_COLLECTION/UNAVAILABLE/TOO_LARGE/TX_EXPIRED/DUPLICATE_KEY), FN_CACHE_INVALID, FN_QUEUE_INVALID, FN_SEND_INVALID, FN_SEND_LIMIT, FN_NOTIFY_* (INVALID/UNKNOWN/BUILT_IN/LIMIT/UNAVAILABLE), FN_CHANNELS_INVALID, FN_BLOCKS_UNAVAILABLE, FN_BLOCKS_INVALID, FN_FETCH_INVALID/BLOCKED/TOO_LARGE/FAILED, FN_FETCH_LOOP, FN_MIDDLEWARE_TIMEOUT (504)`.

## IDE surfaces

- **Views**: Files, Search, Changes, Runs, Events, Logs, Problems, Guide, Settings.
- **Changes**: describe changes → *Save version* (no deploy) / arrow → *Save version and deploy*; version list with descriptions; file history.
- **Runs**: all/failed/live filter; run → Details, Show in code, Open in Playground; kept 7 days.
- **Settings**: per-function (Trigger etc.) and project-level (Config & secrets — read via `ctx.config`; Secrets — via `ctx.secrets.get`; Packages; Limits & plan).
- **Guide**: searchable; Get started checklist (5 steps, markable done); ctx reference with per-entry *Insert at cursor*; 10 examples with *Use this example* (adds files) and read-only Preview (Code + Settings file).
- Status bar: Live version, Saved/dirty, "Editor checks out of date" banner (stale checks — reload fixes; deploy still re-checks), problems count, theme.
- Playground: send sample request, see answer + log lines.
