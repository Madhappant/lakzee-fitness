# System Architecture & Technical Design

Architectural blueprints derived directly from the **Lakzee Fitness Studio** codebase (`web/`, `backend/`, `src-tauri/`, `backend/prisma/schema.prisma`, `scripts/`, and `.github/workflows/`).

Related documentation: [../README.md](../README.md) | [MASTER-PROMPT.md](MASTER-PROMPT.md) | [BUILD_3_APPS.md](BUILD_3_APPS.md) | [API.md](API.md) | [openapi.yaml](openapi.yaml) | [RUNBOOK.md](RUNBOOK.md)

---

## 1. High-Level Full-Stack & Native Platform Architecture

```mermaid
flowchart TB
    subgraph WebClient["Web Browser & PWA Tier (SSR)"]
        WebUI["Next.js 16 App Router UI (Obsidian #0A0A0C / Chalk #F5F5F7 / Golden Yellow #DBA12C)"]
        SWR["TanStack Query + localStorage SWR Snapshot (lakzee_swr_cache_v1, 15s staleTime)"]
        SW["Service Worker (/sw.js, lakzee-shell-v1 static bundles & fonts)"]
        RUM["TelemetryObserver (Web Vitals + Redacted Browser Errors)"]
        WebUI --> SWR
        WebUI --> SW
        WebUI --> RUM
    end

    subgraph NativeClient["Login-Only Native Apps (NEXT_PUBLIC_NATIVE_APP=1 via build-web-static.mjs)"]
        WinApp["Windows Desktop .exe (Tauri v2 + WebView2, https://tauri.localhost)"]
        AndroidApp["Android App .apk (Capacitor 8, https://localhost)"]
        IOSApp["iOS App .ipa (Capacitor 8, capacitor://localhost)"]
        EntryGate["NativeEntryGate: No Marketing Home -> LoginView -> Role Redirect (/admin/* or /member/*)"]
        Keystore["Secure Refresh Storage (Credential Manager / Android Keystore / iOS Keychain)"]
        ServerCfg["Runtime API URL Override (localStorage lakzee_api_base_url + Health Probe)"]
        WinApp --> EntryGate
        AndroidApp --> EntryGate
        IOSApp --> EntryGate
        EntryGate --> Keystore
        EntryGate --> ServerCfg
    end

    subgraph Edge["Edge & Uptime Layer"]
        Vercel["Vercel Edge CDN (next.config.ts CSP, HSTS, immutable asset cache)"]
        Pinger["External Keep-Alive & Cron (GitHub Actions / UptimeRobot)"]
        RenderProxy["Render Reverse Proxy (TLS termination -> PORT 5000)"]
    end

    subgraph Backend["Express 5 Multi-Tenant API Tier (backend/)"]
        KeepAlive["24/7 Keep-Alive Loop (SELECT 1 every 4m, 65s keepAliveTimeout)"]
        AppMw["Security & Rate Limit Pipeline (Helmet, CORS Allowlist, HybridRateLimitStore, Auth/Tenant)"]
        Services["Domain Services & Repositories (Members, Trainers/PT, POS, Diet/Workout, UPI/Razorpay, Reminder Dispatch)"]
        L1Cache["L1 In-Memory LRU Cache (SimpleMemoryCache max 500 keys)"]
        AppMw --> Services
        Services <--> L1Cache
        KeepAlive -.-> Services
    end

    subgraph Infra["Distributed State, Persistence & External Services"]
        Redis["L2 HybridRedisAdapter (Upstash REST / TCP RESP2 + 15s Circuit Breaker)"]
        Postgres[("PostgreSQL Primary (DATABASE_URL pgbouncer=true + DIRECT_URL)")]
        R2[("Off-Site Backup Bucket (Cloudflare R2 / AWS S3 / Backblaze B2)")]
        BackupJob["Daily 02:00 UTC GitHub Backup (pg_dump -> gzip -> AES-256-GCM -> SHA-256 -> GFS 7/4/12)"]
        Observability["External Sinks (Sentry/GlitchTip Envelopes, Slack/Discord/Telegram Alerts)"]
        MediaAI["Integrations (Cloudinary Uploads, OpenRouter AI, Razorpay, SMTP & Meta WhatsApp Cloud)"]
    end

    WebUI <-->|"HTTPS HTML / RSC / Assets"| Vercel
    WebUI -->|"HTTPS REST + Bearer JWT + HttpOnly Cookie + X-Branch-Id"| RenderProxy
    EntryGate -->|"HTTPS REST + Bearer JWT + X-Client-Type: native + X-Branch-Id"| RenderProxy
    RUM -->|"POST /api/telemetry/client (sendBeacon)"| RenderProxy
    Pinger -->|"GET /api/health & /api/cron/expiry-reminders"| RenderProxy
    RenderProxy --> AppMw
    L1Cache <-->|"Shared L2 Cache + Rate Limits"| Redis
    Services <-->|"Prisma Pooled Queries"| Postgres
    Services -.->|"Non-blocking Redacted Envelopes & Webhooks"| Observability
    Services -.->|"Optional Storage / AI / Gateways / Email & WhatsApp"| MediaAI
    Postgres -->|"DIRECT_URL Dump"| BackupJob
    BackupJob -->|"Encrypted .sql.gz.enc + .sha256 + .manifest"| R2
```

---

## 2. Backend Request, Security & Tenant Isolation Pipeline

Every request flows strictly through the middleware chain mounted in `backend/src/app.ts` and route modules in `backend/src/routes/`.

```mermaid
flowchart TD
    Req(["Incoming HTTP Request"]) --> Cors["cors() Origin Check (CLIENT_URL + nativeAppOrigins: tauri/capacitor localhost)"]
    Cors -->|"Disallowed Origin"| Err403Cors["errorHandler -> 403 CORS Blocked"]
    Cors -->|"Allowed"| Helmet["helmet() Security Headers (CSP default-src none, DENY frame, HSTS, noSniff)"]
    Helmet --> CompApm["compression() + apmMiddleware (hrtime.bigint p50/p95/p99 timer)"]
    CompApm --> BodyParser["Body Parser (512kb limit on /api/ai; 100kb JSON & form limit elsewhere)"]
    BodyParser -->|"> Limit / Bad JSON"| Err413["errorHandler -> 413 PAYLOAD_TOO_LARGE / 400 INVALID_JSON"]
    BodyParser --> Sanitize["sanitizeInputs() Strip __proto__, constructor, prototype, $ operators, XSS tags"]
    Sanitize --> HealthRoute{"Path is /health or /api/health?"}
    HealthRoute -->|"Yes (Exempt)"| HealthCheck["handleHealthCheck() -> 200 OK (db:up) or 503 Draining/DB Down"]
    HealthRoute -->|"No"| RateLimit["HybridRateLimitStore (/api 300/m, /login 10/15m, /refresh 60/15m, /otp 8/15m)"]
    RateLimit -->|"> Limit"| Err429["429 RATE_LIMITED + RateLimit-* Headers"]
    RateLimit -->|"Within Quota"| PublicCheck{"Public or Auth Entry?"}
    PublicCheck -->|"/auth/* (Web HttpOnly cookie OR X-Client-Type: native token)"| Validate["validateRequest(Zod) -> req.validated"]
    PublicCheck -->|"Public (/plans GET, /contact, /telemetry, /renew signed token)"| Validate
    PublicCheck -->|"Protected Route"| RequireAuth["requireAuth() Verify Bearer JWT + 5s Auth Cache + resolveTenantScope()"]
    RequireAuth -->|"Missing / Invalid JWT"| Err401["401 Unauthorized"]
    RequireAuth -->|"Non-SUPER_ADMIN requesting foreign branch or all"| Err403Tenant["403 CROSS_BRANCH_FORBIDDEN"]
    RequireAuth -->|"Valid TenantScope"| RequireRole["requireRole() Check Inherited Role Matrix"]
    RequireRole -->|"Role Lacking"| Err403Role["403 Forbidden: insufficient permissions"]
    RequireRole --> Validate
    Validate -->|"ZodError"| Err400["errorHandler -> 400 Validation failed"]
    Validate --> Controller["Controller -> Domain Service -> Repository"]
    Controller --> ServiceGuards["assertBranchOwnership() + L1/L2 Cache Lookup + invalidateTenantCacheScopes()"]
    ServiceGuards --> DB[("PostgreSQL via Prisma")]
    ServiceGuards -.->|"Non-blocking Fire-and-Forget"| Audit["auditService.record() -> AuditLog Table (PII Redacted)"]
    DB --> Response{"Success or Error?"}
    Response -->|"OK"| Envelope["sendSuccess() -> { success: true, status: success, data, meta }"]
    Response -->|"Thrown AppError / Prisma P2002 / Unhandled"| ErrorHandler["errorHandler() Mask 5xx in prod + Sentry captureException"]
```

---

## 3. Database Entity-Relationship Diagram (PostgreSQL / Prisma)

Modelled directly from `backend/prisma/schema.prisma`. All tenant tables carry nullable indexed `branchId` foreign keys backfilled idempotently to Primary Branch `BR-001` (`branch-primary-001`).

```mermaid
erDiagram
    BRANCH {
        string id PK "UUID or branch-primary-001"
        string name UK
        string code UK "e.g. BR-001"
        string location
        string status "ACTIVE | INACTIVE"
    }

    USER {
        string id PK
        string email UK
        string password "bcrypt cost 12"
        string role "SUPER_ADMIN | BRANCH_ADMIN | ADMIN | RECEPTIONIST | TRAINER | STAFF | MEMBER"
        string branchId FK "Indexed (branchId, role, createdAt)"
        string firstName
        string lastName
        string phone
    }

    REFRESH_SESSION {
        string id PK "JWT jti"
        string familyId "Rotation reuse family"
        string userId FK
        string tokenHash UK "SHA-256 hash"
        datetime expiresAt
        datetime revokedAt
        string replacedById
    }

    STAFF_PROFILE {
        string id PK
        string userId UK
        string designation
        string specialization
    }

    MEMBER_PROFILE {
        string id PK
        string branchId FK "Unique per (branchId, memberId)"
        string memberId "Sequential per branch 001..N"
        string userId UK
        string qrCode UK "UUID scanned at reception"
        string trainerId FK "Assigned trainer User.id"
        datetime joiningDate
    }

    MEMBERSHIP_PLAN {
        string id PK
        string branchId FK
        string name
        float price
        int durationDays
        float gstPercentage
        boolean isActive
    }

    SUBSCRIPTION {
        string id PK
        string branchId FK
        string memberId FK
        string planId FK
        datetime startDate
        datetime endDate
        string status "ACTIVE | EXPIRED | FROZEN | CANCELLED"
        string paymentStatus "PAID | PENDING"
        float balanceAmount
    }

    INVOICE {
        string id PK
        string branchId FK
        string invoiceNumber UK
        string memberId FK
        string subscriptionId UK
        float subtotal
        float gstAmount
        float totalAmount
        string status "PENDING | COMPLETED | FAILED | REFUNDED"
    }

    PAYMENT {
        string id PK
        string branchId FK
        string invoiceId FK
        string memberId FK
        string planId FK
        float amount
        int amountInPaise
        string method "CASH | UPI | upi_direct | CREDIT_CARD | SPLIT"
        string utrNumber UK "Direct UPI reference"
        string status "COMPLETED | PENDING_VERIFICATION | CAPTURED | FAILED"
        datetime paymentDate
    }

    EXPENSE {
        string id PK
        string branchId FK
        string title
        string category
        float amount
        int amountInPaise
        datetime date
    }

    ATTENDANCE {
        string id PK
        string branchId FK
        string memberId FK
        datetime checkIn
        datetime checkOut
        datetime date
    }

    BODY_PROGRESS {
        string id PK
        string branchId FK
        string memberId FK
        datetime recordedAt
        float weightKg
        float bodyFatPercent
    }

    EXERCISE {
        string id PK
        string branchId FK
        string name
        string muscleGroup
        string era
        boolean isGlobal
    }

    MEMBER_WORKOUT {
        string id PK
        string branchId FK
        string memberId UK
        string planTitle
        json assignedDays
    }

    FOOD_ITEM {
        string id PK
        string branchId FK
        string name
        string category
        float calories
        float proteinG
        string dietType
    }

    MEMBER_DIET_PLAN {
        string id PK
        string branchId FK
        string memberId UK
        string planTitle
        string goal
        int targetCalories
        json meals
    }

    TRAINER {
        string id PK
        string branchId FK
        string userId UK
        string name
        string commissionModel "PERCENTAGE_OF_PT | FLAT_PER_SESSION | HYBRID"
        int baseSalaryInPaise
        string status "ACTIVE | INACTIVE"
    }

    PT_ASSIGNMENT {
        string id PK
        string branchId FK
        string memberId FK
        string trainerId FK
        string paymentId FK
        string packageTitle
        int totalSessions
        int completedSessions
        string status "ACTIVE | COMPLETED | EXPIRED"
    }

    PT_SESSION_LOG {
        string id PK
        string branchId FK
        string assignmentId FK
        string trainerId FK
        string memberId FK
        datetime sessionDate
        string status "COMPLETED | NO_SHOW | CANCELLED"
    }

    TRAINER_PAYOUT {
        string id PK
        string branchId FK
        string trainerId FK
        string month "YYYY-MM"
        int totalPayableInPaise
        string status "PENDING | PAID"
    }

    PRODUCT {
        string id PK
        string branchId FK
        string name
        string category "Supplement | Apparel | Accessory | Beverage"
        string sku "Unique per (branchId, sku)"
        int sellingPriceInPaise
        int stockQty
    }

    POS_SALE {
        string id PK
        string branchId FK
        string memberId FK
        string invoiceNumber "Unique per (branchId, invoiceNumber)"
        json items
        int totalInPaise
        int totalCogsInPaise
        string paymentMethod "UPI | CASH | CARD"
    }

    NOTIFICATION_LOG {
        string id PK
        string branchId FK
        string memberId FK
        string channel "WHATSAPP | EMAIL"
        string milestone "7_DAYS | 3_DAYS | 1_DAY | EXPIRED"
        string status "SENT | FAILED | SKIPPED"
    }

    AUDIT_LOG {
        string id PK
        string branchId FK
        string actorId
        string actorRole
        string action
        string targetId
    }

    SETTINGS {
        string id PK
        string branchId UK "One settings record per branch"
        string gymName
        string onlinePaymentMode "UPI_DIRECT | RAZORPAY | BOTH"
    }

    BRANCH ||--o{ USER : "scopes accounts"
    BRANCH ||--o{ MEMBER_PROFILE : "isolates roster"
    BRANCH ||--o{ MEMBERSHIP_PLAN : "owns plans"
    BRANCH ||--o{ SUBSCRIPTION : "tracks terms"
    BRANCH ||--o{ INVOICE : "tracks billing"
    BRANCH ||--o{ PAYMENT : "tracks receipts"
    BRANCH ||--o{ EXPENSE : "tracks expenses"
    BRANCH ||--o{ ATTENDANCE : "tracks check-ins"
    BRANCH ||--o{ TRAINER : "employs coaches"
    BRANCH ||--o{ PRODUCT : "stocks inventory"
    BRANCH ||--o{ POS_SALE : "records retail sales"
    BRANCH ||--o| SETTINGS : "configures branch"
    BRANCH ||--o{ AUDIT_LOG : "scopes audit trail"

    USER ||--o| MEMBER_PROFILE : "member profile"
    USER ||--o| STAFF_PROFILE : "staff profile"
    USER ||--o| TRAINER : "trainer link"
    USER ||--o{ REFRESH_SESSION : "refresh tokens"
    USER ||--o{ MEMBER_PROFILE : "assignedTrainer"

    MEMBER_PROFILE ||--o{ SUBSCRIPTION : "subscribes"
    MEMBERSHIP_PLAN ||--o{ SUBSCRIPTION : "defines terms"
    MEMBER_PROFILE ||--o{ INVOICE : "billed"
    SUBSCRIPTION ||--o| INVOICE : "generates"
    INVOICE ||--o{ PAYMENT : "settled by"
    MEMBER_PROFILE ||--o{ ATTENDANCE : "checks in"
    MEMBER_PROFILE ||--o{ BODY_PROGRESS : "logs metrics"
    MEMBER_PROFILE ||--o| MEMBER_WORKOUT : "follows routine"
    MEMBER_PROFILE ||--o| MEMBER_DIET_PLAN : "follows nutrition"
    MEMBER_PROFILE ||--o{ NOTIFICATION_LOG : "receives reminders"
    MEMBER_PROFILE ||--o{ PT_ASSIGNMENT : "books PT"
    MEMBER_PROFILE ||--o{ POS_SALE : "purchases items"

    TRAINER ||--o{ PT_ASSIGNMENT : "coaches"
    PT_ASSIGNMENT ||--o{ PT_SESSION_LOG : "records sessions"
    TRAINER ||--o{ TRAINER_PAYOUT : "earns payouts"
```

### Key Compound Indexes & Constraints (`backend/prisma/schema.prisma`)
- **`MemberProfile`:** `@@unique([branchId, memberId])`, `@@index([branchId, memberId])`, `@@index([branchId, createdAt])`, `@@index([branchId, joiningDate])`, `@@index([trainerId])`
- **`User`:** `@@index([branchId, role])`, `@@index([branchId, createdAt])`, `@@index([branchId, role, createdAt])`, `@@index([role, createdAt])`
- **`Subscription`, `Invoice`, `Payment`:** `Subscription` indexes `(branchId, status, endDate)`, `(branchId, createdAt)`, `(branchId, paymentStatus)`; `Invoice` indexes `(branchId, createdAt)`, `(branchId, status)`; `Payment` indexes `(branchId, paymentDate)`, `(branchId, status, paymentDate)`, `(branchId, status, submittedAt)`, `(branchId, method, status)`
- **`Trainers`, `POS`, `Progress` & `Notifications`:** `TrainerPayout` `@@unique([branchId, trainerId, month])`; `Product` `@@unique([branchId, sku])`; `POSSale` `@@unique([branchId, invoiceNumber])`; `NotificationLog` `@@unique([memberId, channel, milestone, cycleExpiryDate])`; `BodyProgress` `@@index([branchId, memberId, recordedAt])`

---

## 4. CI/CD Quality Gates, Native Release & Scheduled Automation

Derived directly from `.github/workflows/ci.yml`, `.github/workflows/cd.yml`, `.github/workflows/build-3-apps.yml`, `.github/workflows/expiry-reminders.yml`, and `.github/workflows/backup-db.yml`.

```mermaid
flowchart TD
    Push(["Git Push / PR (main or master)"]) --> BackendCI["Job: backend-ci (ci.yml) prisma validate -> build:prod -> test:baseline -> test:coverage"]
    Push --> WebCI["Job: web-ci (ci.yml) eslint -> tsc --noEmit -> next build"]
    BackendCI --> E2ECI["Job: e2e-ci (ci.yml) Playwright Chromium (Desktop + Mobile specs)"]
    WebCI --> E2ECI

    Push --> NativeBuild["Workflow: build-3-apps.yml (master push, v* tag, or manual dispatch)"]
    NativeBuild --> AndroidJob["Job: build-android (Ubuntu) SDK 36 + build-web-static (NATIVE_APP=1) -> Capacitor APK"]
    NativeBuild --> WindowsJob["Job: build-windows (Windows) Tauri v2 + build-web-static (NATIVE_APP=1) -> NSIS EXE"]
    NativeBuild --> IOSJob["Job: build-ios (macOS) Xcode + build-web-static (NATIVE_APP=1) -> Capacitor IPA"]
    AndroidJob --> TagCheck{"Tag starts with v?"}
    WindowsJob --> TagCheck
    IOSJob --> TagCheck
    TagCheck -->|"Yes"| GHRelease["Job: publish-release Create GitHub Release with .apk, .exe, and .ipa"]
    TagCheck -->|"Branch Push / Dispatch"| Artifacts["Upload CI Build Artifacts"]

    E2ECI -->|"PR Complete"| DonePR(["CI Status Reported to GitHub"])
    E2ECI -->|"CI Success on main/master triggers cd.yml"| DBMigrate["Job: migrate-database (cd.yml) prisma db push --accept-data-loss=false + migrate-multi-branch"]

    DBMigrate --> RenderHook["Job: deploy-backend Trigger RENDER_DEPLOY_HOOK_URL"]
    RenderHook --> HealthLoop["Smoke Test Loop: GET BACKEND_HEALTH_URL"]
    HealthLoop -->|"HTTP != 200 or db != up"| AutoRollback["Automatic Rollback: POST RENDER_ROLLBACK_HOOK_URL + Fail Pipeline"]
    HealthLoop -->|"HTTP 200 and db = up"| StageWeb["Job: deploy-frontend (Vercel) vercel pull -> vercel build --prod -> deploy --prebuilt"]

    StageWeb --> StageSmoke["Verify Staged URL: GET /login & /manifest.webmanifest return 200"]
    StageSmoke -->|"Smoke Passed"| Promote["Atomic Live Cutover: vercel promote --yes"]
    StageSmoke -->|"Smoke Failed"| BlockPromote(["Live Domain Untouched"])

    CronReminders(["Daily 09:00 IST Cron (expiry-reminders.yml)"]) --> WakeHealth["Wake Backend GET /health -> POST /api/cron/expiry-reminders"]
    CronBackup(["Daily 02:00 UTC Cron (backup-db.yml)"]) --> PgDump["pg_dump | gzip -9 | AES-256-GCM | SHA-256 -> R2/S3 Upload + GFS Prune (7d/4w/12m)"]
```
