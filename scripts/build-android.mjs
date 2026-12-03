import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const androidDir = path.join(repoRoot, "web", "android");
const isWin = process.platform === "win32";
const gradleCmd = isWin ? path.join(androidDir, "gradlew.bat") : "./gradlew";

if (!fs.existsSync(gradleCmd) && !isWin) {
  console.error(`Missing Gradle wrapper at ${gradleCmd}`);
  process.exit(1);
}

const hasReleaseKeystore = Boolean(
  process.env.ANDROID_KEYSTORE_PATH &&
    process.env.ANDROID_KEYSTORE_PASSWORD &&
    process.env.ANDROID_KEY_ALIAS
);

const task = hasReleaseKeystore ? "assembleRelease" : "assembleDebug";
console.log(`Running Gradle task: ${task} in ${androidDir}`);

const res = spawnSync(gradleCmd, [task], {
  cwd: androidDir,
  env: process.env,
  stdio: "inherit",
  shell: isWin,
});

if (res.error) {
  console.error(res.error);
  process.exit(1);
}

process.exit(res.status ?? 1);
