"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Scanner } from "./Scanner";

export interface ScanRow { code: string; title: string; sub?: string; tone?: "ok" | "warn" | "bad" }
export type ScanResult = { ok: boolean; msg: string; row?: ScanRow };

/** Generic "scan pieces into something" screen: transfers, receiving, picking, stocktake. */
export function ScanSession({ action, onRemove, rows: initial, emptyText, refresh = true, title = "اتعمل سكان", compact = false }: {
  compact?: boolean;
  action: (code: string) => Promise<ScanResult>;
  /** Shows a × on each row to take a wrongly scanned piece back out. */
  onRemove?: (code: string) => Promise<ScanResult>;
  title?: string;
  rows: ScanRow[];
  emptyText?: string;
  refresh?: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  function onCode(code: string) {
    start(async () => {
      const r = await action(code);
      setMsg({ ok: r.ok, text: r.msg });
      if (r.ok && r.row) setRows((x) => [r.row!, ...x.filter((y) => y.code !== r.row!.code)]);
      if (r.ok && refresh) router.refresh();
    });
  }

  function remove(code: string) {
    start(async () => {
      const r = await onRemove!(code);
      setMsg({ ok: r.ok, text: r.msg });
      if (r.ok) { setRows((x) => x.filter((y) => y.code !== code)); if (refresh) router.refresh(); }
    });
  }

  return (
    <div className="stack">
      <Scanner onCode={onCode} busy={pending} compact={compact} />
      {msg && <div className={"alert " + (msg.ok ? "ok" : "bad")} style={{ margin: 0 }}>{msg.text}</div>}
      <div className="between"><h2 style={{ margin: 0 }}>{title}</h2><span className="num" style={{ fontSize: 20 }}>{rows.length}</span></div>
      <div className="list">
        {rows.length === 0 && <div className="empty">{emptyText ?? "لسه مفيش قطع"}</div>}
        {rows.map((r) => (
          <div className="item flash" key={r.code}>
            <div>
              <div className="t">{r.title}</div>
              {r.sub && <div className="s">{r.sub}</div>}
            </div>
            <div className="row">
              <span className="mono">{r.code}</span>
              {onRemove && <button type="button" className="btn ghost sm" onClick={() => remove(r.code)} disabled={pending} aria-label={`شيل ${r.code}`}>×</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
