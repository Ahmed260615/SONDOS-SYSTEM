"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";

/** Camera QR scanner + manual code entry. Calls onCode once per distinct scan. */
export function Scanner({ onCode, busy, autoStart = false, compact = false }: { onCode: (code: string) => void; busy?: boolean; autoStart?: boolean; compact?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const scanner = useRef<any>(null);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const [on, setOn] = useState(false);
  const [err, setErr] = useState("");
  const [manual, setManual] = useState("");
  const cb = useRef(onCode);
  cb.current = onCode;

  async function start() {
    setErr("");
    try {
      const QrScanner = (await import("qr-scanner")).default;
      scanner.current = new QrScanner(
        video.current!,
        (r: { data: string }) => {
          const now = Date.now();
          if (r.data === last.current.code && now - last.current.at < 2500) return;
          last.current = { code: r.data, at: now };
          navigator.vibrate?.(40);
          cb.current(r.data);
        },
        { preferredCamera: "environment", highlightScanRegion: false, maxScansPerSecond: 8 },
      );
      await scanner.current.start();
      setOn(true);
    } catch {
      setErr("الكاميرا مش متاحة. اسمح للمتصفح بالكاميرا، أو اكتب الكود بإيدك.");
    }
  }
  function stop() {
    scanner.current?.stop();
    scanner.current?.destroy();
    scanner.current = null;
    setOn(false);
  }
  useEffect(() => {
    if (autoStart) start();
    return () => stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={"scanner" + (compact && !on ? " compact" : "")}>
      <div className="cam">
        <video ref={video} muted playsInline style={{ display: on ? "block" : "none" }} />
        {on && <div className="frame" />}
        {!on && (
          <button type="button" className="btn ghost" style={{ color: "#f6f4ee", borderColor: "rgba(246,244,238,.35)" }} onClick={start}>
            <Icon name="camera" /> افتح الكاميرا
          </button>
        )}
      </div>
      {err && <div className="toast bad">{err}</div>}
      <form
        className="manual"
        onSubmit={(e) => {
          e.preventDefault();
          if (manual.trim()) cb.current(manual.trim());
          setManual("");
        }}
      >
        {compact && !on && (
          <button type="button" className="btn ghost icon-only" onClick={start} aria-label="امسح بالكاميرا"><Icon name="camera" /></button>
        )}
        <input className="input" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="SND-000123" aria-label="كود القطعة" />
        <button className="btn ghost" disabled={busy}>إضافة</button>
        {on && <button type="button" className="btn ghost" onClick={stop}>قفل</button>}
      </form>
    </div>
  );
}
