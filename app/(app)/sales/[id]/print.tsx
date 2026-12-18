"use client";
import { Icon } from "@/components/icons";
export function PrintBtn() {
  return <button className="btn" onClick={() => window.print()}><Icon name="print" />اطبع الإيصال</button>;
}
