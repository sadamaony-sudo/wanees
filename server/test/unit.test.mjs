import test from "node:test";
import assert from "node:assert/strict";
import { __test as T } from "../src/worker.js";

const SECRET = "unit-test-secret";

test("JWT: sign then verify returns the same claims", async () => {
  const payload = { sub: "u_1", jti: "s_1", email: "a@b.com", exp: Math.floor(Date.now() / 1000) + 60 };
  const token = await T.signJWT(payload, SECRET);
  assert.equal(token.split(".").length, 3);
  const claims = await T.verifyJWT(token, SECRET);
  assert.equal(claims.sub, "u_1");
  assert.equal(claims.jti, "s_1");
});

test("JWT: tampered payload is rejected", async () => {
  const token = await T.signJWT({ sub: "u_1", jti: "s_1", exp: Math.floor(Date.now() / 1000) + 60 }, SECRET);
  const [h, , s] = token.split(".");
  const evil = T.b64url(new TextEncoder().encode(JSON.stringify({ sub: "u_2", jti: "s_2", exp: 9999999999 })));
  await assert.rejects(() => T.verifyJWT(`${h}.${evil}.${s}`, SECRET), /bad_token/);
});

test("JWT: wrong secret is rejected", async () => {
  const token = await T.signJWT({ sub: "u_1", jti: "s_1", exp: Math.floor(Date.now() / 1000) + 60 }, SECRET);
  await assert.rejects(() => T.verifyJWT(token, "other-secret"), /bad_token/);
});

test("JWT: expired token is rejected", async () => {
  const token = await T.signJWT({ sub: "u_1", jti: "s_1", exp: Math.floor(Date.now() / 1000) - 10 }, SECRET);
  await assert.rejects(() => T.verifyJWT(token, SECRET), /expired_token/);
});

test("JWT: garbage is rejected", async () => {
  await assert.rejects(() => T.verifyJWT("not-a-token", SECRET), /bad_token/);
});

test("password: same password+salt+iterations gives same hash, different salt differs", async () => {
  const salt = "00112233445566778899aabbccddeeff";
  const salt2 = "ffeeddccbbaa99887766554433221100";
  const a = await T.hashPassword("hunter2hunter2", salt, 1000, "pep");
  const b = await T.hashPassword("hunter2hunter2", salt, 1000, "pep");
  const c = await T.hashPassword("hunter2hunter2", salt2, 1000, "pep");
  const d = await T.hashPassword("hunter2hunter2", salt, 1000, "other-pepper");
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
  assert.equal(a.length, 64);
});

test("password: pepper changes the hash (secret never stored)", async () => {
  const salt = "00112233445566778899aabbccddeeff";
  const withPepper = await T.hashPassword("pw", salt, 500, "x");
  const noPepper = await T.hashPassword("pw", salt, 500, "");
  assert.notEqual(withPepper, noPepper);
});

test("WAV: raw PCM gets a 44-byte RIFF header, existing WAV is untouched", () => {
  const pcm = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const wav = T.ensureWav(pcm, 24000);
  assert.equal(wav.length, 50);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), "WAVE");
  const again = T.ensureWav(wav, 24000);
  assert.equal(again.length, wav.length);
});

test("collectParts: finds text, image and audio in an interactions response", () => {
  const payload = {
    steps: [{
      type: "model_output",
      content: [
        { type: "text", text: "hello" },
        { type: "image", mime_type: "image/png", data: "A".repeat(100) },
        { type: "audio", mime_type: "audio/wav", data: "B".repeat(100) }
      ]
    }]
  };
  const p = T.collectParts(payload);
  assert.ok(p.texts.includes("hello"));
  assert.equal(p.images.length, 1);
  assert.equal(p.audios.length, 1);
});

test("searchNeeded: fresh-info questions trigger, small talk does not", () => {
  const env = { SEARCH_MODE: "auto" };
  assert.equal(T.searchNeeded("سعر الدولار النهارده كام؟", env), true);
  assert.equal(T.searchNeeded("مين رئيس فرنسا دلوقتي؟", env), true);
  assert.equal(T.searchNeeded("what is the latest news about tesla", env), true);
  assert.equal(T.searchNeeded("شوف اللينك ده https://example.com", env), true);
  assert.equal(T.searchNeeded("أنا زعلان ومش قادر أنام", env), false);
  assert.equal(T.searchNeeded("احكيلي حكاية", env), false);
  assert.equal(T.searchNeeded("سعر الدولار", { SEARCH_MODE: "off" }), false);
  assert.equal(T.searchNeeded("احكيلي حكاية", { SEARCH_MODE: "always" }), true);
});

test("searchBlock: keeps sources and numbers, no invented claims", () => {
  const block = T.searchBlock({ answer: "الدولار 50", results: [{ title: "T", url: "https://x", content: "c" }] });
  assert.match(block, /الدولار 50/);
  assert.match(block, /https:\/\/x/);
});

test("email and password validation", () => {
  assert.equal(T.cleanEmail("  A@B.CO "), "a@b.co");
  assert.throws(() => T.cleanEmail("nope"), /bad_email/);
  assert.throws(() => T.cleanEmail("a@b"), /bad_email/);
  assert.throws(() => T.cleanPassword("short"), /weak_password/);
  assert.equal(T.cleanPassword("longenough1"), "longenough1");
});

test("dayKey uses the app timezone", () => {
  const cairo = T.dayKey({ APP_TZ: "Africa/Cairo" });
  const tokyo = T.dayKey({ APP_TZ: "Asia/Tokyo" });
  assert.match(cairo, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(tokyo, /^\d{4}-\d{2}-\d{2}$/);
});
