/* مزوّد وهمي محلي: بيقلد شكل ردود جيميني وجرو وتافلي
   عشان نقدر نختبر السيرفر من غير أي مفتاح حقيقي. */
import http from "node:http";

const PORT = Number(process.env.MOCK_PORT || 8789);

const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function wavBase64() {
  const samples = 2400;
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(24000, 24);
  buf.writeUInt32LE(48000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) buf.writeInt16LE(Math.round(Math.sin(i / 12) * 4000), 44 + i * 2);
  return buf.toString("base64");
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const raw = await readBody(req);

  if (url.pathname.endsWith("/openai/chat/completions")) {
    const body = JSON.parse(raw.toString() || "{}");
    const flat = JSON.stringify(body.messages || []);
    const searched = flat.includes("نتايج بحث حديثة");
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    const chunks = ["أهلاً", " يا صدام", searched ? " SEARCH_INJECTED" : " NO_SEARCH"];
    for (const c of chunks) {
      res.write("data: " + JSON.stringify({ choices: [{ delta: { content: c } }] }) + "\n\n");
    }
    res.write("data: [DONE]\n\n");
    res.end();
    return;
  }

  if (url.pathname.endsWith("/interactions")) {
    const body = JSON.parse(raw.toString() || "{}");
    const rf = body.response_format || {};
    if (rf.type === "audio") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        id: "int_audio", status: "completed",
        steps: [{ type: "model_output", content: [{ type: "audio", mime_type: "audio/wav", data: wavBase64() }] }]
      }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      id: "int_image", status: "completed",
      steps: [{ type: "model_output", content: [{ type: "image", mime_type: "image/png", data: PNG_1PX }] }]
    }));
    return;
  }

  if (url.pathname === "/search") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      answer: "الدولار النهارده 50 جنيه (من مزوّد وهمي للاختبار)",
      results: [{ title: "سعر الدولار", url: "https://example.com/usd", content: "الدولار 50 جنيه" }]
    }));
    return;
  }

  if (url.pathname.endsWith("/audio/transcriptions")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ text: "تجربة صوت" }));
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "mock: unknown path " + url.pathname }));
});

server.listen(PORT, () => console.log("mock upstream on " + PORT));
