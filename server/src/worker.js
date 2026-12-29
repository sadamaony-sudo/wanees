/* ============================================================
 Wanees · السيرفر (Cloudflare Worker + D1)
 ------------------------------------------------------------
 المفتاح بيقعد هنا جوه السيرفر، والمستخدم مش بيشوفه خالص.

 المسارات:
 GET / فحص إن السيرفر شغال
 POST /api/auth/signup { email, password } -> { token, user }
 POST /api/auth/login { email, password } -> { token, user }
 POST /api/auth/logout (Bearer) يلغي الجلسة
 GET /api/me (Bearer) -> { user, usage, caps }
 POST /api/chat (Bearer) { messages, maxTokens, vision, search } -> SSE
 POST /api/search (Bearer) { query } -> { results, answer }
 POST /api/image (Bearer) { prompt } -> { image: dataURL }
 POST /api/tts (Bearer) { text } -> audio/wav
 POST /api/voice (Bearer, multipart audio) -> { text }

 كل المفاتيح أسرار (wrangler secret put)، ومفيش أي سر في الكود.
 ملف واحد بدون أي مكتبات: يشتغل من wrangler ومن داشبورد كلاودفلير زي ما هو.
 ============================================================ */

const VERSION = "1.0.0";
const enc = new TextEncoder();

const DEFAULTS = {
 ALLOWED_ORIGIN: "https://sadamaony-sudo.github.io",
 APP_TZ: "Africa/Cairo",
 GEMINI_API_BASE: "https://generativelanguage.googleapis.com/v1beta",
 GEMINI_MODEL: "gemini-3.5-flash-lite",
 GEMINI_VISION_MODEL: "gemini-3.5-flash-lite",
 GEMINI_IMAGE_MODEL: "gemini-nano-banana-3",
 GEMINI_TTS_MODEL: "gemini-3.8-flash-lite-tts",
 TTS_VOICE: "Kore",
 TTS_ENABLED: "0",
 GROQ_API_BASE: "https://api.groq.com/openai/v1",
 GROQ_STT_MODEL: "whisper-large-v3",
 SEARCH_PROVIDER: "tavily", // tavily | serper | brave | off
 SEARCH_MODE: "auto", // auto | always | off
 SEARCH_API_BASE: "",
 CAP_CHAT_DAILY: "120",
 CAP_SEARCH_DAILY: "40",
 CAP_IMAGE_DAILY: "3",
 CAP_TTS_DAILY: "60",
 CAP_VOICE_DAILY: "60",
 CAP_GLOBAL_DAILY: "3000",
 PBKDF2_ITERATIONS: "25000",
 JWT_TTL_DAYS: "30",
 MAX_USERS: "200"
};

function cfg(env, key) {
 const v = env && env[key];
 return (v === undefined || v === null || v === "") ? DEFAULTS[key] : v;
}
function num(env, key) {
 const n = parseInt(cfg(env, key), 10);
 return isFinite(n) && n > 0 ? n : parseInt(DEFAULTS[key], 10);
}

/* ---------------- ردود و CORS ---------------- */

function allowedOrigins(env) {
 return String(cfg(env, "ALLOWED_ORIGIN")).split(",").map(function (s) { return s.trim(); }).filter(Boolean);
}

function corsHeaders(request, env) {
 const origin = request.headers.get("Origin") || "";
 const h = {
 "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
 "Access-Control-Allow-Headers": "Authorization,Content-Type",
 "Access-Control-Max-Age": "86400",
 "Vary": "Origin"
 };
 if (origin && allowedOrigins(env).indexOf(origin) >= 0) {
 h["Access-Control-Allow-Origin"] = origin;
 } else if (!origin) {
 // مش من متصفح (curl / اختبارات): مفيش Origin يعني مفيش CORS محتاجينه
 }
 return h;
}

function withCors(res, cors) {
 const headers = new Headers(res.headers);
 Object.keys(cors).forEach(function (k) { headers.set(k, cors[k]); });
 return new Response(res.body, { status: res.status, headers: headers });
}

function json(obj, status, extra) {
 const headers = Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, extra || {});
 return new Response(JSON.stringify(obj), { status: status || 200, headers: headers });
}

function fail(status, code, extra) {
 return json(Object.assign({ error: code }, extra || {}), status);
}

function httpError(status, code) {
 const e = new Error(code);
 e.status = status;
 e.code = code;
 return e;
}

/* ---------------- أدوات تشفير ---------------- */

function toHex(buf) {
 return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
}
function fromHex(hex) {
 const out = new Uint8Array(hex.length / 2);
 for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
 return out;
}
function b64url(bytes) {
 let s = "";
 const arr = new Uint8Array(bytes);
 for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
 return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(str) {
 const s = str.replace(/-/g, "+").replace(/_/g, "/");
 const pad = s + "===".slice((s.length + 3) % 4);
 const bin = atob(pad);
 const out = new Uint8Array(bin.length);
 for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
 return out;
}
function b64encode(bytes) {
 let s = "";
 const arr = new Uint8Array(bytes);
 const CH = 0x8000;
 for (let i = 0; i < arr.length; i += CH) s += String.fromCharCode.apply(null, arr.subarray(i, i + CH));
 return btoa(s);
}
function b64decode(str) {
 const bin = atob(str);
 const out = new Uint8Array(bin.length);
 for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
 return out;
}

function randomId(len) {
 const bytes = crypto.getRandomValues(new Uint8Array(len || 16));
 return b64url(bytes).replace(/[-_]/g, "").slice(0, len || 16);
}

async function sha256Hex(text) {
 return toHex(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

async function hashPassword(password, saltHex, iterations, pepper) {
 const salt = fromHex(saltHex);
 const key = await crypto.subtle.importKey("raw", enc.encode(password + (pepper || "")), "PBKDF2", false, ["deriveBits"]);
 const bits = await crypto.subtle.deriveBits(
 { name: "PBKDF2", salt: salt, iterations: iterations, hash: "SHA-256" },
 key, 256
 );
 return toHex(bits);
}

async function hmacKey(secret) {
 return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function signJWT(payload, secret) {
 const header = b64url(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
 const body = b64url(enc.encode(JSON.stringify(payload)));
 const data = header + "." + body;
 const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(data));
 return data + "." + b64url(sig);
}

async function verifyJWT(token, secret) {
 if (!token || typeof token !== "string") throw httpError(401, "bad_token");
 const parts = token.split(".");
 if (parts.length !== 3) throw httpError(401, "bad_token");
 const data = parts[0] + "." + parts[1];
 let ok = false;
 try {
 ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), b64urlDecode(parts[2]), enc.encode(data));
 } catch (e) {
 ok = false;
 }
 if (!ok) throw httpError(401, "bad_token");
 let payload;
 try {
 payload = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
 } catch (e) {
 throw httpError(401, "bad_token");
 }
 if (!payload || !payload.sub || !payload.jti) throw httpError(401, "bad_token");
 if (payload.exp && Date.now() > payload.exp * 1000) throw httpError(401, "expired_token");
 return payload;
}

/* ---------------- التاريخ بتوقيت التطبيق ---------------- */

function dayKey(env) {
 const tz = cfg(env, "APP_TZ");
 try {
 return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
 } catch (e) {
 return new Date().toISOString().slice(0, 10);
 }
}

/* ---------------- قاعدة البيانات ---------------- */

async function getUserByEmail(env, email) {
 return env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
}

async function countUsers(env) {
 const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
 return row ? row.n : 0;
}

async function createUser(env, email, password) {
 const iterations = num(env, "PBKDF2_ITERATIONS");
 const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
 const hash = await hashPassword(password, salt, iterations, env.PEPPER || "");
 const id = "u_" + randomId(20);
 await env.DB.prepare(
 "INSERT INTO users (id, email, pw_hash, pw_salt, pw_iter, created_at) VALUES (?, ?, ?, ?, ?, ?)"
 ).bind(id, email, hash, salt, iterations, Date.now()).run();
 return { id: id, email: email };
}

async function createSession(env, user, userAgent) {
 const ttlDays = num(env, "JWT_TTL_DAYS");
 const now = Date.now();
 const exp = now + ttlDays * 24 * 3600 * 1000;
 const jti = "s_" + randomId(20);
 await env.DB.prepare(
 "INSERT INTO sessions (id, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)"
 ).bind(jti, user.id, now, exp, String(userAgent || "").slice(0, 200)).run();
 const token = await signJWT(
 { sub: user.id, jti: jti, email: user.email, iat: Math.floor(now / 1000), exp: Math.floor(exp / 1000) },
 env.JWT_SECRET
 );
 return { token: token, expires_at: exp };
}

async function requireUser(request, env) {
 const auth = request.headers.get("Authorization") || "";
 if (auth.indexOf("Bearer ") !== 0) throw httpError(401, "missing_token");
 const claims = await verifyJWT(auth.slice(7).trim(), env.JWT_SECRET);
 const row = await env.DB.prepare(
 "SELECT s.id AS sid, s.expires_at, u.id, u.email, u.created_at, u.disabled " +
 "FROM sessions s JOIN users u ON u.id = s.user_id " +
 "WHERE s.id = ? AND s.revoked = 0 AND s.expires_at > ?"
 ).bind(claims.jti, Date.now()).first();
 if (!row) throw httpError(401, "session_ended");
 if (row.disabled) throw httpError(403, "account_disabled");
 return { id: row.id, email: row.email, created_at: row.created_at, sid: row.sid };
}

/* ---------------- العدّادات ---------------- */

const COUNTERS = ["chat", "search", "image", "tts", "voice"];

function capFor(env, field) {
 const map = {
 chat: "CAP_CHAT_DAILY", search: "CAP_SEARCH_DAILY", image: "CAP_IMAGE_DAILY",
 tts: "CAP_TTS_DAILY", voice: "CAP_VOICE_DAILY"
 };
 return num(env, map[field]);
}

/* بزود العدّاد مرة واحدة بس لو لسه تحت السقف — كله في استعلام واحد آمن */
async function bumpUsage(env, userId, field) {
 if (COUNTERS.indexOf(field) < 0) throw new Error("bad counter");
 const day = dayKey(env);
 const cap = capFor(env, field);
 const globalCap = num(env, "CAP_GLOBAL_DAILY");

 const row = await env.DB.prepare(
 "INSERT INTO usage_daily (user_id, day, " + field + ") VALUES (?, ?, 1) " +
 "ON CONFLICT(user_id, day) DO UPDATE SET " + field + " = " + field + " + 1 WHERE " + field + " < ? " +
 "RETURNING " + field
 ).bind(userId, day, cap).first();

 if (!row) return { ok: false, reason: "user_cap", cap: cap, field: field };

 const g = await env.DB.prepare(
 "INSERT INTO usage_global (day, total) VALUES (?, 1) " +
 "ON CONFLICT(day) DO UPDATE SET total = total + 1 WHERE total < ? RETURNING total"
 ).bind(day, globalCap).first();

 if (!g) {
 await env.DB.prepare("UPDATE usage_daily SET " + field + " = " + field + " - 1 WHERE user_id = ? AND day = ?")
 .bind(userId, day).run();
 return { ok: false, reason: "global_cap", cap: globalCap, field: field };
 }
 return { ok: true, used: row[field], cap: cap };
}

async function usageToday(env, userId) {
 const row = await env.DB.prepare("SELECT * FROM usage_daily WHERE user_id = ? AND day = ?")
 .bind(userId, dayKey(env)).first();
 return {
 day: dayKey(env),
 chat: row ? row.chat : 0,
 search: row ? row.search : 0,
 image: row ? row.image : 0,
 tts: row ? row.tts : 0,
 voice: row ? row.voice : 0
 };
}

function capsSummary(env) {
 return {
 chat: capFor(env, "chat"),
 search: capFor(env, "search"),
 image: capFor(env, "image"),
 tts: capFor(env, "tts"),
 voice: capFor(env, "voice"),
 global: num(env, "CAP_GLOBAL_DAILY")
 };
}

/* تحديد المعدل: نافذة ثابتة */
async function rateLimit(env, key, limit, windowMs) {
 const now = Date.now();
 const row = await env.DB.prepare("SELECT * FROM rate_limits WHERE key = ?").bind(key).first();
 if (!row || now - row.window_start > windowMs) {
 await env.DB.prepare(
 "INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1) " +
 "ON CONFLICT(key) DO UPDATE SET window_start = ?, count = 1"
 ).bind(key, now, now).run();
 return { ok: true, count: 1 };
 }
 if (row.count >= limit) return { ok: false, count: row.count, retry_after: Math.ceil((row.window_start + windowMs - now) / 1000) };
 await env.DB.prepare("UPDATE rate_limits SET count = count + 1 WHERE key = ?").bind(key).run();
 return { ok: true, count: row.count + 1 };
}

async function logEvent(env, kind, userId, detail) {
 try {
 await env.DB.prepare("INSERT INTO events (ts, user_id, kind, detail) VALUES (?, ?, ?, ?)")
 .bind(Date.now(), userId || null, kind, String(detail || "").slice(0, 300)).run();
 } catch (e) { /* السجل مش حرج */ }
}

/* ---------------- الحسابات ---------------- */

function cleanEmail(v) {
 const e = String(v || "").trim().toLowerCase();
 if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) || e.length > 190) throw httpError(400, "bad_email");
 return e;
}

function cleanPassword(v) {
 const p = String(v || "");
 if (p.length < 8) throw httpError(400, "weak_password");
 if (p.length > 200) throw httpError(400, "long_password");
 return p;
}

async function handleSignup(request, env, cors) {
 const ip = request.headers.get("CF-Connecting-IP") || "unknown";
 const rl = await rateLimit(env, "signup:" + ip, 10, 60 * 60 * 1000);
 if (!rl.ok) return withCors(fail(429, "too_many_attempts", { retry_after: rl.retry_after }), cors);

 const body = await request.json().catch(function () { return null; });
 if (!body) return withCors(fail(400, "bad_json"), cors);
 const email = cleanEmail(body.email);
 const password = cleanPassword(body.password);

 if (await getUserByEmail(env, email)) return withCors(fail(409, "email_taken"), cors);
 const maxUsers = num(env, "MAX_USERS");
 if ((await countUsers(env)) >= maxUsers) return withCors(fail(403, "signups_closed"), cors);

 let user;
 try {
 user = await createUser(env, email, password);
 } catch (e) {
 if (String(e && e.message).indexOf("UNIQUE") >= 0) return withCors(fail(409, "email_taken"), cors);
 throw e;
 }
 const session = await createSession(env, user, request.headers.get("User-Agent"));
 await logEvent(env, "signup", user.id, email);
 return withCors(json({
 token: session.token,
 expires_at: session.expires_at,
 user: { id: user.id, email: user.email },
 caps: capsSummary(env),
 usage: await usageToday(env, user.id)
 }), cors);
}

async function handleLogin(request, env, cors) {
 const body = await request.json().catch(function () { return null; });
 if (!body) return withCors(fail(400, "bad_json"), cors);
 const email = String(body.email || "").trim().toLowerCase();
 const password = String(body.password || "");
 if (!email || !password) return withCors(fail(400, "missing_fields"), cors);

 const rlEmail = await rateLimit(env, "login:" + email, 8, 15 * 60 * 1000);
 if (!rlEmail.ok) return withCors(fail(429, "too_many_attempts", { retry_after: rlEmail.retry_after }), cors);

 const user = await getUserByEmail(env, email);
 // نفس الرد سواء الإيميل مش موجود أو الباسورد غلط
 if (!user) return withCors(fail(401, "bad_credentials"), cors);
 if (user.disabled) return withCors(fail(403, "account_disabled"), cors);

 const hash = await hashPassword(password, user.pw_salt, user.pw_iter, env.PEPPER || "");
 if (hash !== user.pw_hash) return withCors(fail(401, "bad_credentials"), cors);

 // لو زوّدنا عدد اللفات بعدين، بنحدّث الهاش وقت الدخول
 const iterations = num(env, "PBKDF2_ITERATIONS");
 if (user.pw_iter !== iterations) {
 const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
 const fresh = await hashPassword(password, salt, iterations, env.PEPPER || "");
 await env.DB.prepare("UPDATE users SET pw_hash = ?, pw_salt = ?, pw_iter = ? WHERE id = ?")
 .bind(fresh, salt, iterations, user.id).run();
 }
 await env.DB.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").bind(Date.now(), user.id).run();

 const session = await createSession(env, user, request.headers.get("User-Agent"));
 await logEvent(env, "login", user.id, email);
 return withCors(json({
 token: session.token,
 expires_at: session.expires_at,
 user: { id: user.id, email: user.email },
 caps: capsSummary(env),
 usage: await usageToday(env, user.id)
 }), cors);
}

async function handleLogout(request, env, cors) {
 const auth = request.headers.get("Authorization") || "";
 if (auth.indexOf("Bearer ") === 0) {
 try {
 const claims = await verifyJWT(auth.slice(7).trim(), env.JWT_SECRET);
 await env.DB.prepare("UPDATE sessions SET revoked = 1 WHERE id = ?").bind(claims.jti).run();
 } catch (e) { /* توكن غلط: مفيش حاجة نلغيها */ }
 }
 return withCors(json({ ok: true }), cors);
}

async function handleMe(request, env, cors) {
 const user = await requireUser(request, env);
 return withCors(json({
 user: { id: user.id, email: user.email, created_at: user.created_at },
 usage: await usageToday(env, user.id),
 caps: capsSummary(env)
 }), cors);
}

/* ---------------- البحث في النت ---------------- */

function searchNeeded(text, env) {
 const mode = cfg(env, "SEARCH_MODE");
 if (mode === "off") return false;
 if (mode === "always") return true;
 const t = String(text || "");
 if (!t.trim()) return false;
 if (/https?:\/\/\S+/i.test(t)) return true;
 return /(اليوم|النهارده|النهاردة|دلوقتي|دلوقت|حالياً|حاليا|آخر أخبار|اخبار|أخبار|خبر|سعر|أسعار|اسعار|بكام|كام بقي|نتيجة|مباراة|ماتش|طقس|الجو|إمتى|امتى|مين .{0,20}(دلوقتي|اللي)|أحدث|احدث|جديد في|2026|2027|latest|news|price|prices|weather|today|now|who is|score|release|released)/i.test(t);
}

async function runSearch(env, query) {
 const provider = cfg(env, "SEARCH_PROVIDER");
 const key = env.SEARCH_API_KEY;
 if (provider === "off") throw httpError(501, "search_disabled");
 if (!key) throw httpError(501, "search_not_configured");

 if (provider === "tavily") {
 const base = cfg(env, "SEARCH_API_BASE") || "https://api.tavily.com";
 const res = await fetch(base + "/search", {
 method: "POST",
 headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
 body: JSON.stringify({ api_key: key, query: query, max_results: 5, search_depth: "basic", include_answer: true })
 });
 if (!res.ok) throw httpError(502, "search_failed");
 const j = await res.json();
 return {
 provider: "tavily",
 answer: j.answer || "",
 results: (j.results || []).map(function (r) {
 return { title: r.title || "", url: r.url || "", content: String(r.content || "").slice(0, 900) };
 })
 };
 }

 if (provider === "serper") {
 const base = cfg(env, "SEARCH_API_BASE") || "https://google.serper.dev";
 const res = await fetch(base + "/search", {
 method: "POST",
 headers: { "Content-Type": "application/json", "X-API-KEY": key },
 body: JSON.stringify({ q: query, num: 5 })
 });
 if (!res.ok) throw httpError(502, "search_failed");
 const j = await res.json();
 return {
 provider: "serper",
 answer: j.answerBox && (j.answerBox.answer || j.answerBox.snippet) || "",
 results: (j.organic || []).slice(0, 5).map(function (r) {
 return { title: r.title || "", url: r.link || "", content: String(r.snippet || "").slice(0, 900) };
 })
 };
 }

 if (provider === "brave") {
 const base = cfg(env, "SEARCH_API_BASE") || "https://api.search.brave.com";
 const res = await fetch(base + "/res/v1/web/search?count=5&q=" + encodeURIComponent(query), {
 headers: { "Accept": "application/json", "X-Subscription-Token": key }
 });
 if (!res.ok) throw httpError(502, "search_failed");
 const j = await res.json();
 const items = (j.web && j.web.results) || [];
 return {
 provider: "brave",
 answer: "",
 results: items.slice(0, 5).map(function (r) {
 return { title: r.title || "", url: r.url || "", content: String(r.description || "").slice(0, 900) };
 })
 };
 }

 throw httpError(501, "search_disabled");
}

function searchBlock(search) {
 const lines = ["نتايج بحث حديثة من الإنترنت (اتجابت دلوقتي، النهارده). استخدمها كأساس في الرد:"];
 if (search.answer) lines.push("خلاصة: " + search.answer);
 search.results.forEach(function (r, i) {
 lines.push((i + 1) + ") " + r.title + " — " + r.url + "\n " + r.content);
 });
 lines.push("لو النتيجة دي بتقول حاجة غير اللي انت فاكره، خد باللي في النتيجة. ومتخترعش أرقام أو تواريخ مش موجودة فيها.");
 return lines.join("\n");
}

/* ---------------- جيميني: شات ---------------- */

function geminiChatUrl(env) {
 return (cfg(env, "GEMINI_API_BASE")).replace(/\/$/, "") + "/openai/chat/completions";
}

async function handleChat(request, env, cors, ctx) {
 const user = await requireUser(request, env);
 const bump = await bumpUsage(env, user.id, "chat");
 if (!bump.ok) {
 return withCors(fail(429, bump.reason === "global_cap" ? "global_cap" : "daily_cap",
 { cap: bump.cap, field: "chat" }), cors);
 }

 const body = await request.json().catch(function () { return null; });
 if (!body || !Array.isArray(body.messages) || !body.messages.length) {
 return withCors(fail(400, "bad_messages"), cors);
 }
 if (body.messages.length > 60) return withCors(fail(400, "too_many_messages"), cors);

 // المحادثة: لو العميل بعت conversationId بنسجّل الرسايل، ولو مش موجود بنعمله
 let conv = null;
 const wantConv = body.conversationId || body.conversation_id || null;
 if (wantConv) {
 const cid = String(wantConv).slice(0, 64);
 conv = await getConversation(env, user.id, cid);
 if (!conv) {
 const firstUser = (body.messages.find(function (m) { return m.role === "user"; }) || {}).content;
 conv = await createConversation(env, user.id, body.title || firstUser || "", cid);
 }
 }

 const messages = body.messages.map(function (m) {
 return { role: m.role === "assistant" ? "assistant" : (m.role === "system" ? "system" : "user"), content: m.content };
 });

 if (conv) {
 const lastUser = (function () {
 for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === "user") return messages[i];
 return null;
 })();
 if (lastUser) {
 const c = typeof lastUser.content === "string" ? lastUser.content : JSON.stringify(lastUser.content);
 await appendMessage(env, conv.id, user.id, "user", c);
 }
 }

 // بحث في النت لو الرسالة محتاجة معلومات حديثة
 let searchUsed = null;
 const lastUser = (function () {
 for (let i = messages.length - 1; i >= 0; i--) {
 if (messages[i].role === "user") {
 if (typeof messages[i].content === "string") return messages[i].content;
 const part = (messages[i].content || []).find(function (c) { return c && c.type === "text"; });
 return part ? part.text : "";
 }
 }
 return "";
 })();
 const wantsSearch = body.search === true || searchNeeded(lastUser, env);
 if (wantsSearch && cfg(env, "SEARCH_PROVIDER") !== "off" && env.SEARCH_API_KEY) {
 const sBump = await bumpUsage(env, user.id, "search");
 if (sBump.ok) {
 try {
 searchUsed = await runSearch(env, String(lastUser).slice(0, 400));
 if (searchUsed.results.length) {
 messages.push({ role: "system", content: searchBlock(searchUsed) });
 }
 } catch (e) {
 searchUsed = null; // البحث فشل: بنكمل من غير نتايج، مش بنوقف الرد
 }
 }
 }

 const payload = {
 model: body.vision ? cfg(env, "GEMINI_VISION_MODEL") : cfg(env, "GEMINI_MODEL"),
 messages: messages,
 temperature: typeof body.temperature === "number" ? body.temperature : 0.85,
 stream: body.stream !== false
 };
 if (body.maxTokens) payload.max_tokens = Math.min(parseInt(body.maxTokens, 10) || 800, 2048);

 const upstream = await fetch(geminiChatUrl(env), {
 method: "POST",
 headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY, "Authorization": "Bearer " + env.GEMINI_API_KEY },
 body: JSON.stringify(payload)
 });

 if (!upstream.ok) {
 const text = await upstream.text().catch(function () { return ""; });
 await logEvent(env, "gemini_error", user.id, upstream.status + " " + text.slice(0, 200));
 return withCors(json({ error: "upstream", status: upstream.status, detail: text.slice(0, 400) },
 upstream.status === 429 ? 429 : 502), cors);
 }

 if (payload.stream && upstream.body) {
 const headers = Object.assign({}, cors, {
 "Content-Type": "text/event-stream; charset=utf-8",
 "Cache-Control": "no-cache, no-transform",
 "Connection": "keep-alive",
 "X-Search-Used": searchUsed ? "1" : "0",
 "X-Search-Provider": searchUsed ? searchUsed.provider : "",
 "X-Chat-Used": String(bump.used || 1),
 "X-Chat-Cap": String(bump.cap)
 });
 if (conv) headers["X-Conversation-Id"] = conv.id;

 if (!conv) return new Response(upstream.body, { status: 200, headers: headers });

 // بنمرّر الستريم زي ما هو، وفي الآخر بنحفظ رد المساعد
 const decoder = new TextDecoder();
 let acc = "";
 const sink = new TransformStream({
 transform: function (chunk, controller) {
 try { acc += decoder.decode(chunk, { stream: true }); } catch (e) { /* ignore */ }
 controller.enqueue(chunk);
 },
 flush: async function () {
 try {
 acc += decoder.decode();
 const text = sseText(acc);
 if (text) await appendMessage(env, conv.id, user.id, "assistant", text);
 await touchConversation(env, conv.id);
 } catch (e) { /* الحفظ مش هيوقف الرد */ }
 }
 });
 return new Response(upstream.body.pipeThrough(sink), { status: 200, headers: headers });
 }

 const j = await upstream.json();
 if (conv) {
 try {
 const text = openAiText(j);
 if (text) await appendMessage(env, conv.id, user.id, "assistant", text);
 await touchConversation(env, conv.id);
 } catch (e) { /* ignore */ }
 }
 return withCors(json(j), cors, conv ? { "X-Conversation-Id": conv.id } : null);
}

/* ---------------- جيميني: أدوات Interactions ---------------- */

async function interactions(env, payload) {
 const url = (cfg(env, "GEMINI_API_BASE")).replace(/\/$/, "") + "/interactions";
 const res = await fetch(url, {
 method: "POST",
 headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
 body: JSON.stringify(payload)
 });
 const text = await res.text();
 if (!res.ok) {
 const err = new Error("upstream " + res.status);
 err.status = res.status;
 err.detail = text.slice(0, 400);
 throw err;
 }
 try { return JSON.parse(text); } catch (e) { throw new Error("bad upstream json"); }
}

/* بندور في رد Interactions على أي نص أو صورة أو صوت، بشكل يتحمل تغيّر الشكل */
function collectParts(obj) {
 const out = { texts: [], images: [], audios: [] };
 const seen = new Set();
 (function walk(node, depth) {
 if (!node || depth > 8 || typeof node !== "object" || seen.has(node)) return;
 seen.add(node);
 if (Array.isArray(node)) { node.forEach(function (n) { walk(n, depth + 1); }); return; }
 const mime = node.mime_type || node.mimeType || "";
 if (typeof node.data === "string" && node.data.length > 64) {
 if (/^image\//.test(mime)) out.images.push({ mime: mime, data: node.data });
 else if (/^audio\//.test(mime)) out.audios.push({ mime: mime, data: node.data });
 else if (!mime && node.type === "image") out.images.push({ mime: "image/png", data: node.data });
 }
 if (typeof node.text === "string" && node.text.trim()) out.texts.push(node.text);
 Object.keys(node).forEach(function (k) { walk(node[k], depth + 1); });
 })(obj, 0);
 return out;
}

async function handleImage(request, env, cors) {
 const user = await requireUser(request, env);
 const body = await request.json().catch(function () { return null; });
 const prompt = String((body && body.prompt) || "").trim();
 if (!prompt) return withCors(fail(400, "empty_prompt"), cors);
 if (prompt.length > 1200) return withCors(fail(400, "long_prompt"), cors);

 const bump = await bumpUsage(env, user.id, "image");
 if (!bump.ok) {
 return withCors(fail(429, bump.reason === "global_cap" ? "global_cap" : "daily_cap",
 { cap: bump.cap, field: "image" }), cors);
 }

 let j;
 try {
 j = await interactions(env, {
 model: cfg(env, "GEMINI_IMAGE_MODEL"),
 input: prompt,
 response_format: { type: "image", mime_type: "image/png", image_size: "1K" },
 store: false
 });
 } catch (e) {
 const status = e.status === 429 ? 429 : 502;
 return withCors(fail(status, e.status === 403 || e.status === 429 ? "image_needs_paid_key" : "image_failed",
 { detail: String(e.detail || e.message).slice(0, 300) }), cors);
 }

 const parts = collectParts(j);
 if (!parts.images.length) return withCors(fail(502, "no_image"), cors);
 const img = parts.images[parts.images.length - 1];
 return withCors(json({
 image: "data:" + (img.mime || "image/png") + ";base64," + img.data,
 model: cfg(env, "GEMINI_IMAGE_MODEL"),
 used: bump.used, cap: bump.cap
 }), cors);
}

/* لو رجع صوت من غير هيدر WAV، بنغلفه بنفسنا */
function ensureWav(bytes, sampleRate) {
 if (bytes.length > 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return bytes;
 const rate = sampleRate || 24000;
 const channels = 1, bits = 16;
 const header = new Uint8Array(44);
 const view = new DataView(header.buffer);
 const writeStr = function (off, s) { for (let i = 0; i < s.length; i++) header[off + i] = s.charCodeAt(i); };
 writeStr(0, "RIFF");
 view.setUint32(4, 36 + bytes.length, true);
 writeStr(8, "WAVE");
 writeStr(12, "fmt ");
 view.setUint32(16, 16, true);
 view.setUint16(20, 1, true);
 view.setUint16(22, channels, true);
 view.setUint32(24, rate, true);
 view.setUint32(28, rate * channels * bits / 8, true);
 view.setUint16(32, channels * bits / 8, true);
 view.setUint16(34, bits, true);
 writeStr(36, "data");
 view.setUint32(40, bytes.length, true);
 const out = new Uint8Array(44 + bytes.length);
 out.set(header, 0);
 out.set(bytes, 44);
 return out;
}

async function handleTts(request, env, cors) {
 const user = await requireUser(request, env);
 if (cfg(env, "TTS_ENABLED") !== "1") return withCors(fail(501, "tts_disabled"), cors);
 const body = await request.json().catch(function () { return null; });
 const text = String((body && body.text) || "").trim();
 if (!text) return withCors(fail(400, "empty_text"), cors);

 const bump = await bumpUsage(env, user.id, "tts");
 if (!bump.ok) return withCors(fail(429, "daily_cap", { cap: bump.cap, field: "tts" }), cors);

 let j;
 try {
 j = await interactions(env, {
 model: cfg(env, "GEMINI_TTS_MODEL"),
 input: [{ type: "user_input", content: [{ type: "text", text: text.slice(0, 1200) }] }],
 response_format: { type: "audio", mime_type: "audio/wav" },
 generation_config: { speech_config: [{ voice: cfg(env, "TTS_VOICE") }] },
 store: false
 });
 } catch (e) {
 return withCors(fail(e.status === 429 ? 429 : 502, "tts_failed", { detail: String(e.detail || e.message).slice(0, 200) }), cors);
 }

 const parts = collectParts(j);
 if (!parts.audios.length) return withCors(fail(502, "no_audio"), cors);
 const wav = ensureWav(b64decode(parts.audios[0].data), 24000);
 return withCors(new Response(wav, {
 status: 200,
 headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" }
 }), cors);
}

async function handleVoice(request, env, cors) {
 const user = await requireUser(request, env);
 if (!env.GROQ_API_KEY) return withCors(fail(501, "voice_not_configured"), cors);

 const bump = await bumpUsage(env, user.id, "voice");
 if (!bump.ok) return withCors(fail(429, "daily_cap", { cap: bump.cap, field: "voice" }), cors);

 const form = await request.formData().catch(function () { return null; });
 const file = form && (form.get("audio") || form.get("file"));
 if (!file || typeof file === "string") return withCors(fail(400, "no_audio_file"), cors);
 if (file.size > 20 * 1024 * 1024) return withCors(fail(413, "audio_too_big"), cors);

 const fd = new FormData();
 fd.append("file", file, file.name || "voice-note.webm");
 fd.append("model", cfg(env, "GROQ_STT_MODEL"));
 fd.append("language", "ar");
 fd.append("response_format", "json");

 const res = await fetch((cfg(env, "GROQ_API_BASE")).replace(/\/$/, "") + "/audio/transcriptions", {
 method: "POST",
 headers: { "Authorization": "Bearer " + env.GROQ_API_KEY },
 body: fd
 });
 if (!res.ok) return withCors(fail(502, "voice_failed"), cors);
 const j = await res.json();
 return withCors(json({ text: String(j.text || "").trim() }), cors);
}

async function handleSearchRoute(request, env, cors) {
 const user = await requireUser(request, env);
 const body = await request.json().catch(function () { return null; });
 const query = String((body && body.query) || "").trim();
 if (!query) return withCors(fail(400, "empty_query"), cors);

 const bump = await bumpUsage(env, user.id, "search");
 if (!bump.ok) return withCors(fail(429, "daily_cap", { cap: bump.cap, field: "search" }), cors);
 try {
 const s = await runSearch(env, query.slice(0, 400));
 return withCors(json(s), cors);
 } catch (e) {
 return withCors(fail(502, e.code || "search_failed"), cors);
 }
}

/* ---------------- فحص الإعداد ---------------- */

/* لو ناقص سر أو ربط، بنقولها بصراحة بدل ما نكسر بشكل غامض */
function missingConfig(env) {
 const missing = [];
 if (!env.DB) missing.push("D1 binding (DB)");
 if (!env.JWT_SECRET) missing.push("JWT_SECRET");
 if (!env.GEMINI_API_KEY) missing.push("GEMINI_API_KEY");
 return missing;
}

/* ---------------- المحادثات ---------------- */

function nowMs() { return Date.now(); }

/* D1 عندها قراءات من نسخ متأخرة؛ بنقرا من الأساسي عشان ما نقراش محادثة لسه مكتوبة */
function dbRead(env) {
 try { return env.DB.withSession("first-primary"); } catch (e) { return env.DB; }
}

function convTitle(text, fallback) {
 const t = String(text == null ? "" : text).replace(/\s+/g, " ").trim();
 if (!t) return fallback || "محادثة جديدة";
 return t.length > 60 ? t.slice(0, 60) : t;
}

async function getConversation(env, userId, id) {
 return await dbRead(env).prepare(
 "SELECT id, user_id, title, created_at, updated_at FROM conversations WHERE id = ? AND user_id = ?"
 ).bind(id, userId).first();
}

async function createConversation(env, userId, title, forcedId) {
 const id = forcedId || ("c_" + randomId(20));
 const ts = nowMs();
 const t = convTitle(title);
 await env.DB.prepare(
 "INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
 ).bind(id, userId, t, ts, ts).run();
 return { id: id, user_id: userId, title: t, created_at: ts, updated_at: ts };
}

async function appendMessage(env, convId, userId, role, content) {
 const id = "m_" + randomId(20);
 await env.DB.prepare(
 "INSERT INTO messages (id, conversation_id, user_id, role, content, created_at) VALUES (?, ?, ?, ?, ?, ?)"
 ).bind(id, convId, userId, role, String(content == null ? "" : content).slice(0, 20000), nowMs()).run();
}

async function touchConversation(env, convId) {
 await env.DB.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").bind(nowMs(), convId).run();
}

function sseText(raw) {
 let out = "";
 const lines = String(raw || "").split(/\r?\n/);
 for (let i = 0; i < lines.length; i++) {
 const line = lines[i];
 if (line.indexOf("data:") !== 0) continue;
 const payload = line.slice(5).trim();
 if (!payload || payload === "[DONE]") continue;
 try {
 const obj = JSON.parse(payload);
 const d = obj && obj.choices && obj.choices[0] && (obj.choices[0].delta || obj.choices[0].message);
 if (d && typeof d.content === "string") out += d.content;
 } catch (e) { /* جزء مش JSON */ }
 }
 return out.trim();
}

function openAiText(obj) {
 try {
 const d = obj && obj.choices && obj.choices[0];
 const c = d && (d.message || d.delta);
 return c && typeof c.content === "string" ? c.content.trim() : "";
 } catch (e) { return ""; }
}

async function handleListConversations(request, env, cors, url) {
 const user = await requireUser(request, env);
 const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "30", 10) || 30, 1), 200);
 const cursor = url.searchParams.get("cursor");
 const sql = "SELECT c.id, c.title, c.created_at, c.updated_at, " +
 "(SELECT count(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count " +
 "FROM conversations c WHERE c.user_id = ?" +
 (cursor ? " AND c.updated_at < ?" : "") +
 " ORDER BY c.updated_at DESC LIMIT ?";
 const stmt = cursor
 ? dbRead(env).prepare(sql).bind(user.id, parseInt(cursor, 10) || 0, limit)
 : dbRead(env).prepare(sql).bind(user.id, limit);
 const rows = (await stmt.all()).results || [];
 const next = rows.length === limit ? String(rows[rows.length - 1].updated_at) : null;
 return withCors(json({ conversations: rows, next_cursor: next }), cors);
}

async function handleCreateConversation(request, env, cors) {
 const user = await requireUser(request, env);
 const body = await request.json().catch(function () { return null; });
 const conv = await createConversation(env, user.id, (body && body.title) || "");
 return withCors(json({ conversation: conv }, 201), cors);
}

async function handleGetConversation(request, env, cors, id) {
 const user = await requireUser(request, env);
 const conv = await getConversation(env, user.id, id);
 if (!conv) return withCors(fail(404, "conversation_not_found"), cors);
 const count = await dbRead(env).prepare("SELECT count(*) AS n FROM messages WHERE conversation_id = ? AND user_id = ?")
 .bind(id, user.id).first();
 return withCors(json({ conversation: Object.assign({}, conv, { message_count: (count && count.n) || 0 }) }), cors);
}

async function handleRenameConversation(request, env, cors, id) {
 const user = await requireUser(request, env);
 const conv = await getConversation(env, user.id, id);
 if (!conv) return withCors(fail(404, "conversation_not_found"), cors);
 const body = await request.json().catch(function () { return null; });
 if (!body || typeof body.title !== "string") return withCors(fail(400, "bad_title"), cors);
 const title = convTitle(body.title);
 const ts = nowMs();
 await env.DB.prepare("UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?")
 .bind(title, ts, id, user.id).run();
 return withCors(json({ conversation: Object.assign({}, conv, { title: title, updated_at: ts }) }), cors);
}

async function handleDeleteConversation(request, env, cors, id) {
 const user = await requireUser(request, env);
 const conv = await getConversation(env, user.id, id);
 if (!conv) return withCors(fail(404, "conversation_not_found"), cors);
 await env.DB.prepare("DELETE FROM messages WHERE conversation_id = ? AND user_id = ?").bind(id, user.id).run();
 await env.DB.prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?").bind(id, user.id).run();
 return withCors(json({ deleted: true, id: id }), cors);
}

async function handleListMessages(request, env, cors, id, url) {
 const user = await requireUser(request, env);
 const conv = await getConversation(env, user.id, id);
 if (!conv) return withCors(fail(404, "conversation_not_found"), cors);
 const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "500", 10) || 500, 1), 1000);
 const rows = (await dbRead(env).prepare(
 "SELECT id, role, content, created_at FROM messages WHERE conversation_id = ? AND user_id = ? " +
 "ORDER BY created_at ASC, rowid ASC LIMIT ?"
 ).bind(id, user.id, limit).all()).results || [];
 return withCors(json({ conversation_id: id, messages: rows }), cors);
}

/* ---------------- الراوتر ---------------- */

export default {
 async fetch(request, env, ctx) {
 const url = new URL(request.url);
 const path = url.pathname.replace(/\/+$/, "") || "/";
 const cors = corsHeaders(request, env);

 if (request.method === "OPTIONS") {
 return new Response(null, { status: 204, headers: cors });
 }

 try {
 if (path === "/" || path === "/api/health") {
 const missing = missingConfig(env);
 return withCors(json({
 ok: true, name: "wanees-server", version: VERSION,
 time: new Date().toISOString(),
 ready: missing.length === 0,
 missing: missing,
 search: cfg(env, "SEARCH_PROVIDER") + "/" + cfg(env, "SEARCH_MODE"),
 tts: cfg(env, "TTS_ENABLED") === "1"
 }), cors);
 }

 const missing = missingConfig(env);
 if (missing.length) {
 return withCors(fail(500, "server_misconfigured", { missing: missing }), cors);
 }
 if (path === "/api/auth/signup" && request.method === "POST") return await handleSignup(request, env, cors);
 if (path === "/api/auth/login" && request.method === "POST") return await handleLogin(request, env, cors);
 if (path === "/api/auth/logout" && request.method === "POST") return await handleLogout(request, env, cors);
 if (path === "/api/me" && request.method === "GET") return await handleMe(request, env, cors);
 if (path === "/api/chat" && request.method === "POST") return await handleChat(request, env, cors, ctx);
 if (path === "/api/search" && request.method === "POST") return await handleSearchRoute(request, env, cors);
 if (path === "/api/image" && request.method === "POST") return await handleImage(request, env, cors);
 if (path === "/api/tts" && request.method === "POST") return await handleTts(request, env, cors);
 if (path === "/api/voice" && request.method === "POST") return await handleVoice(request, env, cors);
 const convPath = path.match(/^\/api\/conversations\/([A-Za-z0-9_-]{1,64})(\/messages)?$/);
 if (path === "/api/conversations" && request.method === "GET") return await handleListConversations(request, env, cors, url);
 if (path === "/api/conversations" && request.method === "POST") return await handleCreateConversation(request, env, cors);
 if (convPath && convPath[2] && request.method === "GET") return await handleListMessages(request, env, cors, convPath[1], url);
 if (convPath && !convPath[2] && request.method === "GET") return await handleGetConversation(request, env, cors, convPath[1]);
 if (convPath && !convPath[2] && request.method === "PATCH") return await handleRenameConversation(request, env, cors, convPath[1]);
 if (convPath && !convPath[2] && request.method === "DELETE") return await handleDeleteConversation(request, env, cors, convPath[1]);
 return withCors(fail(404, "not_found"), cors);
 } catch (e) {
 if (e && e.status && e.code) return withCors(fail(e.status, e.code), cors);
 return withCors(fail(500, "server_error", { detail: String(e && e.message || e).slice(0, 200) }), cors);
 }
 }
};

/* أدوات مكشوفة للاختبارات المحلية بس */
export const __test = {
 signJWT: signJWT,
 verifyJWT: verifyJWT,
 hashPassword: hashPassword,
 toHex: toHex,
 fromHex: fromHex,
 b64url: b64url,
 b64urlDecode: b64urlDecode,
 ensureWav: ensureWav,
 collectParts: collectParts,
 searchNeeded: searchNeeded,
 searchBlock: searchBlock,
 dayKey: dayKey,
 cleanEmail: cleanEmail,
 cleanPassword: cleanPassword
};

