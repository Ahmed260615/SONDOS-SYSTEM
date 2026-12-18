"use client";
// Bridge to the Sondos Android app (android/). In a normal browser none of this
// is active: isApp() is false and the web keeps using window.print().
import QRCode from "qrcode";

type Bridge = { call(id: number, method: string, args: string): void };
declare global {
  interface Window {
    SondosNative?: Bridge;
    __sondosCb?: (id: number, ok: boolean, data: string) => void;
  }
}

export const isApp = () => typeof window !== "undefined" && !!window.SondosNative;

let seq = 0;
const pending = new Map<number, { res: (v: any) => void; rej: (e: Error) => void }>();

export function nativeCall<T = any>(method: string, args: object = {}, timeoutMs = 120_000): Promise<T> {
  if (!window.SondosNative) return Promise.reject(new Error("مش جوه التطبيق"));
  window.__sondosCb ??= (id, ok, data) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    let v: any = data;
    try { v = JSON.parse(data); } catch {}
    ok ? p.res(v) : p.rej(new Error(typeof v === "string" ? v : "حصل خطأ"));
  };
  return new Promise<T>((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    setTimeout(() => { if (pending.delete(id)) rej(new Error("الطابعة مردتش")); }, timeoutMs);
    window.SondosNative!.call(id, method, JSON.stringify(args));
  });
}

// ---------- printer preferences (per device) ----------
export type Printer = { address: string; name: string };
export type LabelLang = "tspl" | "escpos";
export type PrinterPrefs = { receipt?: Printer; label?: Printer; labelLang: LabelLang; labelFlip: boolean };
const KEY = "sondos.printers";
export function getPrefs(): PrinterPrefs {
  try { return { labelLang: "tspl", labelFlip: false, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; }
  catch { return { labelLang: "tspl", labelFlip: false }; }
}
export function setPrefs(p: PrinterPrefs) { localStorage.setItem(KEY, JSON.stringify(p)); }

// ---------- drawing (203 dpi = 8 dots/mm) ----------
const DOTS = 8;
async function fontsReady() {
  await Promise.all([
    document.fonts.load('700 30px "Bukra"'),
    document.fonts.load('400 30px "Bukra"'),
    document.fonts.load('600 20px "Cairo"'),
    document.fonts.load('400 20px "Cairo"'),
  ]).catch(() => {});
}
function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
  x.fillStyle = "#000"; x.textBaseline = "alphabetic";
  return { c, x };
}
function fit(x: CanvasRenderingContext2D, text: string, max: number) {
  if (x.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && x.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t + "…";
}
function wrap(x: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  let line = "";
  for (const w of text.split(/\s+/)) {
    const t = line ? line + " " + w : w;
    if (x.measureText(t).width > max && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

export type LabelData = { brand: string; code: string; name: string; color: string; size: string; url: string };

export async function drawLabel(l: LabelData, wmm = 50, hmm = 30) {
  await fontsReady();
  const W = wmm * DOTS, H = hmm * DOTS, pad = 2 * DOTS;
  const { c, x } = canvas(W, H);
  const qs = Math.min(H - 2 * pad, 22 * DOTS);
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, l.url, { margin: 0, width: qs, errorCorrectionLevel: "M", color: { dark: "#000", light: "#fff" } });
  x.drawImage(qr, W - pad - qs, (H - qs) / 2, qs, qs); // RTL: QR on the right
  const right = W - pad - qs - 2 * DOTS, left = pad, tw = right - left;
  x.direction = "rtl"; x.textAlign = "right";
  let y = pad + 26;
  x.font = '700 26px "Bukra", "Cairo"'; x.fillText(fit(x, l.brand, tw), right, y);
  y += 36;
  x.direction = "ltr"; x.textAlign = "right";
  x.font = "700 24px ui-monospace, monospace"; x.fillText(l.code, right, y);
  x.direction = "rtl";
  y += 34;
  x.font = '600 22px "Cairo"'; x.fillText(fit(x, l.name, tw), right, y);
  y += 30;
  x.font = '400 22px "Cairo"'; x.fillText(fit(x, `${l.color} · ${l.size}`, tw), right, y);
  return c;
}

export type ReceiptData = {
  brand: string; number: string; date: string;
  lines: { name: string; code: string; price: string }[];
  totals: { label: string; value: string; big?: boolean }[];
  footer: string[]; link?: string;
};

export async function drawReceipt(r: ReceiptData, wdots = 384) {
  await fontsReady();
  const { c, x } = canvas(wdots, 4000);
  const R = wdots - 4, L = 4, mid = wdots / 2;
  x.direction = "rtl";
  let y = 0;
  const center = (t: string, font: string, gap: number) => { x.font = font; x.textAlign = "center"; y += gap; x.fillText(t, mid, y); };
  const rule = () => { y += 14; for (let i = L; i < R; i += 10) x.fillRect(i, y, 5, 2); y += 4; };
  center(r.brand, '700 46px "Bukra", "Cairo"', 52);
  center(`فاتورة ${r.number}`, '400 22px "Cairo"', 36);
  center(r.date, '400 22px "Cairo"', 30);
  rule();
  for (const ln of r.lines) {
    x.font = '700 24px "Cairo"'; x.textAlign = "left"; x.direction = "ltr";
    const pw = x.measureText(ln.price).width;
    x.fillText(ln.price, L, y + 30);
    x.direction = "rtl"; x.textAlign = "right"; x.font = '600 23px "Cairo"';
    const rows = wrap(x, ln.name, R - L - pw - 16);
    for (const t of rows) { y += 30; x.fillText(t, R, y); }
    x.font = "400 19px ui-monospace, monospace"; x.direction = "ltr"; x.textAlign = "right";
    y += 24; x.fillText(ln.code, R, y); x.direction = "rtl";
    rule();
  }
  for (const t of r.totals) {
    y += t.big ? 44 : 32;
    x.textAlign = "right"; x.direction = "rtl"; x.font = t.big ? '700 26px "Cairo"' : '400 23px "Cairo"';
    x.fillText(t.label, R, y);
    x.textAlign = "left"; x.direction = "ltr"; x.font = t.big ? '700 34px "Bukra", "Cairo"' : '600 23px "Cairo"';
    x.fillText(t.value, L, y);
  }
  x.direction = "rtl";
  y += 10;
  for (const f of r.footer) {
    x.font = '400 20px "Cairo"';
    for (const t of wrap(x, f, R - L)) center(t, '400 20px "Cairo"', 28);
  }
  if (r.link) {
    const qs = 160, qr = document.createElement("canvas");
    await QRCode.toCanvas(qr, r.link, { margin: 0, width: qs, errorCorrectionLevel: "M" });
    y += 18; x.drawImage(qr, mid - qs / 2, y, qs, qs); y += qs;
    center("امسح الكود لنسخة الفاتورة", '400 18px "Cairo"', 28);
  }
  y += 12;
  const out = document.createElement("canvas");
  out.width = wdots; out.height = y;
  out.getContext("2d")!.drawImage(c, 0, 0);
  return out;
}

// ---------- encoding ----------
// 1 bit per dot, MSB first, rows padded to bytes. black=1 unless invert.
function bits(c: HTMLCanvasElement, invert = false, flip = false) {
  const { width: w, height: h } = c;
  const d = c.getContext("2d")!.getImageData(0, 0, w, h).data;
  const bw = Math.ceil(w / 8), out = new Uint8Array(bw * h);
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    const sx = flip ? w - 1 - xx : xx, sy = flip ? h - 1 - yy : yy;
    const i = (sy * w + sx) * 4;
    const dark = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < 150;
    if (dark !== invert) out[yy * bw + (xx >> 3)] |= 0x80 >> (xx & 7);
  }
  if (invert) for (let yy = 0; yy < h; yy++) for (let xx = w; xx < bw * 8; xx++) out[yy * bw + (xx >> 3)] |= 0x80 >> (xx & 7);
  return { bw, h, data: out };
}
const ascii = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0));
function concat(parts: Uint8Array[]) {
  const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n);
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** ESC/POS raster (GS v 0), sent in bands so small printer buffers keep up. */
export function escpos(c: HTMLCanvasElement, feed = 4) {
  const { bw, h, data } = bits(c);
  const parts: Uint8Array[] = [Uint8Array.of(0x1b, 0x40)];
  for (let y0 = 0; y0 < h; y0 += 120) {
    const rows = Math.min(120, h - y0);
    parts.push(Uint8Array.of(0x1d, 0x76, 0x30, 0, bw & 255, bw >> 8, rows & 255, rows >> 8), data.subarray(y0 * bw, (y0 + rows) * bw));
  }
  parts.push(Uint8Array.of(0x1b, 0x64, feed));
  return concat(parts);
}

/** TSPL (TSC-style label printers): one BITMAP per label. In TSPL 0 = black. */
export function tspl(cs: HTMLCanvasElement[], wmm = 50, hmm = 30, flip = false) {
  const parts: Uint8Array[] = [ascii(`SIZE ${wmm} mm,${hmm} mm\r\nGAP 2 mm,0 mm\r\nDIRECTION 1,0\r\nREFERENCE 0,0\r\nDENSITY 8\r\n`)];
  for (const c of cs) {
    const { bw, h, data } = bits(c, true, flip);
    parts.push(ascii(`CLS\r\nBITMAP 0,0,${bw},${h},0,`), data, ascii(`\r\nPRINT 1,1\r\n`));
  }
  return concat(parts);
}

function b64(u: Uint8Array) {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function sendTo(p: Printer, bytes: Uint8Array) {
  return nativeCall("print", { address: p.address, data: b64(bytes) }, 300_000);
}

export async function printLabels(labels: LabelData[], onProgress?: (done: number) => void) {
  const prefs = getPrefs();
  if (!prefs.label) throw new Error("اختار طابعة الليبل الأول من صفحة \"الطابعات\"");
  const CHUNK = 10;
  for (let i = 0; i < labels.length; i += CHUNK) {
    const cs = await Promise.all(labels.slice(i, i + CHUNK).map((l) => drawLabel(l)));
    const bytes = prefs.labelLang === "tspl" ? tspl(cs, 50, 30, prefs.labelFlip) : concat(cs.map((c) => escpos(c, 0)));
    await sendTo(prefs.label, bytes);
    onProgress?.(Math.min(i + CHUNK, labels.length));
  }
}

export async function printReceipt(r: ReceiptData) {
  const prefs = getPrefs();
  if (!prefs.receipt) throw new Error("اختار طابعة الإيصالات الأول من صفحة \"الطابعات\"");
  await sendTo(prefs.receipt, escpos(await drawReceipt(r)));
}
