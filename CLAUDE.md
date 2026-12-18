# Sondos tracking system

- Next.js 16 App Router: request APIs (`params`, `searchParams`, `cookies()`) are async. Turbopack is the default.
- Every screen lives in `app/(app)/<name>/page.tsx` with its server actions in `actions.ts`. Guard each page/action with `requireUser(...roles)`.
- All writes go through `tx()` and must call `audit()`. Piece state changes go through `move()` so the piece history stays complete.
- Profit is only recorded with `addProfit()` when money is actually collected.
- Sensitive actions create an approval (`createApproval`) and take effect in `lib/approvals.ts#onApproved`.
- UI copy is Egyptian Arabic, RTL. Design tokens are in `app/globals.css`: olive accent, thin lines, no shadows, Bukra for headings and numbers, Cairo for text.
- Verify changes end-to-end with `node scripts/e2e.mjs` against a fresh `.data`.
- Never show the word "شريك"/"الشركاء" (or "3 partners") anywhere in the UI, docs or messages. The `partner` role is shown as **"المسؤول"** (plural "المسؤولين"). Profit split percentages appear only in the admin-only /shares page, without that word.
- Each role lands on its own job screen with only the tabs it needs (the cashier opens straight on a new invoice). Keep page explanations short; don't add instructional sub-texts that repeat the obvious.
