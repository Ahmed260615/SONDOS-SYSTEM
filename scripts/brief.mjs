// Short overview of the Sondos tracking system (5-6 pages): docs/sondos-brief.pdf
// Usage: node scripts/brief.mjs   (uses a few screenshots from docs/shots, made by scripts/e2e.mjs)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const font = (f) => pathToFileURL(path.join(root, "public/fonts", f)).href;
const shot = (s) => pathToFileURL(path.join(root, "docs/shots", s + ".png")).href;
const month = new Date().toLocaleDateString("ar-EG", { month: "long", year: "numeric" });

const css = `
@font-face { font-family: Bukra; src: url(${font("Bukra-Light.ttf")}); font-weight: 300; }
@font-face { font-family: Bukra; src: url(${font("Bukra-Regular.ttf")}); font-weight: 400; }
@font-face { font-family: Bukra; src: url(${font("Bukra-Bold.ttf")}); font-weight: 700; }
@font-face { font-family: Cairo; src: url(${font("Cairo-Variable.ttf")}); font-weight: 200 1000; }
@page { size: A4; margin: 15mm 15mm 16mm; }
:root { --olive: #4a5632; --deep: #36401f; --tint: #e5e8d9; --ink: #1e211b; --muted: #6b6f63; --line: #dcd8cc; --soft: #ebe8df; --bg: #f6f4ee; }
* { box-sizing: border-box; }
html, body { margin: 0; color: var(--ink); font-family: Cairo, sans-serif; font-size: 10.5pt; line-height: 1.7; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h1, h2, h3, h4 { font-family: Bukra, Cairo, sans-serif; }
.page { height: 266mm; page-break-after: always; overflow: hidden; position: relative; }
.page:last-child { page-break-after: auto; }
.kicker { font-size: 9pt; font-weight: 700; color: var(--olive); }
h2 { font-size: 21pt; font-weight: 700; margin: 1mm 0 2mm; }
.lead { color: var(--muted); font-size: 11pt; margin: 0 0 7mm; }
p { margin: 0 0 2mm; }
.pn { position: absolute; bottom: 0; inset-inline-start: 0; font-size: 8pt; color: var(--muted); }

/* cover */
.cover { background: var(--bg); border-radius: 3mm; padding: 24mm 16mm 16mm; display: flex; flex-direction: column; justify-content: space-between; }
.mark { width: 22mm; height: 22mm; border-radius: 5mm; background: var(--olive); color: var(--bg); display: grid; place-items: center; font: 700 34pt Bukra; }
.cover .brand { font: 700 60pt Bukra; color: var(--deep); line-height: 1; margin-top: 12mm; }
.cover h1 { font-weight: 400; font-size: 22pt; margin: 6mm 0 5mm; }
.cover p { color: var(--muted); font-size: 12pt; max-width: 135mm; }
.cover .rule { height: 1px; background: var(--line); margin: 6mm 0; }
.cover .meta { display: flex; gap: 12mm; font-size: 10pt; color: var(--muted); }
.cover .meta b { display: block; color: var(--ink); }

/* blocks */
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm 7mm; }
.grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; }
.box { border: 1px solid var(--line); border-radius: 2mm; padding: 4mm 4.5mm; break-inside: avoid; }
.box h4 { font-size: 12pt; margin: 0 0 1.5mm; }
.box p, .box li { font-size: 9.8pt; color: #3a3d35; }
.box ul { margin: 0; padding-inline-start: 4.5mm; }
.box.tint { background: var(--bg); border-color: var(--soft); }
.big { font: 300 24pt/1.1 Bukra; color: var(--deep); }
.flow { display: flex; flex-wrap: wrap; gap: 2mm; align-items: center; margin: 3mm 0 7mm; }
.flow .b { border: 1px solid var(--line); background: #fff; border-radius: 1.5mm; padding: 1.5mm 3mm; font-size: 9.5pt; font-weight: 600; }
.flow .b.on { background: var(--tint); border-color: var(--olive); color: var(--deep); }
.flow .a { color: var(--muted); }
h3 { font-size: 13.5pt; margin: 7mm 0 3mm; }

/* roles */
.role { display: grid; grid-template-columns: 30mm minmax(0, 1fr); gap: 6mm; padding: 4.2mm 0; border-top: 1px solid var(--soft); }
.role .ph { width: 30mm; height: 52mm; border: 1px solid var(--line); border-radius: 3.5mm; overflow: hidden; background: #fff; }
.role .ph img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; }
.role h4 { font-size: 13pt; margin: 0 0 1mm; }
.role .tag { display: inline-block; font-size: 8.5pt; font-weight: 700; color: var(--deep); background: var(--tint); padding: 0 2.5mm; border-radius: 1mm; margin-bottom: 2mm; }
.role .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; font-size: 9.6pt; }
.role .cols b { display: block; font-size: 8.5pt; color: var(--muted); }
.role ul { margin: 0; padding-inline-start: 4mm; }

/* steps */
.steps { counter-reset: s; display: grid; gap: 0; }
.step { display: grid; grid-template-columns: 10mm minmax(0, 1fr); gap: 4mm; padding: 3mm 0; border-top: 1px solid var(--soft); }
.step::before { counter-increment: s; content: counter(s); width: 8mm; height: 8mm; border-radius: 50%; background: var(--olive); color: var(--bg); display: grid; place-items: center; font: 700 10pt Bukra; }
.step b { display: block; font-size: 11pt; }
.step span { font-size: 9.6pt; color: #3a3d35; }

/* connections diagram */
.net { display: grid; grid-template-columns: 1fr 46mm 1fr; gap: 5mm; align-items: center; margin: 2mm 0 6mm; }
.core { background: var(--olive); color: var(--bg); border-radius: 3mm; padding: 6mm 4mm; text-align: center; }
.core b { font: 700 15pt Bukra; display: block; }
.core span { font-size: 9pt; opacity: .85; }
.side { display: grid; gap: 3mm; }
.node { border: 1px solid var(--line); border-radius: 2mm; padding: 2.5mm 3.5mm; font-size: 9.4pt; background: #fff; position: relative; }
.node b { display: block; font-size: 10pt; }
.node small { color: var(--muted); }
table { width: 100%; border-collapse: collapse; font-size: 9.6pt; }
th { text-align: start; font-size: 8.5pt; color: var(--muted); padding: 1.8mm 2mm; border-bottom: 1px solid var(--line); }
td { padding: 2mm; border-bottom: 1px solid var(--soft); vertical-align: top; }
`;

const role = (img, name, tag, does, sees, cant) => `
  <div class="role">
    <div class="ph"><img src="${shot(img)}"></div>
    <div>
      <h4>${name}</h4><span class="tag">${tag}</span>
      <div class="cols">
        <div><b>بيعمل إيه</b><ul>${does.map((x) => `<li>${x}</li>`).join("")}</ul></div>
        <div><b>بيشوف إيه · ومايقدرش يعمل إيه</b><ul>${sees.map((x) => `<li>${x}</li>`).join("")}${cant.map((x) => `<li>${x}</li>`).join("")}</ul></div>
      </div>
    </div>
  </div>`;

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>${css}</style></head><body>

<!-- 1. cover -->
<section class="page cover">
  <div>
    <div class="mark">س</div>
    <div class="brand">سندس</div>
    <h1>نظام تتبع القطع</h1>
    <p>كل قطعة بتخرج من المصنع ليها كود QR خاص بيها. من ساعة ما تتعمل لحد ما تتباع وفلوسها تتحصّل، كل خطوة بتتسجل بسكان: فين، ومين، وإمتى، وبكام.</p>
  </div>
  <div>
    <div class="rule"></div>
    <div class="meta">
      <div><b>نبذة عن السيستم</b>الأدوار وطريقة التشغيل</div>
      <div><b>بيشتغل على</b>الموبايل · تطبيق أندرويد · أي متصفح</div>
      <div><b>الإصدار</b>${month}</div>
    </div>
  </div>
</section>

<!-- 2. about -->
<section class="page">
  <div class="kicker">نبذة</div>
  <h2>السيستم بيعمل إيه؟</h2>
  <p class="lead">سندس بتبيع من أكتر من مكان: الستور، والأونلاين، والجملة، والبضاعة طالعة من المصنع. من غير نظام، صعب تعرف بالظبط إيه اللي خرج، وإيه اللي وصل، وإيه اللي اتباع وبكام. السيستم ده بيقفل الباب ده بقاعدة واحدة بسيطة.</p>

  <div class="box tint" style="margin-bottom:7mm">
    <div class="big">كل قطعة ليها رقم، وكل حركة ليها سكان.</div>
    <p style="margin-top:3mm">القطعة مش بتتحرك من مكان لمكان، ولا بتتباع، ولا بترجع، إلا بسكان لكودها. عشان كده في أي لحظة معروف كل قطعة فين، ومين حرّكها، واتباعت بكام.</p>
  </div>

  <h3 style="margin-top:0">رحلة القطعة</h3>
  <div class="flow">
    <span class="b on">اتعملت في المصنع</span><span class="a">←</span><span class="b">ليبل + QR</span><span class="a">←</span>
    <span class="b on">سكان: دخلت المخزن</span><span class="a">←</span><span class="b">تحويل للستور</span><span class="a">/</span>
    <span class="b">أوردر أونلاين</span><span class="a">/</span><span class="b">أوردر جملة</span><span class="a">←</span>
    <span class="b on">اتباعت</span><span class="a">←</span><span class="b">الفلوس اتحصّلت</span><span class="a">←</span><span class="b on">الربح اتسجل</span>
  </div>

  <div class="grid2">
    <div class="box"><h4>القطعة</h4><p>كل قطعة ليها كود زي <b>SND-000123</b>، مطبوع QR على ليبل. نفس الكود بيفتح للعميل صفحة "منتج أصلي من سندس".</p></div>
    <div class="box"><h4>الأماكن</h4><p>المصنع والستور. وبين الاتنين حالة "في الطريق". والقطعة ممكن تبقى كمان محجوزة لأوردر، أو مع شركة الشحن، أو اتباعت، أو مفقودة.</p></div>
    <div class="box"><h4>الفلوس</h4><p>سعر المصنع متسجل على كل قطعة. الربح = سعر البيع الفعلي − سعر المصنع، وبيتسجل لما الفلوس تتحصّل فعلاً مش قبلها.</p></div>
    <div class="box"><h4>القرار</h4><p>مفيش حد بياخد قرار من دماغه: الخصم، والإلغاء، والجملة، والعجز، كله بيروح طلب للمسؤول يوافق أو يرفض من موبايله.</p></div>
  </div>
  <div class="pn">2</div>
</section>

<!-- 3. roles -->
<section class="page">
  <div class="kicker">الأدوار</div>
  <h2>مين بيعمل إيه</h2>
  <p class="lead" style="margin-bottom:3mm">كل واحد بيدخل بحسابه، وبيفتح على شغله على طول، ومش بيشوف غير اللي يخصه.</p>
  ${role("02-partner-home", "المسؤول", "الإدارة",
    ["بيوافق أو يرفض الطلبات: خصم، إلغاء فاتورة، جملة، عجز", "بيحدد الأسعار وسياسة الخصومات", "بيقفل حساب الشهر"],
    ["كل حاجة لحظياً: المبيعات، المخزون، الأرباح، التقارير، وسجل كل العمليات"],
    ["مابيبيعش ولا بيستلم بضاعة بنفسه، عشان الرقابة تفضل منفصلة عن التنفيذ"])}
  ${role("03-factory-home", "مسؤول المصنع", "المصنع",
    ["يسجّل الإنتاج ويطبع الليبلز ويدخّلها المخزن بالسكان", "يبعت البضاعة للستور ويستلم المرتجعات", "يجهّز أوردرات الأونلاين والجملة ويسلّمها للشحن"],
    ["مخزن المصنع، والأوردرات اللي مستنياه"],
    ["مايقدرش يستلم تحويل هو اللي باعته، ولا يغيّر سعر"])}
  ${role("15-cashier-home", "الكاشير", "الستور",
    ["فاتورة جديدة بالسكان وطريقة الدفع", "الاستبدال خلال المدة", "يستلم البضاعة الجاية من المصنع ويرجّع المرتجع بسبب"],
    ["فواتير اليوم ومخزون الستور"],
    ["مايقدرش يغيّر سعر، والخصم إما كود من السياسة أو بموافقة"])}
  ${role("24-moderator-home", "موديريتور الأونلاين", "السوشيال",
    ["يسجّل أوردرات فيسبوك وإنستجرام وواتساب", "يتابع حالة كل أوردر لحد ما يتسلّم"],
    ["المتاح فعلاً في المخزن قبل ما يأكد للعميل"],
    ["مايلمسش المخزن ولا الشحن"])}
  <div class="pn">3</div>
</section>

<!-- 4. how it runs -->
<section class="page">
  <div class="kicker">طريقة التشغيل</div>
  <h2>الشغل اليومي خطوة بخطوة</h2>
  <p class="lead">كل خطوة بتتعمل من الموبايل بسكان للـ QR، والسيستم بيرفض أي حاجة مش منطقية في ساعتها.</p>
  <div class="steps">
    <div class="step"><div><b>تشغيل لأول مرة وجرد افتتاحي</b><span>المسؤول بيعمل الحسابات والموديلات وأسعار المصنع. البضاعة الموجودة كلها بتتكوّد وتتعمل لها سكان، والجرد ده بيتعتمد كنقطة بداية.</span></div></div>
    <div class="step"><div><b>الإنتاج والليبلز</b><span>مسؤول المصنع بيسجّل دفعة إنتاج (موديل، ألوان، مقاسات، عدد)، والسيستم بيطلّع ليبل لكل قطعة. القطعة مش بتتحسب في المخزن إلا لما يتعمل لها سكان دخول.</span></div></div>
    <div class="step"><div><b>التحويل للستور</b><span>المصنع بيعمل سكان لكل قطعة خارجة ويخرّج التحويل، والستور بيستلم بالسكان. لو فيه نقص لازم يتكتب السبب، ويروح طلب للمسؤول. ونفس الطريقة للمرتجع من الستور للمصنع بسبب.</span></div></div>
    <div class="step"><div><b>البيع في الستور</b><span>الكاشير بيفتح على فاتورة جديدة: سكان للقطع، طريقة الدفع، تأكيد. الإيصال بيتطبع، ولينك الفاتورة بيتبعت للعميل على الواتساب. الاستبدال بسكان، وفي المدة بس.</span></div></div>
    <div class="step"><div><b>الأونلاين</b><span>الموديريتور بيسجّل الأوردر من المتاح فعلاً. المصنع بيجهّزه بالسكان ويسلّمه للمندوب بكشف. العميل بيعاين ويستلم أو يرفض، والمرفوض بيرجع المخزن بالسكان.</span></div></div>
    <div class="step"><div><b>الجملة</b><span>عرض سعر لكل تاجر بموافقة المسؤول، تسليم بالسكان، ودفعات بتواريخ استحقاق. ربح الأوردر بيتسجل مع كل دفعة بتتحصّل.</span></div></div>
    <div class="step"><div><b>التحصيل والتقفيل</b><span>مبيعات الستور بتتحسب فوراً، والأونلاين لما شركة الشحن تورّد الفلوس. آخر الشهر المسؤولين بيوافقوا على تقفيله، وبعدها مايتعدلش.</span></div></div>
    <div class="step"><div><b>الجرد</b><span>في أي وقت: سكان لكل اللي على الرف، والسيستم بيطلّع الناقص والزيادة لوحده.</span></div></div>
  </div>
  <div class="pn">4</div>
</section>

<!-- 5. connections -->
<section class="page">
  <div class="kicker">التوصيل</div>
  <h2>بيتوصل بإيه</h2>
  <p class="lead">السيستم موقع واحد على الإنترنت، كل الأجهزة بتكلّمه. مفيش برامج تتسطب على كمبيوتر، ومفيش أجهزة غالية.</p>
  <div class="net">
    <div class="side">
      <div class="node"><b>موبايلات الفريق</b><small>تطبيق سندس للأندرويد، أو أي متصفح</small></div>
      <div class="node"><b>كاميرا الموبايل</b><small>هي اللي بتعمل سكان للـ QR، مفيش باركود ريدر</small></div>
      <div class="node"><b>طابعة ليبل بلوتوث</b><small>ليبل حراري 50×30 مم، بتطبع من التطبيق على طول</small></div>
      <div class="node"><b>طابعة إيصالات 58 مم</b><small>بلوتوث، للفاتورة في الستور</small></div>
    </div>
    <div class="core"><b>سيستم سندس</b><span>على الإنترنت<br>شغال 24 ساعة</span></div>
    <div class="side">
      <div class="node"><b>قاعدة البيانات</b><small>Supabase، وفيها كل القطع والحركات</small></div>
      <div class="node"><b>الاستضافة</b><small>Vercel، بالدومين بتاعنا</small></div>
      <div class="node"><b>واتساب العميل</b><small>لينك الفاتورة وصفحة "منتج أصلي"</small></div>
      <div class="node"><b>شركة الشحن</b><small>كشف تسليم مطبوع، وتسوية بالمبالغ المحصّلة</small></div>
    </div>
  </div>
  <table>
    <tr><th>الجهاز / الخدمة</th><th>بيتستخدم في</th><th>ملاحظة</th></tr>
    <tr><td>تطبيق سندس (أندرويد)</td><td>كل الأدوار</td><td>بيطبع على البلوتوث على طول، وبيشتغل كمان من أي متصفح</td></tr>
    <tr><td>طابعة الليبل</td><td>المصنع</td><td>لو مش موجودة: شيت A4 يتطبع على ورق ستيكر</td></tr>
    <tr><td>طابعة الإيصالات</td><td>الستور</td><td>والفاتورة بتتبعت PDF / لينك على الواتساب كمان</td></tr>
    <tr><td>Excel (CSV)</td><td>المسؤول</td><td>تصدير المبيعات والمخزون والأرباح والأوردرات</td></tr>
    <tr><td>الموقع (Shopify / EasyOrders)</td><td>بعد كده</td><td>الأوردرات تدخل السيستم أوتوماتيك بدل الإدخال اليدوي</td></tr>
  </table>
  <div class="pn">5</div>
</section>

<!-- 6. value -->
<section class="page">
  <div class="kicker">الفايدة</div>
  <h2>هيفيدنا في إيه</h2>
  <p class="lead">الهدف إن أي رقم يبقى ليه مصدر، وأي قطعة ليها أثر، من غير ما حد يعتمد على الكلام أو الذاكرة.</p>
  <div class="grid2">
    <div class="box"><h4>مفيش قطعة تضيع</h4><p>كل حركة بسكان. اللي خرج من المصنع ومارجعش ومااتباعش بيبان في ساعتها، بكوده واسم اللي كان مسؤول عنه.</p></div>
    <div class="box"><h4>الربح الحقيقي</h4><p>ربح كل قطعة محسوب من سعرها الفعلي، وبيتسجل لما الفلوس تتحصّل بس. الخصم وشحن المرفوض بيتخصموا في مكانهم.</p></div>
    <div class="box"><h4>القرار مش في إيد حد لوحده</h4><p>الخصم والإلغاء والجملة والعجز بموافقة. اللي بيبعت مش هو اللي بيستلم، واللي بيبيع مش هو اللي بيغيّر السعر.</p></div>
    <div class="box"><h4>سجل مايتمسحش</h4><p>كل عملية متسجلة بمين وإمتى، ومحدش يقدر يعدّلها أو يمسحها، ولا حتى المسؤول. ده ضمان للكل لو حصل أي خلاف.</p></div>
    <div class="box"><h4>شغل أسرع</h4><p>الكاشير بيفتح على الفاتورة على طول، والمصنع بيشوف اللي مستنيه، والموديريتور بيأكد من المتاح فعلاً. أقل ورق وأقل تليفونات.</p></div>
    <div class="box"><h4>العميل واثق</h4><p>الـ QR على كل قطعة بيثبت إنها أصلية، والفاتورة بتوصله على الواتساب، والاستبدال بشروط واضحة.</p></div>
  </div>
  <h3>الخطوات الجاية</h3>
  <div class="grid3">
    <div class="box tint"><h4>1 · التشغيل</h4><p>رفع السيستم على الدومين، وتسجيل حسابات الفريق.</p></div>
    <div class="box tint"><h4>2 · الجرد الافتتاحي</h4><p>تكويد البضاعة الموجودة واعتمادها كنقطة بداية.</p></div>
    <div class="box tint"><h4>3 · الطابعات</h4><p>شرا طابعة الليبل والإيصالات، وتجربة الطباعة من التطبيق.</p></div>
  </div>
  <div class="pn">6</div>
</section>
</body></html>`;

fs.writeFileSync(path.join(root, "docs/brief.html"), html);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(path.join(root, "docs/brief.html")).href, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.pdf({ path: path.join(root, "docs/sondos-brief.pdf"), format: "A4", printBackground: true, preferCSSPageSize: true });
await browser.close();
console.log("written docs/sondos-brief.pdf");
