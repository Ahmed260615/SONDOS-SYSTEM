"use client";
import { useRouter } from "next/navigation";
import { Scanner } from "@/components/Scanner";

export function ScanLookup() {
  const router = useRouter();
  return <Scanner autoStart onCode={(c) => {
    const m = c.toUpperCase().match(/SND-\d{4,}/);
    router.push(`/pieces/${m ? m[0] : encodeURIComponent(c.trim())}`);
  }} />;
}
