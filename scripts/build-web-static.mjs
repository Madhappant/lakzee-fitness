import { spawnSync } from "node:child_process";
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

const apiBaseUrl = normalizeApiBaseUrl(
  process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.VITE_API_BASE_URL ||
    process.env.BACKEND_BASE_URL ||
    process.env.BACKEND_HEALTH_URL ||
    ""
);

const env = {
  ...process.env,
  NEXT_OUTPUT_EXPORT: "1",
};

if (apiBaseUrl) {
  env.NEXT_PUBLIC_API_BASE_URL = apiBaseUrl;
  env.NEXT_PUBLIC_API_URL = apiBaseUrl;
  console.log(`[build-web-static] Bundling static apps against API: ${apiBaseUrl}`);
} else {
  console.warn(
    "[build-web-static] WARNING: No NEXT_PUBLIC_API_BASE_URL / NEXT_PUBLIC_API_URL / BACKEND_BASE_URL set; falling back to http://localhost:5000/api (users can set Server URL inside the app on /login)."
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

process.exit(result.status ?? 1);
