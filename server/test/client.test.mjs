/* اختبار التطبيق نفسه (الواجهة) في DOM وهمي:
   بنحمّل index.html + سكريبتاته، وبنشوف هل وضع السيرفر بيظهر صح،
   وهل الشات بيروح للسيرفر بالتوكن، وهل وضع المفتاح لسه شغال. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { indexedDB } from "fake-indexeddb";

const REPO = path.resolve(import.meta.dirname, "..", "..");
const SCRIPTS = ["assets/data.js", "assets/config.js", "assets/server.js", "assets/providers.js", "assets/prompt.js", "assets/app.js"];

function sseResponse(chunks) {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode("data: " + JSON.stringify({ choices: [{ delta: { content: c } }] }) + "\n\n"));
      controller.enqueue(enc.encode("data: [DONE]\n\n"));
      controller.close();
    }
  });
  return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

async function boot(opts = {}) {
  const html = fs.readFileSync(path.join(REPO, "index.html"), "utf8")
    .replace(/<script src="[^"]+"><\/script>/g, "");
  const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://app.test/" });
  const w = dom.window;
  w.indexedDB = indexedDB;
  for (const k of ["fetch", "Response", "Headers", "Request", "ReadableStream", "TextDecoder", "Blob", "FormData", "AbortController", "URL"]) {
    if (globalThis[k]) w[k] = globalThis[k];
  }
  const calls = [];
  w.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init, body: init.body ? JSON.parse(String(init.body)) : null });
    const u = String(url);
    if (u.endsWith("/api/auth/signup")) return new Response(JSON.stringify({ token: "tok_signup", user: { id: "u1", email: "s@test.com" }, caps: { chat: 120, image: 3, search: 40 }, usage: { chat: 0, image: 0, search: 0 } }), { status: 200, headers: { "Content-Type": "application/json" } });
    if (u.endsWith("/api/auth/login")) return new Response(JSON.stringify({ token: "tok_login", user: { id: "u1", email: "s@test.com" }, caps: { chat: 120, image: 3, search: 40 }, usage: { chat: 0, image: 0, search: 0 } }), { status: 200, headers: { "Content-Type": "application/json" } });
    if (u.endsWith("/api/me")) return new Response(JSON.stringify({ user: { id: "u1", email: "s@test.com" }, caps: { chat: 120, image: 3, search: 40 }, usage: { chat: 2, image: 0, search: 1 } }), { status: 200, headers: { "Content-Type": "application/json" } });
    if (u.endsWith("/api/chat")) return sseResponse(["أهلاً", " بيك"]);
    if (u.endsWith("/api/image")) return new Response(JSON.stringify({ image: "data:image/png;base64,AAAA" }), { status: 200, headers: { "Content-Type": "application/json" } });
    if (u.endsWith("/chat/completions")) return sseResponse(["رد", " المفتاح"]);
    return new Response("{}", { status: 404, headers: { "Content-Type": "application/json" } });
  };

  if (opts.backend) {
    w.eval(`window.SADIQ_CONFIG = { backend: ${JSON.stringify(opts.backend)} };`);
  }
  for (const f of SCRIPTS) {
    w.eval(fs.readFileSync(path.join(REPO, f), "utf8"));
  }
  await new Promise((r) => setTimeout(r, 300));
  return { dom, w, calls };
}

const $ = (w, id) => w.document.getElementById(id);
const shown = (el) => {
  let n = el;
  while (n && n.nodeType === 1) {
    if (n.style && n.style.display === "none") return false;
    if (n.classList && n.classList.contains("hidden")) return false;
    n = n.parentElement;
  }
  return !!el;
};

test("بدون سيرفر: وضع المفتاح زي ما هو (شاشة الترحيب والمفاتيح ظاهرة)", async () => {
  const { w } = await boot();
  assert.ok(!$ (w, "welcomeSheet").classList.contains("hidden"), "welcome sheet should show");
  assert.ok(shown($(w, "keyGemini")), "key field visible");
  assert.ok(!shown($(w, "accountEmail")), "account card hidden");
  assert.ok(!$(w, "authSheet") || !shown($(w, "authSheet")), "auth sheet hidden");
  assert.equal(w.SadiqTransport.getMode(), "device");
});

test("مع سيرفر: شاشة الدخول بتظهر بدل المفاتيح", async () => {
  const { w } = await boot({ backend: "https://srv.test" });
  assert.ok(shown($(w, "authSheet")), "auth sheet visible");
  assert.ok(!shown($(w, "keyGemini")), "key fields hidden");
  assert.ok(shown($(w, "accountEmail")), "account card visible");
  assert.equal(w.SadiqTransport.getMode(), "server");
  assert.equal($(w, "statusLine").textContent, "محتاج تسجيل دخول");
});

test("إنشاء حساب: بيتكلم مع /api/auth/signup وبعدها الشات بيروح للسيرفر بالتوكن", async () => {
  const { w, calls } = await boot({ backend: "https://srv.test" });
  $(w, "authEmail").value = "s@test.com";
  $(w, "authPassword").value = "password123";
  w.document.querySelector('#authTabs button[data-mode="signup"]').click();
  $(w, "authForm").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 300));

  const signup = calls.find((c) => c.url.endsWith("/api/auth/signup"));
  assert.ok(signup, "signup called");
  assert.equal(signup.body.email, "s@test.com");
  assert.ok(!shown($(w, "authSheet")), "auth sheet hidden after signup");
  assert.equal($(w, "statusLine").textContent, "معاك دلوقتي");
  assert.equal(w.SadiqServer.token(), "tok_signup");

  await w.__sadiq.send("أهلاً يا صدام");
  await new Promise((r) => setTimeout(r, 300));
  const chat = calls.find((c) => c.url.endsWith("/api/chat"));
  assert.ok(chat, "chat went to the worker");
  assert.equal(chat.init.headers.Authorization, "Bearer tok_signup");
  assert.ok(Array.isArray(chat.body.messages) && chat.body.messages.length >= 2);
  assert.match(w.document.getElementById("messages").textContent, /أهلاً بيك/);
});

test("وضع المفتاح لسه شغال: الشات بيروح لجوجل على طول", async () => {
  const { w, calls } = await boot();
  w.__sadiq.state.settings.keys.gemini = "AIza-test";
  w.__sadiq.state.settings.onboarded = true;
  w.SadiqTransport.setConfig({ keys: w.__sadiq.state.settings.keys });
  await w.__sadiq.send("أهلاً");
  await new Promise((r) => setTimeout(r, 300));
  const chat = calls.find((c) => c.url.includes("generativelanguage.googleapis.com"));
  assert.ok(chat, "device mode still calls Gemini directly");
  assert.equal(chat.init.headers.Authorization, "Bearer AIza-test");
});

test("تسجيل الخروج بيرجّع شاشة الدخول", async () => {
  const { w, calls } = await boot({ backend: "https://srv.test" });
  $(w, "authEmail").value = "s@test.com";
  $(w, "authPassword").value = "password123";
  $(w, "authForm").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(w.SadiqServer.token(), "tok_login");
  $(w, "accountSignOut").click();
  await new Promise((r) => setTimeout(r, 250));
  assert.ok(shown($(w, "authSheet")), "auth sheet shows after sign out");
  assert.equal(w.SadiqServer.token(), "");
  assert.equal($(w, "statusLine").textContent, "محتاج تسجيل دخول");
});
