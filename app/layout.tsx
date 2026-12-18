import "./globals.css";
import type { Metadata, Viewport } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "سندس · نظام التتبع",
  description: "تتبع كل قطعة من المصنع للستور للعميل",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "سندس", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#f6f4ee", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
