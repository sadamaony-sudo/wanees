# Wanees server

The backend that lets Wanees work without anyone pasting an API key: email + password accounts,
the Gemini key kept server-side, web search, image generation and voice behind per-user daily caps.

**Stack:** Cloudflare Workers + D1 (SQLite). Both are free plans and neither needs a credit card.
**No dependencies.** `src/worker.js` is one ES module with no imports, so it can be pasted straight
into the Cloudflare dashboard editor or deployed with Wrangler from the same file.

Arabic, step-by-step, non-developer guide: [`../docs/النشر-خطوة-بخطوة.md`](../docs/النشر-خطوة-بخطوة.md)

---

## Endpoints

| Method | Path | Auth | What it does |
| --- | --- | --- | --- |
| GET | `/` `/api/health` | – | liveness + `ready`, `missing[]`, search/TTS state |
| POST | `/api/auth/signup` | – | `{email,password}` → `{token,user,caps,usage}` |
| POST | `/api/auth/login` | – | same shape; rate limited per email |
| POST | `/api/auth/logout` | Bearer | revokes the session (`jti`) |
| GET | `/api/me` | Bearer | `{user,usage,caps}` for today |
| POST | `/api/chat` | Bearer | `{messages,maxTokens,vision,search}` → SSE in OpenAI `chat.completion.chunk` shape |
| POST | `/api/search` | Bearer | `{query}` → `{provider,answer,results[]}` |
| POST | `/api/image` | Bearer | `{prompt}` → `{image:"data:image/png;base64,…"}` |
| POST | `/api/tts` | Bearer | `{text}` → `audio/wav` (needs `TTS_ENABLED=1`) |
| POST | `/api/voice` | Bearer | multipart `audio` → `{text}` (Groq Whisper, Arabic) |

`/api/chat` streams the upstream Gemini SSE body through unchanged, so the PWA's existing parser
works as-is. When the latest user message looks like it needs fresh information (or `search:true`
is sent), the worker runs one search first and appends the results as a system message. Response
headers `X-Search-Used`, `X-Chat-Used`, `X-Chat-Cap` report what happened.

## Auth

- Password: PBKDF2-SHA256, per-user 16-byte salt, optional `PEPPER` secret, iterations from
  `PBKDF2_ITERATIONS`. Default **25 000** because the Workers **free** plan allows 10 ms CPU per
  request; 25 000 measured at ~3 ms locally. On the paid plan raise it to 210 000.
- Session: HMAC-SHA256 JWT (`JWT_SECRET`), 30 days, `jti` stored in `sessions` so logout and
  revocation actually work.
- Brute force: 8 login attempts per email / 15 min, 10 signups per IP / hour (D1 `rate_limits`).

## Cost guards

Every billable call goes through one atomic counter (`usage_daily` + `usage_global`, one SQL
statement with a conditional `ON CONFLICT … DO UPDATE … WHERE counter < cap RETURNING`), so two
parallel requests cannot both slip under the cap. Caps come from env and are per user per day
plus one global daily ceiling. Defaults: chat 120, search 40, image 3, tts 60, voice 60, global 3000.

## Files

```
server/
├── src/worker.js      the whole server, one file, no imports
├── schema.sql         D1 tables (safe to run more than once)
├── wrangler.toml      bindings + non-secret vars
├── .dev.vars.example  local secrets template (copy to .dev.vars, never commit)
└── test/
    ├── unit.test.mjs     crypto/JWT/WAV/search-heuristics (node --test)
    ├── client.test.mjs   the PWA in jsdom: server mode, sign-up, chat routing, key mode still works
    ├── e2e.mjs           real `wrangler dev` + local D1 + a mock upstream: 29 HTTP assertions
    ├── mock-upstream.mjs fake Gemini/Groq/Tavily for offline tests
    └── shots.mjs         UI screenshots of the auth and settings screens
```

## Local development

```bash
npm install
cp .dev.vars.example .dev.vars      # fill in test values
npm run db:init:local               # create the local D1 schema
npm run dev                         # http://127.0.0.1:8788
```

## Tests

```bash
npm test          # 13 unit tests (crypto, JWT, caps helpers, search heuristics)
npm run test:e2e  # 29 assertions against wrangler dev + local D1, no real keys used
node --test test/client.test.mjs   # 5 tests of the app UI in jsdom
node test/shots.mjs                # screenshots to /tmp/shot-*.png
```

The e2e run points `GEMINI_API_BASE`, `SEARCH_API_BASE` and `GROQ_API_BASE` at
`test/mock-upstream.mjs`, so nothing leaves the machine and no real key is needed.

## Deploy

```bash
wrangler login
wrangler d1 create wanees            # copy database_id into wrangler.toml
wrangler d1 execute wanees --remote --file schema.sql
wrangler secret put JWT_SECRET
wrangler secret put GEMINI_API_KEY
wrangler secret put SEARCH_API_KEY   # optional
wrangler secret put GROQ_API_KEY     # optional, voice
wrangler deploy
```

Then set the client's backend URL (app → Settings → السيرفر, or `assets/config.js`).

## Notes and limits

- The Gemini **free** tier is small (third-party measurements in Sep 2026: ~20 requests/day per
  model; Google no longer publishes the numbers). One free key cannot serve real users — enable
  billing on the same key before launch. Workers and D1 stay free at this scale.
- Image generation (`gemini-nano-banana-3`, ~$0.0336 per 1K image) and Gemini TTS are paid-tier
  features. The worker returns a clear `image_needs_paid_key` error instead of failing silently.
- Messages are not stored on the server. Chat history stays in the browser's IndexedDB; the server
  only holds accounts, sessions and counters.
- Search providers supported: `tavily` (1 000 credits/month free, no card), `serper` (2 500 one-off
  free queries, no card), `brave` (needs a card now), or `off`.
