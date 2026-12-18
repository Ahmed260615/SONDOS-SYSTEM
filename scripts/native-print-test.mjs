// Checks the app printing path in a normal browser: a fake window.SondosNative
// receives the printer bytes, decodes them back to pictures and saves them.
// usage: node scripts/native-print-test.mjs http://localhost:3100 <user> <out-dir>
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const [BASE = "http://localhost:3100", USER = "kareem", OUT = "docs/shots"] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });

const fake = () => {
  window.__printed = [];
  const decode = (u8) => {
    const out = [];
    const txt = (a, b) => String.fromCharCode(...u8.subarray(a, b));
    // TSPL: BITMAP x,y,wbytes,h,mode,<data>  (0 = black)
    let i = 0;
    while ((i = txt(0, u8.length).indexOf("BITMAP ", i)) >= 0) {
      const comma = txt(i, i + 60).split(",");
      const bw = +comma[2], h = +comma[3];
      const start = i + comma.slice(0, 5).join(",").length + 1;
      out.push({ bw, h, data: u8.subarray(start, start + bw * h), invert: true });
      i = start + bw * h;
    }
    if (!out.length) {
      // ESC/POS: GS v 0 m xL xH yL yH data (1 = black), stacked bands
      let bands = [], j = 0;
      while (j < u8.length) {
        if (u8[j] === 0x1d && u8[j + 1] === 0x76 && u8[j + 2] === 0x30) {
          const bw = u8[j + 4] + u8[j + 5] * 256, h = u8[j + 6] + u8[j + 7] * 256;
          bands.push({ bw, h, data: u8.subarray(j + 8, j + 8 + bw * h) });
          j += 8 + bw * h;
        } else j++;
      }
      const bw = bands[0].bw, h = bands.reduce((a, b) => a + b.h, 0), data = new Uint8Array(bw * h);
      let o = 0; for (const b of bands) { data.set(b.data, o); o += b.data.length; }
      out.push({ bw, h, data, invert: false });
    }
    return out.map(({ bw, h, data, invert }) => {
      const c = document.createElement("canvas"); c.width = bw * 8; c.height = h;
      const x = c.getContext("2d"), img = x.createImageData(c.width, h);
      for (let y = 0; y < h; y++) for (let xx = 0; xx < bw * 8; xx++) {
        const bit = (data[y * bw + (xx >> 3)] >> (7 - (xx & 7))) & 1;
        const black = invert ? bit === 0 : bit === 1, k = (y * c.width + xx) * 4;
        img.data[k] = img.data[k + 1] = img.data[k + 2] = black ? 0 : 255; img.data[k + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      return c.toDataURL("image/png");
    });
  };
  window.SondosNative = {
    call(id, method, args) {
      const a = JSON.parse(args);
      let ok = true, data = "ok";
      if (method === "listPrinters") data = JSON.stringify([{ address: "00:11:22:33:44:55", name: "XP-P323B" }, { address: "66:77:88:99:AA:BB", name: "PT-210" }]);
      else if (method === "print") {
        const bin = atob(a.data), u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        window.__printed.push({ address: a.address, bytes: u8.length, images: decode(u8) });
      } else data = JSON.stringify(data);
      setTimeout(() => window.__sondosCb && window.__sondosCb(id, ok, data), 30);
    },
  };
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ar-EG" });
await ctx.addInitScript(fake);
const page = await ctx.newPage();
page.on("pageerror", (e) => { console.error("PAGE ERROR", e.message); process.exitCode = 1; });
const go = (u) => page.goto(BASE + u, { waitUntil: "networkidle" });
await go("/login");
await page.fill("input[name=username]", USER);
await page.fill("input[name=password]", "sondos123");
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button:has-text('دخول')")]);

// 1. menu shows the app-only printers link, printers page lists devices
await go("/menu");
if (!(await page.locator("a[href='/printers']").count())) throw new Error("no printers link in app menu");
await go("/printers");
await page.click("button:has-text('هات الطابعات')");
await page.waitForTimeout(300);
const selects = page.locator("select");
await selects.nth(0).selectOption("00:11:22:33:44:55");
await selects.nth(1).selectOption("66:77:88:99:AA:BB");
await page.screenshot({ path: path.join(OUT, "app-printers.png"), fullPage: true });

// 2. labels of the first batch, straight to the label printer
await go("/labels/1");
await page.click("button:has-text('اطبع على طابعة الليبل')");
await page.waitForFunction(() => /✓|الأول|مقدرتش/.test(document.querySelector(".bar")?.innerText || ""), null, { timeout: 60000 });
const labelPrinted = await page.evaluate(() => window.__printed);
// 3. a receipt
await go("/sales/1");
await page.click("button:has-text('اطبع الإيصال')");
await page.waitForFunction(() => window.__printed.length >= 1 && /اتطبع ✓/.test(document.body.innerText), null, { timeout: 30000 });

const printed = [...labelPrinted, ...(await page.evaluate(() => window.__printed))];
let n = 0;
for (const job of printed) for (const img of job.images) {
  fs.writeFileSync(path.join(OUT, `app-print-${String(++n).padStart(2, "0")}-${job.address.slice(0, 2)}.png`), Buffer.from(img.split(",")[1], "base64"));
}
const labelJobs = printed.filter((j) => j.address.startsWith("66"));
const labels = labelJobs.reduce((a, j) => a + j.images.length, 0);
const receipts = printed.filter((j) => j.address.startsWith("00")).length;
console.log(`jobs=${printed.length} labels=${labels} receipts=${receipts} bytes=${printed.map((j) => j.bytes).join(",")}`);
if (!labels || receipts !== 1) { console.error("PRINT TEST FAILED"); process.exitCode = 1; } else console.log("PRINT TEST PASSED");
await browser.close();
