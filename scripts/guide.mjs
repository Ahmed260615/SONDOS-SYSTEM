// Builds the illustrated guide: docs/sondos-guide.pdf (and docs/guide.html)
// Usage: node scripts/guide.mjs   (needs docs/shots from scripts/e2e.mjs)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chapters } from "../docs/guide-content.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const font = (f) => pathToFileURL(path.join(root, "public/fonts", f)).href;
const shot = (s) => pathToFileURL(path.join(root, "docs/shots", s + ".png")).href;
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
const today = new Date().toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" });

const css = `
@font-face { font-family: Bukra; src: url(${font("Bukra-Light.ttf")}); font-weight: 300; }
@font-face { font-family: Bukra; src: url(${font("Bukra-Regular.ttf")}); font-weight: 400; }
@font-face { font-family: Bukra; src: url(${font("Bukra-Bold.ttf")}); font-weight: 700; }
@font-face { font-family: Cairo; src: url(${font("Cairo-Variable.ttf")}); font-weight: 200 1000; }
@page { size: A4; margin: 16mm 15mm 18mm; }
:root { --olive: #4a5632; --deep: #36401f; --tint: #e5e8d9; --ink: #1e211b; --muted: #6b6f63; --line: #dcd8cc; --soft: #ebe8df; --bg: #f6f4ee; }
* { box-sizing: border-box; }
html, body { margin: 0; width: 100%; overflow-wrap: anywhere; color: var(--ink); font-family: Cairo, sans-serif; font-size: 10.5pt; line-height: 1.75; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h1, h2, h3, .head { font-family: Bukra, Cairo, sans-serif; }
.cover { height: 258mm; display: flex; flex-direction: column; justify-content: space-between; background: var(--bg); padding: 26mm 16mm 18mm; border-radius: 3mm; page-break-after: always; overflow: hidden; }
.cover .brand { font-family: Bukra; font-weight: 700; font-size: 66pt; color: var(--deep); line-height: 1; }
.cover h1 { font-weight: 400; font-size: 24pt; margin: 14mm 0 4mm; }
.cover p { color: var(--muted); font-size: 12pt; max-width: 120mm; margin: 0; }
.cover .rule { height: 1px; background: var(--line); margin: 8mm 0; }
.cover .meta { display: flex; gap: 14mm; font-size: 10pt; color: var(--muted); }
.cover .meta b { display: block; color: var(--ink); font-weight: 600; }
.chap { page-break-before: always; }
.kicker { font-size: 9pt; font-weight: 700; color: var(--olive); letter-spacing: .02em; }
h2.ct { font-size: 22pt; font-weight: 700; margin: 2mm 0 2mm; color: var(--ink); }
.lead { color: var(--muted); font-size: 11pt; margin: 0 0 8mm; max-width: 150mm; }
.screen { display: grid; grid-template-columns: 52mm minmax(0, 1fr); gap: 9mm; padding: 6mm 0; border-top: 1px solid var(--soft); break-inside: avoid; }
.screen.wide { display: block; }
.phone { width: 52mm; border: 1px solid var(--line); border-radius: 5mm; overflow: hidden; background: #fff; align-self: start; }
.phone img { width: 100%; display: block; max-height: 104mm; object-fit: cover; object-position: top; }
.wideimg { border: 1px solid var(--line); border-radius: 2mm; overflow: hidden; margin-bottom: 5mm; }
.wideimg img { width: 100%; display: block; max-height: 96mm; object-fit: cover; object-position: top; }
.screen h3 { font-size: 14pt; font-weight: 700; margin: 0 0 1mm; }
.who { display: inline-block; font-size: 8.5pt; font-weight: 700; color: var(--deep); background: var(--tint); padding: 0 2.5mm; border-radius: 1mm; margin-bottom: 3mm; }
.lbl { font-size: 8.5pt; font-weight: 700; color: var(--muted); margin-top: 3mm; }
.screen p { margin: 0; }
.tip { margin-top: 3.5mm; border-inline-start: 2px solid var(--olive); padding: 1.5mm 3.5mm; background: var(--bg); font-size: 9.8pt; }
.wide .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; }
table { width: 100%; border-collapse: collapse; font-size: 10pt; }
th { text-align: start; font-size: 8.5pt; color: var(--muted); padding: 2mm; border-bottom: 1px solid var(--line); }
td { padding: 2.4mm 2mm; border-bottom: 1px solid var(--soft); vertical-align: top; }
.flow { display: flex; flex-wrap: wrap; gap: 2.5mm; align-items: center; margin: 4mm 0 8mm; }
.flow .b { border: 1px solid var(--line); background: #fff; border-radius: 1.5mm; padding: 2mm 3.5mm; font-size: 9.5pt; font-weight: 600; }
.flow .b.on { background: var(--tint); border-color: var(--olive); color: var(--deep); }
.flow .a { color: var(--muted); }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm 9mm; }
.box { border: 1px solid var(--line); border-radius: 2mm; padding: 4.5mm 5mm; break-inside: avoid; }
.box h4 { font-family: Bukra; font-size: 12pt; margin: 0 0 1.5mm; }
.box p, .box li { font-size: 10pt; color: #3a3d35; }
.box ul { margin: 0; padding-inline-start: 5mm; }
.big { font-family: Bukra; font-weight: 300; font-size: 26pt; color: var(--deep); line-height: 1.1; }
.sec { margin-top: 9mm; }
h3.s { font-size: 14pt; margin: 0 0 3mm; }
`;

const screenHtml = (s) => {
  const text = `
    <h3>${esc(s.title)}</h3>
    <span class="who">${esc(s.who)}</span>
    <div class="lbl">بتعمل إيه</div><p>${esc(s.does)}</p>
    ${s.next ? `<div class="lbl">بتسلّم لإيه</div><p>${esc(s.next)}</p>` : ""}
    ${s.notes ? `<div class="tip">${esc(s.notes)}</div>` : ""}`;
  if (!fs.existsSync(path.join(root, "docs/shots", s.shot + ".png"))) console.warn("missing shot", s.shot);
  return s.wide
    ? `<section class="screen wide"><div class="wideimg"><img src="${shot(s.shot)}"></div><div>${text}</div></section>`
    : `<section class="screen"><div class="phone"><img src="${shot(s.shot)}"></div><div>${text}</div></section>`;
};

const overview = `
<div class="chap" style="page-break-before:auto">
  <div class="kicker">الفكرة في صفحة</div>
  <h2 class="ct">كل قطعة ليها رقم، وكل حركة ليها سكان</h2>
  <p class="lead">السيستم مبني على قاعدة واحدة: القطعة مش بتتحرك من مكان لمكان، ولا بتتباع، ولا بترجع، إلا بسكان لكودها. وبالتالي في أي لحظة معروف كل قطعة فين، ومين حرّكها، واتباعت بكام.</p>
  <div class="flow">
    <span class="b on">اتعملت في المصنع</span><span class="a">←</span><span class="b">ليبل + QR</span><span class="a">←</span><span class="b on">سكان: دخلت المخزن</span><span class="a">←</span>
    <span class="b">تحويل للستور</span><span class="a">/</span><span class="b">أوردر أونلاين</span><span class="a">/</span><span class="b">أوردر جملة</span><span class="a">←</span><span class="b on">اتباعت</span><span class="a">←</span><span class="b">الفلوس اتحصّلت</span><span class="a">←</span><span class="b on">الربح اتقسم</span>
  </div>
  <h3 class="s">مين بيعمل إيه</h3>
  <table>
    <tr><th>الدور</th><th>العدد</th><th>بيعمل إيه في السيستم</th></tr>
    <tr><td><b>مسؤول المصنع</b></td><td>1</td><td>يسجل الإنتاج ويطبع الليبلز ويأكد بالسكان، يحوّل للستور، يجهّز أوردرات الأونلاين والجملة بالسكان، يسلّم لشركة الشحن، يستلم المرتجعات.</td></tr>
    <tr><td><b>الكاشير</b></td><td>2</td><td>يستلم التحويلات بالسكان، يبيع، يستبدل خلال 48 ساعة، يطلب موافقة على أي خصم.</td></tr>
    <tr><td><b>الموديريتور</b></td><td>1</td><td>تدخل أوردرات السوشيال وتتابع حالتها. مابتلمسش المخزن.</td></tr>
    <tr><td><b>الشركاء</b></td><td>3</td><td>يشوفوا كل حاجة لحظياً، يوافقوا على الطلبات، ويقفلوا الشهر. تقسيم الربح (50 / 25 / 25) في سكشن لوحده للأدمنز بس.</td></tr>
  </table>
  <div class="grid2 sec">
    <div class="box"><h4>الربح بيتحسب امتى؟</h4><p>لما الفلوس تتحصّل فعلاً. الستور فوراً، والأونلاين لما شركة الشحن تورّد، والجملة مع كل دفعة بنفس نسبتها.</p></div>
    <div class="box"><h4>ربح القطعة</h4><p>سعر البيع الفعلي − سعر المصنع. ومنه 50% لصاحب المصنع و25% لكل شريك ممول. الخصم وشحن المرفوض بيتخصموا من الربح المشترك.</p></div>
  </div>
</div>`;

const summary = `
<div class="chap">
  <div class="kicker">في الآخر</div>
  <h2 class="ct">السيستم بيعمل إيه، وإزاي، واشمعنى</h2>
  <p class="lead">ملخص لكل حاجة فوق، وليه اتعملت بالشكل ده.</p>
  <div class="grid2">
    <div class="box"><h4>بيعمل إيه</h4><ul>
      <li>بيدّي كل قطعة رقم فريد من أول ما تخلص في المصنع.</li>
      <li>بيعرف كل قطعة فين: المصنع، الستور، في الطريق، مع شركة الشحن، عند تاجر، اتباعت.</li>
      <li>بيبيع في الستور، ويدخل أوردرات الأونلاين، ويدير الجملة بالدفعات.</li>
      <li>بيحسب ربح كل قطعة ويقسمه على التلاتة آخر كل شهر.</li>
    </ul></div>
    <div class="box"><h4>إزاي</h4><ul>
      <li>أبلكيشن ويب على الموبايل، من غير ما ينزل على المتاجر.</li>
      <li>كاميرا الموبايل هي الباركود ريدر.</li>
      <li>طابعة ليبل بلوتوث في المصنع، وطابعة إيصالات 58 مم في الستور.</li>
      <li>قاعدة بيانات واحدة للمكانين، فالأرقام دايماً لحظية ومتطابقة.</li>
    </ul></div>
    <div class="box"><h4>اشمعنى كود لكل قطعة؟</h4><p>عشان التتبع الحقيقي بيبقى على مستوى القطعة مش الموديل. لو قطعة اختفت، أو رجعت في استبدال، أو اتشحنت لعميل، تعرفها هي بالذات. ونفس الكود بيقفل باب الاستبدال المضروب، وبيثبت للعميل إن المنتج أصلي.</p></div>
    <div class="box"><h4>اشمعنى الطرف التاني بيأكد؟</h4><p>المصنع بيبعت والستور بيستلم، المصنع بيشحن والمرتجع لازم يرجع بالسكان. مفيش رقم بيعتمد على كلمة شخص واحد، فأي فرق بيبان في ساعتها.</p></div>
    <div class="box"><h4>اشمعنى الموافقات؟</h4><p>عشان مفيش قرار بيأثر على فلوس الشراكة يتاخد من دماغ حد. الحاجات اليومية بشريك واحد عشان الشغل مايقفش، والحاجات الكبيرة (سعر المصنع، تقفيل الشهر) بالتلاتة.</p></div>
    <div class="box"><h4>اشمعنى الربح بعد التحصيل؟</h4><p>عشان محدش يقسم فلوس لسه في إيد شركة الشحن أو تاجر. اللي اتقسم اتقبض، والباقي ظاهر لوحده لحد ما يوصل.</p></div>
    <div class="box"><h4>اشمعنى السجل مايتمسحش؟</h4><p>السيرفر تحت إيد الشريكين الممولين. السجل المقفول ده ضمان لصاحب المصنع إن مفيش رقم اتلعب فيه، وضمان ليكم إنتو كمان لو حصل أي خلاف.</p></div>
    <div class="box"><h4>الخطوات الجاية</h4><ul>
      <li>عمل حساب Supabase ورفع السيستم على Vercel بالدومين.</li>
      <li>شرا طابعة الليبل البلوتوث وطابعة الإيصالات، وموبايل أندرويد للمصنع.</li>
      <li>تصميم التيكت الجديد بمكان لستيكر الـ QR.</li>
      <li>الجرد الافتتاحي واعتماده من التلاتة، وبعدها التشغيل.</li>
      <li>بعد 3 شهور: ربط Shopify أو EasyOrders بالـ SKU. وبعدين: تتبع مراحل الإنتاج.</li>
    </ul></div>
  </div>
</div>`;

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>سندس · دليل السيستم</title><style>${css}</style></head><body>
<div class="cover">
  <div><div class="brand">سندس</div><h1>دليل نظام تتبع القطع</h1><p>رحلة كاملة في السيستم من أول ليبل بيتطبع في المصنع لحد تقسيم الربح آخر الشهر، شاشة بشاشة.</p></div>
  <div><div class="rule"></div><div class="meta"><div><b>${today}</b>التاريخ</div><div><b>${chapters.reduce((s, c) => s + c.screens.length, 0)} شاشة</b>في الدليل</div><div><b>المصنع · الستور · الأونلاين · الجملة</b>القنوات</div></div></div>
</div>
${overview}
${chapters.map((c, i) => `
<div class="chap">
  <div class="kicker">${String(i + 1).padStart(2, "0")}</div>
  <h2 class="ct">${esc(c.title)}</h2>
  ${c.intro ? `<p class="lead">${esc(c.intro)}</p>` : ""}
  ${c.screens.map(screenHtml).join("")}
</div>`).join("")}
${summary}
</body></html>`;

fs.writeFileSync(path.join(root, "docs/guide.html"), html);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(path.join(root, "docs/guide.html")).href, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.pdf({
  path: path.join(root, "docs/sondos-guide.pdf"),
  format: "A4",
  printBackground: true,
  preferCSSPageSize: true,
  displayHeaderFooter: true,
  headerTemplate: "<span></span>",
  footerTemplate: `<div style="width:100%;font-size:8px;color:#8a8d82;padding:0 15mm;display:flex;justify-content:space-between;font-family:sans-serif"><span>Sondos · tracking system guide</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
});
await browser.close();
console.log("written docs/sondos-guide.pdf");
