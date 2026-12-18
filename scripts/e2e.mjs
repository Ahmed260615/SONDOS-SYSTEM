// End-to-end walkthrough of the whole system, run as each role in turn.
// Also captures the screenshots used in the PDF guide.
// Usage: node scripts/e2e.mjs [baseUrl] [shotsDir]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";

const BASE = process.argv[2] ?? "http://localhost:3100";
const SHOTS = process.argv[3] ?? "docs/shots";
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ar-EG", timezoneId: "Africa/Cairo" };
const DESKTOP = { viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2, locale: "ar-EG", timezoneId: "Africa/Cairo" };

let n = 0;
const log = (...a) => console.log(`[${String(++n).padStart(3, "0")}]`, ...a);
async function shot(page, name, full = false) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  // in full-page shots, let the bottom tab bar sit at the end of the page instead of floating mid-image
  if (full && page.viewportSize().width < 900)
    await page.addStyleTag({ content: ".shell{flex-direction:column} .main{width:100%;padding-bottom:0!important} .tabbar{position:static!important}" });
  await page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: full });
}
async function go(page, url) {
  await page.goto(BASE + url, { waitUntil: "networkidle" });
}
function expectNoError(page) {
  page.on("pageerror", (e) => { console.error("PAGE ERROR", e.message); process.exitCode = 1; });
}
async function session(username, password = "sondos123", opts = MOBILE) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  expectNoError(page);
  await go(page, "/login");
  await page.fill("input[name=username]", username);
  await page.fill("input[name=password]", password);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button:has-text('دخول')")]);
  return page;
}
async function submit(page, buttonText) {
  await Promise.all([page.waitForLoadState("networkidle"), page.click(`button:has-text("${buttonText}")`)]);
  await page.waitForTimeout(200);
}
/** Type a code into the scanner's manual field, wait for the server action to answer. */
async function scan(page, code) {
  const input = page.locator(".scanner .manual input").first();
  await input.fill(code);
  const resp = page.waitForResponse((r) => r.request().method() === "POST");
  await input.press("Enter");
  await resp;
  await page.waitForTimeout(120);
}
async function lastAlert(page) {
  // the scan result sits right after the scanner; otherwise the page message
  const scanMsg = page.locator(".scanner ~ .alert");
  const el = (await scanMsg.count()) ? scanMsg.first() : page.locator(".alert").first();
  return (await el.textContent().catch(() => ""))?.trim();
}
function assert(cond, msg) {
  if (!cond) { console.error("ASSERT FAILED:", msg); process.exitCode = 1; throw new Error(msg); }
}
async function approveAll(page, label) {
  await go(page, "/approvals");
  let guard = 0;
  while ((await page.locator("button:has-text('موافق')").count()) > 0 && guard++ < 20) {
    await submit(page, "موافق");
  }
  log(label, "approved pending requests");
}

/* ---------------- 1. first run ---------------- */
{
  const ctx = await browser.newContext(MOBILE);
  const page = await ctx.newPage();
  expectNoError(page);
  await go(page, "/");
  assert(page.url().includes("/setup"), "fresh install goes to setup");
  const people = [["حسن عبد الله", "hassan", 50], ["كريم سامي", "kareem", 25], ["مروان علي", "marwan", 25]];
  for (const [i, [name, user, share]] of people.entries()) {
    await page.fill(`input[name=name${i}]`, name);
    await page.fill(`input[name=user${i}]`, user);
    await page.fill(`input[name=pw${i}]`, "sondos123");
    await page.fill(`input[name=share${i}]`, String(share));
  }
  await shot(page, "01-setup", true);
  await submit(page, "ابدأ");
  log("setup done, logged in as", page.url());
  await ctx.close();
}

const kareem = await session("kareem", "sondos123", DESKTOP); // admin partner
const hassan = await session("hassan"); // factory owner, approver
const marwan = await session("marwan");

/* ---------------- 2. users ---------------- */
{
  const p = kareem;
  await go(p, "/settings");
  const staff = [["سامح", "sameh", "factory"], ["منة", "mena", "cashier"], ["يوسف", "youssef", "cashier"], ["نورهان", "nourhan", "moderator"]];
  for (const [name, user, role] of staff) {
    const box = p.locator("details:has(summary:has-text('مستخدم جديد'))");
    await box.locator("summary").click();
    await box.locator("input[name=name]").fill(name);
    await box.locator("input[name=username]").fill(user);
    await box.locator("input[name=password]").fill("sondos123");
    await box.locator("select[name=role]").selectOption(role);
    await Promise.all([p.waitForLoadState("networkidle"), box.locator("button:has-text('إضافة')").click()]);
    await p.waitForTimeout(200);
    assert((await lastAlert(p)).includes("اتضاف"), "user added " + user);
  }
  await p.fill("textarea[name=codes]", "WELCOME10 10\nEID20 20 2026-01-01 2027-12-31");
  await submit(p, "ابعت التعديل للموافقة");
  await shot(p, "40-settings", true);
  log("staff users created + discount policy proposed");
}

/* ---------------- 3. models ---------------- */
const MODELS = [
  ["DR012", "فستان كتان طويل", "فساتين", 800, "زيتي، أسود", "M, L, XL"],
  ["SH204", "قميص قطن واسع", "قمصان", 450, "أبيض، بيج", "M, L, XL"],
  ["PT118", "بنطلون كتان واسع", "بناطيل", 520, "زيتي، كحلي", "M, L, XL"],
  ["CD031", "كارديجان تريكو", "تريكو", 650, "بيج، رمادي", "M, L"],
];
{
  const p = kareem;
  for (const [i, [code, name, cat, fp, colors, sizes]] of MODELS.entries()) {
    await go(p, "/models/new");
    await p.fill("input[name=code]", code);
    await p.fill("input[name=name]", name);
    await p.fill("input[name=category]", cat);
    await p.fill("input[name=factory_price]", String(fp));
    await p.fill("input[name=colors]", colors);
    await p.fill("input[name=sizes]", sizes);
    if (i === 0) {
      const m = await session("kareem");
      await go(m, "/models/new");
      for (const [k, v] of [["code", code], ["name", name], ["category", cat], ["factory_price", fp], ["colors", colors], ["sizes", sizes]]) await m.fill(`[name=${k}]`, String(v));
      await shot(m, "05-model-new", true);
      await m.context().close();
    }
    await submit(p, "حفظ الموديل");
    assert(p.url().includes("/models/"), "model created " + code);
  }
  await go(p, "/models");
  await shot(p, "06-models-desktop");
  log("4 models created");
}

/* ---------------- 4. opening stock at the factory ---------------- */
const sameh = await session("sameh");
let pieces = []; // {code, name, color, size}
{
  const p = sameh;
  await go(p, "/production/new?kind=opening");
  for (const d of await p.locator("details").all()) await d.locator("summary").click();
  const inputs = p.locator("input[name^=qty_]");
  for (let i = 0; i < (await inputs.count()); i++) await inputs.nth(i).fill("3");
  await shot(p, "07-opening-new");
  await submit(p, "سجّل واطلع الأكواد");
  const batchUrl = new URL(p.url()).pathname;
  const batchId = batchUrl.split("/").pop();
  // read the codes from the label sheet, like the factory manager would see them
  const lbl = await p.context().newPage();
  await go(lbl, `/labels/${batchId}`);
  await shot(lbl, "08-labels-thermal");
  pieces = await lbl.$$eval(".lbl", (els) => els.map((e) => {
    const [name, cs] = e.querySelector(".m").innerHTML.replace(/<!-- -->/g, "").split("<br>");
    return { code: e.querySelector(".c").textContent.trim(), name, cs };
  }));
  await lbl.setViewportSize({ width: 820, height: 1100 });
  await go(lbl, `/labels/${batchId}?format=a4`);
  await shot(lbl, "09-labels-a4");
  await lbl.close();
  log("opening batch", batchId, "with", pieces.length, "pieces");
  assert(pieces.length === 66, "66 pieces expected");
  await go(p, batchUrl);
  for (const [i, pc] of pieces.entries()) {
    await scan(p, pc.code);
    if (i === 9) await shot(p, "10-batch-scanning");
  }
  await scan(p, pieces[0].code); // duplicate must be refused
  assert((await lastAlert(p)).includes("قبل كده"), "duplicate scan refused");
  await go(p, batchUrl);
  await submit(p, "ابعت للاعتماد");
  await shot(p, "11-batch-done", true);
  log("all pieces confirmed by scan, opening approval requested");
}

/* ---------------- 5. three-partner approvals ---------------- */
await go(hassan, "/approvals");
await shot(hassan, "12-approvals", true);
await approveAll(hassan, "hassan");
await approveAll(marwan, "marwan");
await approveAll(kareem, "kareem");
await go(kareem, "/approvals");
await shot(kareem, "13-approvals-history-desktop");

/* ---------------- 6. transfer factory -> store ---------------- */
const byModel = (prefix) => pieces.filter((x) => x.name === prefix);
const toStore = [...byModel("فستان كتان طويل").slice(0, 12), ...byModel("قميص قطن واسع").slice(0, 12)];
const mena = await session("mena");
let transferUrl;
{
  const p = sameh;
  await go(p, "/transfers");
  await submit(p, "تحويل جديد للستور");
  transferUrl = new URL(p.url()).pathname;
  for (const pc of toStore) await scan(p, pc.code);
  await scan(p, toStore[0].code); // re-scan: already in this transfer -> refused
  assert((await lastAlert(p)).includes("متسجلة في التحويل"), "double scan refused");
  // a wrong scan is taken back out with ×, and the piece is back in the factory
  const extra = pieces.find((x) => !toStore.includes(x) && x.name === "فستان كتان طويل");
  await scan(p, extra.code);
  await Promise.all([p.waitForResponse((r) => r.request().method() === "POST"), p.click(`button[aria-label='شيل ${extra.code}']`)]);
  await p.waitForTimeout(150);
  assert((await lastAlert(p)).includes("اتشالت"), "wrong scan removed from draft");
  await go(p, "/transfers");
  await submit(p, "تحويل جديد للستور"); // an open draft exists -> same transfer, no empty one
  assert(new URL(p.url()).pathname === transferUrl, "reuses the open draft");
  await shot(p, "14-transfer-scan");
  await submit(p, "خرّج التحويل");
  // the factory can't receive what it sent
  await go(p, transferUrl);
  assert((await p.locator(".scanner").count()) === 0, "sender has no receive scanner");
  log("transfer sent with", toStore.length, "pieces (double scan refused, wrong scan removed)");
}
{
  const p = mena;
  await go(p, "/");
  assert(new URL(p.url()).pathname === "/pos", "cashier lands on the till");
  await shot(p, "15-cashier-home");
  await go(p, "/transfers");
  await shot(p, "15b-transfers-waiting");
  await go(p, transferUrl);
  for (const pc of toStore.slice(0, 23)) await scan(p, pc.code);
  await shot(p, "16-transfer-receive");
  await submit(p, "اقفل الاستلام"); // with a shortage and no note -> refused
  assert((await lastAlert(p)).includes("اكتب إيه اللي حصل"), "shortage needs a note");
  await p.fill("input[name=note]", "الكرتونة وصلت مفتوحة");
  await submit(p, "اقفل الاستلام");
  await shot(p, "17-transfer-diff", true);
  assert((await p.content()).includes("القطع الناقصة"), "transfer shows shortage");
  log("store received 23 of 24 (one missing on purpose, sent for a decision)");
}
const inStore = toStore.slice(0, 23);

/* ---------------- 7. POS sale ---------------- */
let saleUrl;
{
  const p = mena;
  await go(p, "/pos");
  await scan(p, inStore[0].code);
  await scan(p, inStore[13].code);
  await scan(p, pieces.find((x) => !toStore.includes(x)).code); // factory piece: refused at store
  assert((await lastAlert(p)).includes("مش متاحة"), "factory piece refused at POS");
  await p.click("summary:has-text('بيانات العميل')");
  await p.fill("input[placeholder='01xxxxxxxxx']", "01012345678");
  await p.fill("label:has-text('الاسم') input", "سارة محمود");
  await shot(p, "18-pos", true);
  await Promise.all([p.waitForURL(/\/sales\/\d+/), p.click("button:has-text('تأكيد البيع')")]);
  saleUrl = new URL(p.url()).pathname;
  await shot(p, "19-receipt", true);
  log("sale", saleUrl);
}
/* POS with a discount that needs approval */
{
  const p = mena;
  await go(p, "/pos");
  await scan(p, inStore[1].code);
  await p.click("summary:has-text('خصم')");
  await p.click("button:has-text('طلب موافقة')");
  await p.fill("input[placeholder='قيمة الخصم ج.م']", "100");
  await p.fill("input[placeholder='السبب']", "عميلة دايمة");
  await p.click("button:has-text('ابعت للمسؤول')");
  await p.waitForSelector("text=مستني موافقة المسؤول");
  await shot(p, "20-pos-discount-wait", true);
  await approveAll(hassan, "hassan (discount)");
  await p.waitForSelector("text=المسؤول وافق", { timeout: 15000 });
  await p.click("button:has-text('إنستاباي')");
  await Promise.all([p.waitForURL(/\/sales\/\d+/), p.click("button:has-text('تأكيد البيع')")]);
  log("discounted sale done");
}
/* Exchange within 48h for a cheaper piece -> store credit */
{
  const p = mena;
  await go(p, "/exchange");
  await scan(p, inStore[0].code); // dress sold earlier
  await scan(p, inStore[14].code); // a shirt, cheaper
  await shot(p, "21-exchange", true);
  await Promise.all([p.waitForURL(/\/sales\/\d+/), p.click("button:has-text('تأكيد الاستبدال')")]);
  log("exchange done");
  await go(p, "/sales");
  await shot(p, "22-sales-day", true);
}

/* ---------------- 8. online orders ---------------- */
const nourhan = await session("nourhan");
const orderUrls = [];
{
  const p = nourhan;
  const customers = [["هبة سعيد", "01122233344", "الجيزة", "6 أكتوبر، الحي السابع، عمارة 12"], ["رنا خالد", "01233344455", "الإسكندرية", "سموحة، شارع فوزي معاذ"], ["دينا فؤاد", "01544455566", "المنصورة", "شارع الجمهورية"]];
  for (const [i, [name, phone, gov, addr]] of customers.entries()) {
    await go(p, "/orders/new");
    await p.fill("input[name=customer_name]", name);
    await p.fill("input[name=phone]", phone);
    await p.selectOption("select[name=governorate]", gov === "المنصورة" ? "الدقهلية" : gov);
    await p.fill("textarea[name=address]", addr);
    const opts = await p.locator("select:not([name]) option:not([disabled])").allTextContents();
    const want = [["بنطلون كتان واسع · زيتي · L", "كارديجان تريكو · بيج · M"], ["بنطلون كتان واسع · كحلي · M"], ["فستان كتان طويل · أسود · XL"]][i];
    for (const w of want) {
      const label = opts.find((o) => o.startsWith(w));
      // retry until the page is hydrated and React picked up the selection
      for (let t = 0; t < 20; t++) {
        await p.selectOption("select:not([name])", { label });
        if (await p.locator("button:has-text('إضافة')").isEnabled()) break;
        await p.waitForTimeout(250);
      }
      await p.click("button:has-text('إضافة')");
    }
    if (i === 0) await shot(p, "23-order-new", true);
    await submit(p, "سجّل الأوردر");
    assert(/\/orders\/\d+/.test(p.url()), "order created");
    orderUrls.push(new URL(p.url()).pathname);
  }
  await go(p, "/");
  await shot(p, "24-moderator-home");
  log("3 online orders created");
}
{
  const p = sameh;
  const available = (name, cs) => pieces.filter((x) => !toStore.includes(x) && x.name === name && x.cs === cs && !x.used);
  const plan = [[["بنطلون كتان واسع", "زيتي · L"], ["كارديجان تريكو", "بيج · M"]], [["بنطلون كتان واسع", "كحلي · M"]], [["فستان كتان طويل", "أسود · XL"]]];
  for (const [i, url] of orderUrls.entries()) {
    await go(p, url);
    for (const [name, cs] of plan[i]) {
      const pc = available(name, cs)[0];
      assert(pc, `piece available for ${name} ${cs}`);
      pc.used = true;
      await scan(p, pc.code);
    }
    if (i === 0) await shot(p, "25-order-pick", true);
  }
  await go(p, "/shipping");
  await submit(p, "اعمل كشف تسليم");
  await shot(p, "26-shipping-manifest-created", true);
  const manifestHref = await p.locator("a[href^='/manifest/']").getAttribute("href");
  const mp = await p.context().newPage();
  await mp.setViewportSize({ width: 900, height: 1100 });
  await go(mp, manifestHref);
  await shot(mp, "27-manifest-print");
  await mp.close();
  // courier sheet comes back
  await go(p, "/shipping");
  await p.fill("textarea[name=sheet]", "O-000001 اتسلم\nO-000002 مرفوض العميل مش بيرد\nO-000003 اتسلم");
  await submit(p, "حدّث الحالات");
  assert((await lastAlert(p)).includes("اتحدث 3"), "3 orders updated from sheet");
  // refused order: pieces return to the factory by scan
  await go(p, orderUrls[1]);
  await shot(p, "28-order-refused", true);
  const refusedPiece = pieces.find((x) => x.used && x.name === "بنطلون كتان واسع" && x.cs === "كحلي · M");
  await scan(p, refusedPiece.code);
  // settle with the courier
  await go(p, "/shipping");
  await shot(p, "29-shipping-settle", true);
  await submit(p, "سجّل التسوية");
  assert((await lastAlert(p)).includes("التسوية اتسجلت"), "settlement recorded");
  log("online: picked, shipped, delivered/refused, returned, settled");
}

/* ---------------- 9. wholesale ---------------- */
{
  const p = kareem;
  await go(p, "/wholesale");
  await p.click("summary:has-text('تاجر جديد')");
  await p.fill("input[name=name]", "محلات النور");
  await p.fill("input[name=phone]", "01000011122");
  await p.fill("input[name=city]", "طنطا");
  await p.fill("input[name=credit_limit]", "20000");
  await submit(p, "إضافة");
  const merchantUrl = new URL(p.url()).pathname;
  const s = sameh;
  await go(s, merchantUrl.replace(/\/wholesale\/merchants\/(\d+)/, "/wholesale/orders/new?merchant=$1"));
  const ptRow = s.locator("tr", { hasText: "بنطلون كتان واسع" });
  await ptRow.locator("input[name^=qty_]").fill("4");
  await ptRow.locator("input[name^=price_]").fill("600");
  const shRow = s.locator("tr", { hasText: "قميص قطن واسع" });
  await shRow.locator("input[name^=qty_]").fill("2");
  await shRow.locator("input[name^=price_]").fill("520");
  await s.fill("input[name=due_date]", "2027-01-20");
  await s.fill("input[name=notes]", "نص مقدم والباقي خلال 30 يوم");
  await shot(s, "30-wholesale-quote", true);
  await submit(s, "ابعت عرض السعر للموافقة");
  const wsUrl = new URL(s.url()).pathname;
  await approveAll(hassan, "hassan (wholesale)");
  await go(s, wsUrl);
  const pts = pieces.filter((x) => !toStore.includes(x) && !x.used && x.name === "بنطلون كتان واسع").slice(0, 4);
  const shs = pieces.filter((x) => !toStore.includes(x) && !x.used && x.name === "قميص قطن واسع").slice(0, 2);
  for (const pc of [...pts, ...shs]) { pc.used = true; await scan(s, pc.code); }
  await s.fill("input[name=deposit]", "1720");
  await submit(s, "سلّم");
  await s.fill("input[name=amount]", "860");
  await s.fill("input[name=note]", "دفعة تانية");
  await submit(s, "سجّل");
  await shot(s, "31-wholesale-order", true);
  await go(p, "/wholesale");
  await shot(p, "32-wholesale-desktop");
  log("wholesale order approved, dispatched by scan, 2 payments");
}

/* ---------------- 10. defects, stocktake ---------------- */
{
  const p = mena;
  const pc = inStore[5];
  await go(p, `/pieces/${pc.code}`);
  await p.click("summary:has-text('حوّلها سكند')");
  await p.fill("input[name=price]", "850");
  await p.fill("input[name=reason]", "خيط مفكوك في الكم");
  await submit(p, "ابعت للموافقة");
  await approveAll(hassan, "hassan (second)");
  await go(p, `/pieces/${pc.code}`);
  await shot(p, "33-piece-history", true);
  // stocktake in the store: skip one piece on purpose
  await go(p, "/stocktake");
  await submit(p, "ابدأ جرد");
  const st = new URL(p.url()).pathname;
  const onShelf = inStore.filter((_, i) => ![1, 13, 14].includes(i));
  for (const pc2 of onShelf.slice(0, -1)) await scan(p, pc2.code);
  await shot(p, "34-stocktake", true);
  await submit(p, "اقفل الجرد");
  await go(p, st);
  await shot(p, "35-stocktake-result", true);
  log("second-grade approved, stocktake done with a shortage");
}

/* ---------------- 10b. store returns a piece to the factory ---------------- */
{
  const p = mena;
  const pc = inStore[7];
  await go(p, "/transfers");
  await p.click("summary:has-text('رجّع بضاعة للمصنع')");
  await p.selectOption("select[name=reason]", "عيب في القطعة");
  await submit(p, "افتح مرتجع");
  const back = new URL(p.url()).pathname;
  await scan(p, pc.code);
  await submit(p, "خرّج التحويل");
  await go(sameh, "/transfers");
  assert((await sameh.content()).includes("مستني استلامك"), "factory sees the incoming return");
  await shot(sameh, "17b-factory-transfers");
  await go(sameh, back);
  await scan(sameh, pc.code);
  await submit(sameh, "اقفل الاستلام");
  await shot(sameh, "17c-return-received", true);
  assert((await sameh.content()).includes("وصل كامل"), "return received in full");
  log("store returned", pc.code, "to the factory with a reason");
}

/* ---------------- 11. partner views ---------------- */
{
  await go(hassan, "/");
  await shot(hassan, "02-partner-home", true);
  await go(sameh, "/");
  await shot(sameh, "03-factory-home");
  await go(kareem, "/");
  await shot(kareem, "04-partner-home-desktop");
  await go(kareem, "/inventory");
  await shot(kareem, "36-inventory-desktop");
  await go(kareem, "/profits");
  await shot(kareem, "37-profits-desktop", true);
  await go(kareem, "/shares");
  await shot(kareem, "37c-shares-desktop", true);
  await go(hassan, "/shares"); // not an admin: must be sent away
  assert(!hassan.url().includes("/shares"), "profit split hidden from non-admin partner");
  assert(!(await hassan.content()).includes("تقسيم الأرباح"), "split link hidden from non-admin");
  await go(hassan, "/profits");
  await shot(hassan, "37b-profits-mobile", true);
  await go(kareem, "/reports");
  await shot(kareem, "38-reports-desktop", true);
  await go(kareem, "/audit");
  await shot(kareem, "39-audit-desktop");
  await go(hassan, "/scan");
  await shot(hassan, "41-scan");
  await go(hassan, "/menu");
  await shot(hassan, "42-menu", true);
  const pub = await browser.newContext(MOBILE);
  const pp = await pub.newPage();
  await go(pp, `/p/${inStore[3].code}`);
  await shot(pp, "43-public-verify");
  await go(pp, `/p/SND-999999`);
  await shot(pp, "44-public-fake");
  await go(pp, "/login");
  await shot(pp, "00-login");
  await go(mena, saleUrl);
  const key = await mena.locator("a:has-text('لينك الفاتورة')").getAttribute("href");
  await go(pp, key);
  await shot(pp, "45-public-receipt", true);
  await pub.close();
  log("partner views captured");
}

/* ---------------- 12. numbers check ---------------- */
{
  const p = kareem;
  await go(p, "/profits");
  const txt = await p.locator(".stat").nth(2).textContent();
  log("profit card:", txt);
}

await browser.close();
console.log(process.exitCode ? "E2E FAILED" : "E2E PASSED");
