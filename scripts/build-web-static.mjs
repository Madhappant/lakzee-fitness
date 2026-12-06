import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function normalizeApiBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    let cleanPath = parsed.pathname.replace(/\/+$/, "");
    if (cleanPath.endsWith("/api/health")) {
      cleanPath = cleanPath.slice(0, -"/health".length);
    } else if (cleanPath.endsWith("/health")) {
      cleanPath = cleanPath.slice(0, -"/health".length);
    }
    if (!cleanPath.endsWith("/api")) {
      cleanPath = `${cleanPath}/api`;
    }
    parsed.pathname = cleanPath;
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

const rawCandidate =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.API_BASE_URL ||
  process.env.API_URL ||
  process.env.VITE_API_BASE_URL ||
  process.env.BACKEND_BASE_URL ||
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  process.env.PRODUCTION_API_URL ||
  process.env.BACKEND_HEALTH_URL ||
  "";

const apiBaseUrl = normalizeApiBaseUrl(rawCandidate);

if (rawCandidate && !apiBaseUrl) {
  console.error(
    `[build-web-static] ERROR: Provided backend URL "${rawCandidate}" is not a valid http/https URL.`
  );
  process.exit(1);
}

const env = {
  ...process.env,
  NEXT_OUTPUT_EXPORT: "1",
  NEXT_PUBLIC_NATIVE_APP: "1",
};

if (apiBaseUrl) {
  env.NEXT_PUBLIC_API_BASE_URL = apiBaseUrl;
  env.NEXT_PUBLIC_API_URL = apiBaseUrl;
  console.log(`[build-web-static] Bundling login-only native app against API: ${apiBaseUrl}`);
} else {
  console.warn(
    "[build-web-static] WARNING: No API base URL env var set; falling back to http://localhost:5000/api (users can set Server URL inside the app on /login)."
  );
}

const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const result = spawnSync(npmCmd, ["--prefix", "web", "run", "build"], {
  cwd: repoRoot,
  env,
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

if ((result.status ?? 1) !== 0) {
  process.exit(result.status ?? 1);
}

const exportedIndexPath = path.join(repoRoot, "web", "out", "index.html");
if (!fs.existsSync(exportedIndexPath)) {
  console.error(`[build-web-static] ERROR: Expected static entry not found at ${exportedIndexPath}`);
  process.exit(1);
}

const exportedIndexHtml = fs.readFileSync(exportedIndexPath, "utf8");
if (exportedIndexHtml.includes("See membership plans")) {
  console.error(
    "[build-web-static] ERROR: Static native export index.html still contains marketing home markup."
  );
  process.exit(1);
}

console.log("[build-web-static] Verified login-only static export at web/out/index.html");
process.exit(0);
