# Building the 3 Native Apps (Android APK, Windows EXE & iOS IPA)

Lakzee Fitness Studio compiles **one shared Next.js frontend** (`web/`) into three native installers:
- **Android Mobile App** (`.apk`) via Capacitor 8
- **Windows Desktop App** (`.exe` NSIS installer) via Tauri v2 + WebView2
- **iOS Mobile App** (`.ipa`) via Capacitor 8 + Xcode

All builds inject zero hardcoded secrets: set `NEXT_PUBLIC_API_BASE_URL` (or `BACKEND_BASE_URL` / `API_BASE_URL`) at build time so the bundled login-only frontend talks to your live backend server.

> **Login-Only Native Behavior:** Static native exports (`NEXT_PUBLIC_NATIVE_APP=1`) strip the public marketing homepage from `web/out/index.html`. Launching Windows `.exe`, Android `.apk`, or iOS `.ipa` opens directly to Sign In (or immediately forwards existing sessions) and routes users straight to **Admin Dashboard** (`/admin/dashboard` or `/admin/members` for `TRAINER`) or **Member Dashboard** (`/member/dashboard`).

---

## 1. Local Builds on Windows

### Prerequisites
- **Shared Static Bundle:** Node.js 22+ (`npm --prefix web ci`)
- **Windows Desktop (`.exe`):**
  - Rust stable (`https://rustup.rs` -> `winget install Rustlang.Rustup`)
  - Microsoft Visual Studio C++ Build Tools (Desktop development with C++) & Microsoft Edge WebView2 Runtime (preinstalled on Windows 10/11)
- **Android (`.apk`):**
  - Java 21 JDK (`JAVA_HOME`)
  - Android Studio / Android SDK (`ANDROID_HOME` & platform tools installed)

### Commands (Run from Repository Root)

```powershell
# Set your production backend URL before bundling static assets
$env:NEXT_PUBLIC_API_BASE_URL = "https://your-backend-service.onrender.com/api"

# 1. Build only the static frontend bundle into web/out/
npm run build:web

# 2. Sync web/out/ and plugins into Android & iOS native shells
npm run mobile:sync

# 3. Build Windows Desktop Installer (.exe NSIS)
npm run build:exe
# Output: src-tauri/target/release/bundle/nsis/Lakzee Fitness_1.0.0_x64-setup.exe

# 4. Build Android APK locally via Gradle
npm run build:apk
# Output (debug fallback): web/android/app/build/outputs/apk/debug/app-debug.apk
# Output (signed release): web/android/app/build/outputs/apk/release/app-release.apk
```

### Optional Local Release Signing for Android
Set these environment variables before running `npm run build:apk` to build a Play-Store-ready signed release APK:
```powershell
$env:ANDROID_KEYSTORE_PATH = "C:\secure\lakzee-release.jks"
$env:ANDROID_KEYSTORE_PASSWORD = "your-store-password"
$env:ANDROID_KEY_ALIAS = "lakzee"
$env:ANDROID_KEY_PASSWORD = "your-key-password"
```

---

## 2. Building `.ipa`, `.apk` & `.exe` in the Cloud (GitHub Actions)

Because `.ipa` packaging requires macOS + Xcode, `.github/workflows/build-3-apps.yml` runs three parallel cloud runners (`ubuntu-latest`, `windows-latest`, `macos-latest`) and produces all three installers simultaneously.

### Triggering a Build
1. **Manual Test Run:** Open GitHub -> **Actions** -> **Build 3 Native Apps (Android APK, Windows EXE, iOS IPA)** -> **Run workflow**. Download `android-apk`, `windows-exe`, and `ios-ipa` artifacts directly from the run page.
2. **Unified Release Tag:** Push a semantic version tag:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
   When all three platform jobs succeed, the `publish-release` job creates a single GitHub Release containing `.apk`, `.exe`, and `.ipa` together.

### Opening iOS Locally on macOS
```bash
npm run ios:open
```

---

## 3. Repository Variables & GitHub Secrets

Configure these under **GitHub Repository -> Settings -> Secrets and variables -> Actions**:

| Name | Kind | Required? | Purpose |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_API_BASE_URL` | Variable (or Secret) | **Recommended** | Live backend API base URL (also accepts `NEXT_PUBLIC_API_URL`, `API_BASE_URL`, `API_URL`, `BACKEND_BASE_URL`, `BACKEND_URL`, `PRODUCTION_API_URL`, or `BACKEND_HEALTH_URL`; `/api` is auto-appended). Apps also support configuring Server URL directly on `/login`. |
| `ANDROID_KEYSTORE_BASE64` | Secret | Optional | Base64-encoded `.jks` keystore (`base64 -w0 release.jks`). Without it, CI builds debug & unsigned APKs cleanly. |
| `ANDROID_KEYSTORE_PASSWORD` | Secret | Optional | Keystore password. |
| `ANDROID_KEY_ALIAS` | Secret | Optional | Key alias inside keystore. |
| `ANDROID_KEY_PASSWORD` | Secret | Optional | Key password (falls back to store password if omitted). |
| `APPLE_CERTIFICATE_BASE64` | Secret | Optional | Base64-encoded Apple Distribution `.p12` certificate. Without it, CI produces an unsigned `.ipa` for testing/re-signing. |
| `APPLE_CERTIFICATE_PASSWORD` | Secret | Optional | Password protecting the `.p12` certificate. |
| `APPLE_PROVISIONING_PROFILE_BASE64` | Secret | Optional | Base64-encoded `.mobileprovision` profile for `com.lakzeefitness.app`. |
| `APPLE_TEAM_ID` | Secret | Optional | 10-character Apple Developer Team ID. |
| `APPLE_KEYCHAIN_PASSWORD` | Secret | Optional | Temporary CI macOS keychain password. |

---

## 4. Platform Security & Native Integrations Summary
- **Dual-Mode Auth:** Web keeps `HttpOnly` cookies unchanged. Native apps send `X-Client-Type: native` on `/api/auth/login`, `/api/auth/register`, `/api/auth/refresh`, and `/api/auth/logout`, storing refresh tokens inside **Android Keystore**, **iOS Keychain**, and **Windows Credential Manager**.
- **QR Attendance Scanner:** Requests OS Camera permission natively before WebView camera stream initialization; webcam access works seamlessly inside Windows WebView2 for front-desk kiosk scanning.
- **UPI & WhatsApp Intents:** Android `<queries>` (`upi://`, `tez://`, `phonepe://`, `paytmmp://`, `whatsapp://`) and iOS `LSApplicationQueriesSchemes` are preconfigured for Razorpay UPI & WhatsApp launch.
- **PDF Receipts & Diet Charts:** Desktop exports save directly to Windows `Downloads`; mobile exports write natively and open the OS Share / Save sheet.
