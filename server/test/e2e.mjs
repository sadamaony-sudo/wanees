/* اختبار شامل محلي: بيشغّل مزوّد وهمي + wrangler dev + D1 محلية،
   وبعدين يضرب كل المسارات بـ fetch حقيقي. مفيش أي نشر ولا مفتاح حقيقي. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = 8788;
const MOCK_PORT = 8789;
const BASE = `http://127.0.0.1:${PORT}`;
const ORIGIN = "https://sadamaony-sudo.github.io";

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { fail++; failures.push(name + (extra ? " :: " + JSON.stringify(extra) : "")); console.log("  ✗ " + name + (extra ? " :: " + JSON.stringify(extra) : "")); }
}

async function waitFor(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch (e) { /* لسه بيقوم */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd: ROOT, ...opts });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => resolve({ code, out }));
  });
}

async function main() {
  const devVars = [
    "GEMINI_API_KEY=mock-gemini-key",
    "JWT_SECRET=e2e-secret-not-a-real-one",
    "SEARCH_API_KEY=mock-search-key",
    "GROQ_API_KEY=mock-groq-key",
    "PEPPER=e2e-pepper",
    `GEMINI_API_BASE=http://127.0.0.1:${MOCK_PORT}`,
    `SEARCH_API_BASE=http://127.0.0.1:${MOCK_PORT}`,
    `GROQ_API_BASE=http://127.0.0.1:${MOCK_PORT}`,
    "SEARCH_PROVIDER=tavily",
    "SEARCH_MODE=auto",
    "TTS_ENABLED=1",
    "CAP_CHAT_DAILY=5",
    "CAP_IMAGE_DAILY=1",
    "CAP_SEARCH_DAILY=2",
    "CAP_VOICE_DAILY=5",
    "CAP_TTS_DAILY=5",
    "CAP_GLOBAL_DAILY=100"
  ].join("\n") + "\n";
  fs.writeFileSync(path.join(ROOT, ".dev.vars"), devVars);
  fs.rmSync(path.join(ROOT, ".wrangler"), { recursive: true, force: true });

  const mock = spawn(process.execPath, [path.join(ROOT, "test/mock-upstream.mjs")], {
    cwd: ROOT, env: { ...process.env, MOCK_PORT: String(MOCK_PORT) }, stdio: "ignore", detached: true
  });

  console.log("→ creating local D1 schema");
  const schema = await run("npx", ["wrangler", "d1", "execute", "wanees", "--local", "--file", "schema.sql"], {
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }
  });
  if (schema.code !== 0) { console.log(schema.out.slice(-2000)); throw new Error("schema failed"); }

  console.log("→ starting wrangler dev on " + PORT);
  const wrangler = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--ip", "127.0.0.1"], {
    cwd: ROOT, env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" }, stdio: ["ignore", "pipe", "pipe"], detached: true
  });
  let wlog = "";
  wrangler.stdout.on("data", (d) => (wlog += d));
  wrangler.stderr.on("data", (d) => (wlog += d));

  try {
    if (!(await waitFor(BASE + "/api/health"))) {
      console.log(wlog.slice(-3000));
      throw new Error("worker did not start");
    }

    /* ---------- فحص أساسي و CORS ---------- */
    const health = await fetch(BASE + "/api/health");
    const hj = await health.json();
    ok("health returns ok:true", health.status === 200 && hj.ok === true, hj);

    const pre = await fetch(BASE + "/api/chat", { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST" } });
    ok("CORS preflight allowed for the Pages origin", pre.status === 204 && pre.headers.get("access-control-allow-origin") === ORIGIN, {
      status: pre.status, acao: pre.headers.get("access-control-allow-origin")
    });
    const evil = await fetch(BASE + "/api/chat", { method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" } });
    ok("CORS preflight denied for another origin", evil.headers.get("access-control-allow-origin") === null, {
      acao: evil.headers.get("access-control-allow-origin")
    });

    /* ---------- التسجيل والدخول ---------- */
    const email = "sadam+e2e@example.com";
    const pw = "correct-horse-battery";
    const su = await fetch(BASE + "/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify({ email, password: pw }) });
    const suj = await su.json();
    ok("signup 200 + token + user", su.status === 200 && typeof suj.token === "string" && suj.user.email === email, suj);
    ok("signup sets CORS header on the response", su.headers.get("access-control-allow-origin") === ORIGIN);
    ok("signup returns caps", suj.caps && suj.caps.chat === 5, suj.caps);
    const token = suj.token;

    const dup = await fetch(BASE + "/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: pw }) });
    ok("duplicate signup -> 409 email_taken", dup.status === 409 && (await dup.json()).error === "email_taken");

    const weak = await fetch(BASE + "/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "w@example.com", password: "123" }) });
    ok("weak password -> 400 weak_password", weak.status === 400 && (await weak.json()).error === "weak_password");

    const badLogin = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "wrong-password" }) });
    ok("wrong password -> 401 bad_credentials", badLogin.status === 401 && (await badLogin.json()).error === "bad_credentials");

    const login = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: pw }) });
    const lj = await login.json();
    ok("login 200 + token", login.status === 200 && typeof lj.token === "string");
    const token2 = lj.token;
    ok("two logins give different session tokens", token !== token2);

    const noAuth = await fetch(BASE + "/api/me");
    ok("me without token -> 401 missing_token", noAuth.status === 401 && (await noAuth.json()).error === "missing_token");

    const me = await fetch(BASE + "/api/me", { headers: { Authorization: "Bearer " + token } });
    const mej = await me.json();
    ok("me with token -> 200 + email + caps", me.status === 200 && mej.user.email === email && mej.caps.image === 1, mej);

    const tampered = token.slice(0, -4) + "aaaa";
    const t1 = await fetch(BASE + "/api/me", { headers: { Authorization: "Bearer " + tampered } });
    ok("tampered token -> 401", t1.status === 401);

    /* ---------- الشات (SSE) ---------- */
    const chatBody = { messages: [{ role: "system", content: "انت Wanees" }, { role: "user", content: "احكيلي حكاية قصيرة" }], maxTokens: 200 };
    const chat = await fetch(BASE + "/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, Origin: ORIGIN }, body: JSON.stringify(chatBody) });
    const text = await chat.text();
    ok("chat streams SSE", chat.status === 200 && (chat.headers.get("content-type") || "").includes("text/event-stream"), { ct: chat.headers.get("content-type") });
    ok("chat stream carries the model text", text.includes("أهلاً") && text.includes("[DONE]"), text.slice(0, 200));
    ok("chat did not search for small talk", chat.headers.get("x-search-used") === "0", chat.headers.get("x-search-used"));

    const chat2 = await fetch(BASE + "/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ messages: [{ role: "user", content: "سعر الدولار النهارده كام؟" }], maxTokens: 200 }) });
    const text2 = await chat2.text();
    ok("fresh-info question triggers search grounding", chat2.headers.get("x-search-used") === "1" && text2.includes("SEARCH_INJECTED"), {
      h: chat2.headers.get("x-search-used"), body: text2.slice(0, 160)
    });

    const badBody = await fetch(BASE + "/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ messages: [] }) });
    ok("empty messages -> 400", badBody.status === 400);

    /* ---------- سقف الشات ---------- */
    let lastStatus = 0, lastJson = null;
    for (let i = 0; i < 6; i++) {
      const r = await fetch(BASE + "/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ messages: [{ role: "user", content: "تمام" }] }) });
      lastStatus = r.status;
      if (r.status !== 200) { lastJson = await r.json(); break; }
      await r.text();
    }
    ok("chat daily cap stops the 6th call with 429", lastStatus === 429 && lastJson && lastJson.error === "daily_cap" && lastJson.field === "chat", lastJson);

    /* ---------- الصور ---------- */
    const img1 = await fetch(BASE + "/api/image", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token2 }, body: JSON.stringify({ prompt: "قطة بتشرب شاي" }) });
    const ij = await img1.json();
    ok("image 200 + data URL", img1.status === 200 && String(ij.image).startsWith("data:image/png;base64,"), { status: img1.status, image: String(ij.image).slice(0, 40) });
    const img2 = await fetch(BASE + "/api/image", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token2 }, body: JSON.stringify({ prompt: "قطة تانية" }) });
    const ij2 = await img2.json();
    ok("image daily cap (1) blocks the second image", img2.status === 429 && ij2.field === "image", ij2);

    /* ---------- الكلام ---------- */
    const tts = await fetch(BASE + "/api/tts", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token2 }, body: JSON.stringify({ text: "أهلاً بيك" }) });
    const ttsBuf = new Uint8Array(await tts.arrayBuffer());
    ok("tts 200 + wav (RIFF header)", tts.status === 200 && (tts.headers.get("content-type") || "").includes("audio/wav") && ttsBuf[0] === 0x52 && ttsBuf[1] === 0x49, { status: tts.status, len: ttsBuf.length });

    const fd = new FormData();
    fd.append("audio", new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: "audio/webm" }), "voice.webm");
    const voice = await fetch(BASE + "/api/voice", { method: "POST", headers: { Authorization: "Bearer " + token2 }, body: fd });
    const vj = await voice.json();
    ok("voice transcription returns text", voice.status === 200 && vj.text === "تجربة صوت", vj);

    /* ---------- البحث لوحده ---------- */
    const s = await fetch(BASE + "/api/search", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token2 }, body: JSON.stringify({ query: "سعر الدولار" }) });
    const sj = await s.json();
    ok("search route returns results + provider", s.status === 200 && sj.results.length === 1 && sj.provider === "tavily", sj);

    /* ---------- إلغاء الجلسة ---------- */
    const out = await fetch(BASE + "/api/auth/logout", { method: "POST", headers: { Authorization: "Bearer " + token2 } });
    ok("logout 200", out.status === 200);
    const afterOut = await fetch(BASE + "/api/me", { headers: { Authorization: "Bearer " + token2 } });
    ok("token is dead after logout", afterOut.status === 401 && (await afterOut.json()).error === "session_ended");

    /* ---------- تحديد المعدل على الدخول ---------- */
    const rlEmail = "ratelimit@example.com";
    await fetch(BASE + "/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: rlEmail, password: "some-good-password" }) });
    let rlStatus = 0, rlJson = null;
    for (let i = 0; i < 10; i++) {
      const r = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: rlEmail, password: "wrong" }) });
      rlStatus = r.status; rlJson = await r.json();
      if (r.status === 429) break;
    }
    ok("login rate limit kicks in with 429", rlStatus === 429 && rlJson.error === "too_many_attempts", rlJson);

    /* ---------- متفرقات ---------- */
    const nf = await fetch(BASE + "/api/nope");
    ok("unknown route -> 404", nf.status === 404);
  } finally {
    for (const p of [wrangler, mock]) { try { process.kill(-p.pid, "SIGTERM"); } catch (e) {} }
    await new Promise((r) => setTimeout(r, 1200));
    for (const p of [wrangler, mock]) { try { process.kill(-p.pid, "SIGKILL"); } catch (e) {} }
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log("failures:\n" + failures.join("\n")); process.exit(1); }
}

main().catch((e) => { console.error("E2E crashed:", e); process.exit(2); });
