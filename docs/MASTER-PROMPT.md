# Lakzee Fitness Studio — Master Engineering Prompt

Use this specification as the authoritative blueprint whenever building, auditing, extending, or deploying **Lakzee Fitness Studio** across its Web portal, Backend API, and 3 Native App installers (**Windows `.exe`**, **Android `.apk`**, and **iOS `.ipa`**).

---

## 1. Product Architecture & Platform Surfaces

- **Single Shared Frontend (`web/`):** Built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, TanStack React Query v5, Framer Motion, and Sonner.
- **Multi-Tenant API (`backend/`):** Express 5, TypeScript, Prisma ORM, PostgreSQL (`DATABASE_URL` pooled + `DIRECT_URL` direct), Redis/in-memory cache & rate-limit stores, PDFKit receipt/diet generation, and Swagger OpenAPI 3.1.
- **Native Desktop & Mobile Packaging:**
  - **Windows Desktop (`.exe` NSIS):** Tauri v2 (`src-tauri/`) with WebView2 (`https://tauri.localhost`) and Windows Credential Manager refresh-token persistence.
  - **Android Mobile (`.apk`):** Capacitor 8 (`web/android/`) with Android Keystore secure storage, camera permissions, and UPI/WhatsApp intents.
  - **iOS Mobile (`.ipa`):** Capacitor 8 (`web/ios/`) with iOS Keychain secure storage, camera permissions, and iOS URL scheme queries.
- **Static Native Build Script (`scripts/build-web-static.mjs`):** Compiles `web/out/` with `NEXT_OUTPUT_EXPORT=1` and `NEXT_PUBLIC_NATIVE_APP=1`, resolving the live backend API base URL cleanly from CI variables (`NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_API_URL`, `API_BASE_URL`, `API_URL`, `BACKEND_BASE_URL`, `BACKEND_URL`, `PRODUCTION_API_URL`, `BACKEND_HEALTH_URL`).

---

## 2. Strictly Enforced Entry & Role Routing Rules

1. **Web Browser Deployments (`NEXT_OUTPUT_EXPORT` unset):**
   - Root `/` renders the public Lakzee Fitness Studio showcase with navigation to `/pricing`, `/contact`, `/renew`, and `/login`.
2. **Native Installers (Windows `.exe`, Android `.apk`, iOS `.ipa` with `NEXT_PUBLIC_NATIVE_APP=1`):**
   - **No Marketing Home Page:** Root `/` renders `NativeEntryGate` (`web/src/components/auth/NativeEntryGate.tsx`), which immediately forwards authenticated sessions to their portal or renders `LoginView` (`web/src/components/auth/LoginView.tsx`) directly.
   - **Zero Dead-End Home Links:** Hide `"Back to studio home"` links and route fallback links (`forgot-password`, `error.tsx`, `not-found.tsx`, `renew`) cleanly to `/login` when running inside native mode (`isNative || IS_NATIVE_EXPORT_BUILD`).
   - **Verified Output Gate:** `scripts/build-web-static.mjs` asserts that `web/out/index.html` does not contain marketing homepage markup.
3. **Deterministic Post-Login Role Routing (`web/src/lib/auth-routing.ts`):**
   - `MEMBER` -> `/member/dashboard` (Digital QR Check-In Pass, visit heatmap, subscriptions, receipts, workout routine, diet plan, and profile).
   - `TRAINER` -> `/admin/members` (Assigned members, exercise & workout assignment, nutrition diet charts, body progress, and PT session tracking).
   - `SUPER_ADMIN`, `BRANCH_ADMIN`, `ADMIN`, `RECEPTIONIST`, `STAFF` -> `/admin/dashboard` (KPI stats, 14-day revenue chart, role-scoped sidebar portals, and attendance scanner).
   - Return users with an active `lakzee_token` + `lakzee_user` skip `/login` automatically in native mode unless `?session_expired=1` is present; logging out clears local storage + native keychain before returning to `/login`.

---

## 3. Visual Identity & Apple Liquid Glass System

- **Strict 3-Color Core Palette (Zero Volt Lime `#D4FF00` Anywhere):**
  - Obsidian Black (`#0A0A0C`) — primary dark background and high-contrast button text.
  - Chalk White (`#F5F5F7`) — primary typography on dark surfaces and adaptive light-mode paper.
  - Golden Yellow (`#DBA12C`, hover/highlight `#F2C14E`) — primary brand accent, focus ring (`focus-gold`), primary CTAs, emails, and GST PDF receipts.
- **Liquid Glass Surfaces:** Use shared `apple-glass` / `apple-glass-elevated` translucent surfaces (`backdrop-filter: blur(...)`) paired with semantic status styles (`SEMANTIC_STYLES`) so state changes always include icon + label + color.
- **Accessibility & Motion Discipline:**
  - All interactive controls maintain a minimum `44x44px` touch target (`touch-target`) and visible focus outlines.
  - Animations stay GPU-composited (`transform`, `opacity`) and respect `prefers-reduced-motion` (`useReducedMotion()`).
  - Preserve zero horizontal overflow across `375x812` mobile, `768x1024` tablet, and `1440x900` desktop viewports.

---

## 4. Dual-Mode Authentication, Networking & Native Connectivity

- **Web Mode:** Short-lived `Bearer` access JWT (`15m`) + rotating `HttpOnly` refresh cookie (`lakzee_refresh_token` scoped to `/api/auth` with family reuse detection), sent with `credentials: "include"`.
- **Native App Mode (`Windows`, `Android`, `iOS`):**
  - Sends `X-Client-Type: native` on `/api/auth/login`, `/api/auth/register`, `/api/auth/refresh`, and `/api/auth/logout`, with `credentials: "omit"` on cross-origin requests so WebView CORS never blocks credentialed responses.
  - Backend CORS allowlists `CLIENT_URL` plus native origins (`http://localhost`, `https://localhost`, `capacitor://localhost`, `tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`).
  - Refresh tokens are stored in OS-native secure storage and refreshed via a single-flight lock (`refreshSessionSingleFlight`) to prevent rotation races.
  - All fetch helpers handle network failures as `ApiNetworkError` and surface the inline **Server Connection** recovery panel in `LoginView` (`testApiConnection`, `setRuntimeApiUrl`) so users can verify and persist any live backend URL without reinstalling.

---

## 5. Email & WhatsApp Reminders Architecture (APK, EXE, IPA, Web & Backend)

- **Multi-Provider Email Pipeline (`backend/src/services/notifications/email.adapter.ts`):**
  1. `ResendEmailAdapter` (`RESEND_API_KEY`) over HTTPS (`8s–10s` timeout).
  2. `NodemailerSmtpAdapter` (`SMTP_HOST` + non-empty `SMTP_USER` / `SMTP_PASS` on remote hosts, enforcing explicit `connectionTimeout`, `greetingTimeout`, and `socketTimeout` so cloud hosts never hang).
  3. `GoogleAppsScriptEmailAdapter` (`GOOGLE_SCRIPT_URL` + `GOOGLE_SCRIPT_SECRET`) fallback when neither Resend nor complete SMTP credentials are configured.
- **WhatsApp Delivery & Idempotency (`notification.service.ts`):**
  - Automated batch dispatches via `MetaWhatsAppCloudAdapter` or `WebhookWhatsAppAdapter` with 3-attempt exponential backoff retries (`retry.ts`).
  - When automated WhatsApp API or Email API keys are unset, `SKIPPED` rows never permanently lock future configured sweeps or manual retries, and manual actions provide pre-filled `https://wa.me/<digits>?text=...` and `mailto:<email>?subject=...&body=...` links (`POST /api/notifications/logs/:id/whatsapp-link`, `POST /api/notifications/logs/:id/email-link`).
- **Native Deep-Link Launching (`web/src/lib/native/bridge.ts`, `AndroidManifest.xml`, `MainActivity.java`, `Info.plist`, `src-tauri/src/lib.rs`):**
  - On Android APK, `LakzeeExternalLauncher` + `openExternalUrl()` converts `https://wa.me/...` to `whatsapp://send?...` via native `Intent.ACTION_VIEW` (falling back cleanly to browser `wa.me` if WhatsApp is uninstalled) and launches `mailto:` via `Intent.ACTION_SENDTO`, backed by Android 11+ `<queries>` package/scheme declarations (`whatsapp`, `com.whatsapp`, `com.whatsapp.w4b`, `mailto`, `upi`, `tez`, `phonepe`, `paytmmp`).
  - Windows Tauri `open_external_url` permits `https://`, `http://`, `whatsapp://`, `mailto:`, `tel:`, and UPI schemes; iOS declares `whatsapp` and UPI schemes in `Info.plist` (`LSApplicationQueriesSchemes`).

---

## 6. Backend Domain & Financial Integrity Rules

- **Multi-Branch Tenancy:** Every tenant record is scoped by `branchId` (`Branch` model; default `branch-primary-001` / `BR-001`). Non-`SUPER_ADMIN` accounts receive HTTP `403 CROSS_BRANCH_FORBIDDEN` on foreign `X-Branch-Id` headers or foreign entity mutations.
- **Natural Member Ordering:** Sequential `memberId` values (`001..N`) are unique per branch (`@@unique([branchId, memberId])`) and sort numerically ascending by default so new signups append cleanly.
- **Financial & Inventory Ledger Accuracy:** Store and compute monetary values in integer paise (`amountInPaise`, `baseSalaryInPaise`, `sellingPriceInPaise`, `totalCogsInPaise`), GST splits, Direct UPI UTR deduplication (`utrNumber @unique`), and Razorpay HMAC signature verification server-side.
- **Security & Observability:** Helmet headers, Zod request validation (`req.validated`), prototype-pollution/NoSQL/XSS input sanitization, Redis/in-memory distributed rate limiting, redacted `AuditLog` entries, and `/api/health` readiness probes (`200 db:up` / `503`).

---

## 7. Verification Gates (Must All Exit `0` Before Pushing)

```bash
# 1. Backend schema, build & unit/integration suites
npx --prefix backend prisma validate
npm --prefix backend run build:prod
npm --prefix backend test

# 2. Frontend types, lint, login-only native static sync & SSR build
npx --prefix web tsc --noEmit
npm --prefix web run lint
npm run mobile:sync
npm --prefix web run build

# 3. Full Desktop + Mobile Playwright E2E suite
npm --prefix web run test:e2e
```
