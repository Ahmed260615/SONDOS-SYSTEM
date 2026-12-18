// Builds the offline demo that ships inside the Android app (android/app/src/main/assets/demo).
// It logs in as each role on a running server filled with sample data (scripts/e2e.mjs),
// crawls every page that role can reach, and saves the server-rendered HTML without scripts.
// The app serves these files at https://appassets.androidplatform.net/<role>/...
//
// usage: node scripts/demo-snapshot.mjs http://localhost:3100
import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.argv[2] || "http://localhost:3100";
const OUT = "android/app/src/main/assets/demo";
const ROLES = [
  { slug: "partner", user: "kareem", title: "المسؤول (أدمن)", who: "كريم · بيشوف كل حاجة ومعاه تقسيم الأرباح" },
  { slug: "owner", user: "hassan", title: "المسؤول (الموافقات)", who: "حسن · هو اللي بيوافق على الطلبات" },
  { slug: "factory", user: "sameh", title: "مسؤول المصنع", who: "سامح · إنتاج وليبلز وتحويلات وشحن" },
  { slug: "cashier", user: "mena", start: "/pos", title: "كاشير الستور", who: "منة · بيع واستبدال وفواتير" },
  { slug: "moderator", user: "nourhan", title: "موديريتور الأونلاين", who: "نورهان · أوردرات السوشيال" },
];
const PER_FAMILY = 12; // detail pages kept per kind (e.g. /pieces/*)
const MAX_PAGES = 160;
const SKIP = /^\/(_next|fonts|api|login|setup|icon|manifest|printers)(\/|\.|$)/;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "f"), { recursive: true });
const map = { pages: {}, assets: {} };
const save = (buf, ext) => {
  const name = "f/" + crypto.createHash("sha1").update(buf).digest("hex").slice(0, 16) + ext;
  fs.writeFileSync(path.join(OUT, name), buf);
  return name;
};
const norm = (u) => {
  const x = new URL(u, BASE);
  return decodeURIComponent(x.pathname) + (x.search ? "?" + decodeURIComponent(x.search.slice(1)) : "");
};
const unent = (s) => s.replace(/&amp;/g, "&");

const browser = await chromium.launch();
const assetQueue = new Set();

async function fetchAsset(api, p) {
  if (map.assets[p]) return;
  const r = await api.get(BASE + p);
  if (!r.ok()) return;
  let buf = await r.body();
  const ext = path.extname(p.split("?")[0]) || ".bin";
  if (ext === ".css") {
    const css = buf.toString();
    for (const m of css.matchAll(/url\(\s*["']?(\/[^"')]+)["']?\s*\)/g)) assetQueue.add(m[1]);
  }
  map.assets[p] = save(buf, ext);
}

const banner = (role) => `<div style="background:#4a5632;color:#f6f4ee;font:600 13px Cairo,sans-serif;padding:7px 16px;display:flex;justify-content:space-between;align-items:center;direction:rtl">
<span>عرض بداتا وهمية · ${role.title}</span><a href="/" style="color:#f6f4ee;text-decoration:underline">غيّر الدور</a></div>`;

for (const role of ROLES) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const page = await ctx.newPage();
  await page.goto(BASE + "/login");
  await page.fill("input[name=username]", role.user);
  await page.fill("input[name=password]", "sondos123");
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button:has-text('دخول')")]);

  const start = role.start ?? "/";
  const seen = new Set([start, "/"]), queue = [start], family = {};
  let count = 0;
  while (queue.length && count < MAX_PAGES) {
    const p = queue.shift();
    const r = await ctx.request.get(BASE + p, { maxRedirects: 0 });
    if (r.status() !== 200 || !(r.headers()["content-type"] || "").includes("text/html")) continue;
    let html = await r.text();
    count++;
    // links to follow
    for (const m of html.matchAll(/<a\b[^>]*\shref="(\/[^"]*)"/g)) {
      const href = unent(m[1]);
      if (SKIP.test(href)) continue;
      const k = norm(href);
      if (seen.has(k)) continue;
      const segs = k.split("?")[0].split("/").filter(Boolean);
      const fam = segs.length > 1 ? segs[0] + "/*" : null;
      if (fam) { family[fam] = (family[fam] || 0) + 1; if (family[fam] > PER_FAMILY) continue; }
      seen.add(k); queue.push(k);
    }
    // assets referenced by the page
    for (const m of html.matchAll(/<link\b[^>]*\shref="(\/[^"]+)"/g)) {
      const href = unent(m[1]);
      if (/\.(css|svg|png|ttf|woff2?)(\?|$)/.test(href) || href.endsWith(".webmanifest")) assetQueue.add(href);
    }
    // static copy: no scripts, links moved under /<role>/, demo banner on top
    html = html
      .replace(/<script\b[\s\S]*?<\/script>/g, "")
      .replace(/<link\b[^>]*\b(rel="(modulepreload|preload)"[^>]*as="script"|as="script"[^>]*rel="preload"|rel="modulepreload")[^>]*>/g, "")
      .replace(/(<(?:a|form)\b[^>]*\s(?:href|action)=")(\/(?!_next\/|fonts\/)[^"]*)"/g, (_, pre, url) => `${pre}/${role.slug}${url}"`)
      .replace(/<body([^>]*)>/, (m) => m + banner(role));
    map.pages[`/${role.slug}${p}`] = save(Buffer.from(html), ".html");
  }
  if (start !== "/") map.pages[`/${role.slug}/`] = map.pages[`/${role.slug}${start}`]; // home redirects there
  for (const a of [...assetQueue]) await fetchAsset(ctx.request, a);
  for (const a of [...assetQueue]) await fetchAsset(ctx.request, a); // fonts found inside css
  console.log(`${role.slug}: ${count} pages`);
  await ctx.close();
}
await browser.close();

// role picker at "/"
const picker = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>سندس · عرض</title><style>
@font-face{font-family:Cairo;src:url(/fonts/Cairo-Variable.ttf);font-weight:200 1000}
@font-face{font-family:Bukra;src:url(/fonts/Bukra-Bold.ttf);font-weight:700}
*{box-sizing:border-box}body{margin:0;font-family:Cairo,sans-serif;background:#f6f4ee;color:#1d1f17;padding:32px 22px}
.mark{width:56px;height:56px;border-radius:12px;background:#4a5632;color:#f6f4ee;display:grid;place-items:center;font:700 30px Bukra,Cairo;margin-bottom:18px}
h1{font:700 24px Bukra,Cairo;margin:0 0 6px}p{color:#6b6d61;margin:0 0 22px;line-height:1.7}
a.r{display:block;background:#fff;border:1px solid #e2dfd3;border-radius:12px;padding:14px 16px;margin-bottom:10px;color:inherit;text-decoration:none}
a.r b{display:block;font-size:17px}a.r span{color:#6b6d61;font-size:13.5px}
button{margin-top:14px;width:100%;font:inherit;font-weight:700;padding:12px;border-radius:10px;border:1px solid #d8d5c8;background:transparent;color:#4a5632}
</style></head><body>
<div class="mark">س</div><h1>عرض سيستم سندس</h1>
<p>داتا وهمية عشان تشوف الشكل. اختار تدخل بأنهي دور. الحفظ مقفول في العرض.</p>
${ROLES.map((r) => `<a class="r" href="/${r.slug}/"><b>${r.title}</b><span>${r.who}</span></a>`).join("\n")}
<button onclick="window.SondosNative&&SondosNative.call(0,'openSetup','{}')">ارجع لشاشة العنوان</button>
</body></html>`;
map.pages["/"] = save(Buffer.from(picker), ".html");
map.notice = save(Buffer.from(picker.replace(/<div class="mark">[\s\S]*<\/body>/, `<div class="mark">س</div><h1>ده عرض بس</h1>
<p>في وضع العرض مفيش حفظ ولا تعديل، والصفحة دي مش متصوّرة. ارجع للصفحة اللي قبلها، أو غيّر الدور.</p>
<a class="r" href="javascript:history.back()"><b>ارجع</b></a><a class="r" href="/"><b>غيّر الدور</b></a></body>`)), ".html");
fs.writeFileSync(path.join(OUT, "map.json"), JSON.stringify(map));
const size = fs.readdirSync(path.join(OUT, "f")).reduce((a, f) => a + fs.statSync(path.join(OUT, "f", f)).size, 0);
console.log(`pages=${Object.keys(map.pages).length} assets=${Object.keys(map.assets).length} size=${(size / 1e6).toFixed(1)}MB`);
