/* بياخد صور للواجهة عشان نتأكد بعيننا إن الشكل مظبوط.
   بيشتغل على نسخة محلية من التطبيق (مفيش أي نشر). */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const REPO = path.resolve(new URL("../..", import.meta.url).pathname);

/* صفحات معاينة مؤقتة: نفس index.html بس السيرفر متظبط فيها */
const src = fs.readFileSync(path.join(REPO, "index.html"), "utf8");
const withBackend = src.replace(
  '<script src="assets/config.js"></script>',
  '<script>window.SADIQ_CONFIG = { backend: "https://wanees-server.example.workers.dev" };<\/script>\n<script src="assets/config.js"></script>'
);
const previews = {
  ".preview-auth.html": withBackend,
  ".preview-settings.html": withBackend.replace("</body>", '<script>setTimeout(function(){var l=document.getElementById("authLater");if(l)l.click();window.__sadiq.openSettings();},500);</script></body>')
};
for (const [name, html] of Object.entries(previews)) fs.writeFileSync(path.join(REPO, name), html);
const PORT = 8099;
const CHROME = "/usr/bin/google-chrome";

const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: REPO, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1200));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"]
});

async function shot(url, file, prep) {
  const page = await browser.newPage();
  await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 2 });
  await page.goto(url, { waitUntil: "networkidle2" });
  await page.waitForFunction("window.__sadiq && window.SadiqTransport", { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 800));
  if (prep) await prep(page);
  await new Promise((r) => setTimeout(r, 600));
  await page.screenshot({ path: file });
  await page.close();
  console.log("saved " + file);
}

try {
  await shot(`http://127.0.0.1:${PORT}/index.html`, "/tmp/shot-welcome.png");
  await shot(`http://127.0.0.1:${PORT}/.preview-auth.html`, "/tmp/shot-auth.png");
  await shot(`http://127.0.0.1:${PORT}/.preview-settings.html`, "/tmp/shot-settings-server.png", async (page) => {
    await page.evaluate(() => {
      const later = document.getElementById("authLater");
      if (later) later.click();
      window.__sadiq.openSettings();
    });
  });
  await shot(`http://127.0.0.1:${PORT}/index.html`, "/tmp/shot-settings-device.png", async (page) => {
    await page.evaluate(() => {
      document.getElementById("welcomeSheet").classList.add("hidden");
      window.__sadiq.openSettings();
    });
  });
} finally {
  await browser.close();
  server.kill("SIGKILL");
  for (const name of Object.keys(previews)) {
    try { fs.unlinkSync(path.join(REPO, name)); } catch (e) {}
  }
}
