import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const webDir = path.join(repoRoot, "web");
const require = createRequire(path.join(webDir, "package.json"));
const sharp = require("sharp");

const OBSIDIAN = { r: 10, g: 10, b: 12, alpha: 1 };
const GOLD = "#DBA12C";

function createCircleMaskSvg(size, ringStrokeWidth = 0) {
  const half = size / 2;
  const r = half - Math.max(4, ringStrokeWidth);
  return Buffer.from(
    `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${half}" cy="${half}" r="${r}" fill="white" />
    </svg>`
  );
}

function createGoldRingSvg(size, strokeWidth, radiusRatio = 0.45) {
  const half = size / 2;
  const r = Math.round(size * radiusRatio);
  return Buffer.from(
    `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="glow" cx="50%" cy="50%" r="50%">
          <stop offset="62%" stop-color="${GOLD}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${GOLD}" stop-opacity="0" />
        </radialGradient>
      </defs>
      <circle cx="${half}" cy="${half}" r="${Math.round(r * 1.15)}" fill="url(#glow)" />
      <circle cx="${half}" cy="${half}" r="${r}" fill="none" stroke="${GOLD}" stroke-width="${strokeWidth}" />
    </svg>`
  );
}

function packPngsIntoIco(pngEntries) {
  const count = pngEntries.length;
  const headerSize = 6 + count * 16;
  const totalSize = headerSize + pngEntries.reduce((sum, e) => sum + e.buffer.length, 0);
  const out = Buffer.alloc(totalSize);

  out.writeUInt16LE(0, 0);
  out.writeUInt16LE(1, 2);
  out.writeUInt16LE(count, 4);

  let dataOffset = headerSize;
  pngEntries.forEach(({ size, buffer }, idx) => {
    const entryOffset = 6 + idx * 16;
    out.writeUInt8(size >= 256 ? 0 : size, entryOffset);
    out.writeUInt8(size >= 256 ? 0 : size, entryOffset + 1);
    out.writeUInt8(0, entryOffset + 2);
    out.writeUInt8(0, entryOffset + 3);
    out.writeUInt16LE(1, entryOffset + 4);
    out.writeUInt16LE(32, entryOffset + 6);
    out.writeUInt32LE(buffer.length, entryOffset + 8);
    out.writeUInt32LE(dataOffset, entryOffset + 12);

    buffer.copy(out, dataOffset);
    dataOffset += buffer.length;
  });

  return out;
}

async function buildCircularEmblem(logoPath, emblemSize) {
  const mask = createCircleMaskSvg(emblemSize);
  const raw = await sharp(logoPath)
    .resize(emblemSize, emblemSize, { fit: "cover" })
    .ensureAlpha()
    .png()
    .toBuffer();

  return sharp(raw)
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toBuffer();
}

async function main() {
  const logoPath = path.join(webDir, "public", "logo.jpg");
  if (!fs.existsSync(logoPath)) {
    throw new Error(`Missing source logo at ${logoPath}`);
  }

  const capAssetsDir = path.join(webDir, "assets");
  const tauriIconsDir = path.join(repoRoot, "src-tauri", "icons");
  fs.mkdirSync(capAssetsDir, { recursive: true });
  fs.mkdirSync(tauriIconsDir, { recursive: true });

  // 1. Unified 1024x1024 Obsidian + Gold Emblem for Android, iOS & Windows
  const iconSize = 1024;
  const emblem1024 = await buildCircularEmblem(logoPath, 720);
  const goldRing1024 = createGoldRingSvg(iconSize, 22, 0.38);

  const iconOnlyBuf = await sharp({
    create: { width: iconSize, height: iconSize, channels: 4, background: OBSIDIAN },
  })
    .composite([
      { input: goldRing1024, gravity: "center" },
      { input: emblem1024, gravity: "center" },
    ])
    .png()
    .toBuffer();

  await sharp(iconOnlyBuf).toFile(path.join(capAssetsDir, "icon-only.png"));

  // Adaptive icon foreground (safe center zone for Android adaptive mask) + background
  const emblemAdaptive = await buildCircularEmblem(logoPath, 580);
  const goldRingAdaptive = createGoldRingSvg(iconSize, 18, 0.31);
  await sharp({
    create: {
      width: iconSize,
      height: iconSize,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: goldRingAdaptive, gravity: "center" },
      { input: emblemAdaptive, gravity: "center" },
    ])
    .png()
    .toFile(path.join(capAssetsDir, "icon-foreground.png"));

  await sharp({
    create: { width: iconSize, height: iconSize, channels: 4, background: OBSIDIAN },
  })
    .png()
    .toFile(path.join(capAssetsDir, "icon-background.png"));

  // 2. Unified 2732x2732 Splash Screens (#0A0A0C + #DBA12C)
  const splashSize = 2732;
  const splashEmblem = await buildCircularEmblem(logoPath, 640);
  const splashHalo = createGoldRingSvg(1024, 16, 0.35);

  const splashBuf = await sharp({
    create: { width: splashSize, height: splashSize, channels: 4, background: OBSIDIAN },
  })
    .composite([
      { input: splashHalo, gravity: "center" },
      { input: splashEmblem, gravity: "center" },
    ])
    .png()
    .toBuffer();

  await sharp(splashBuf).toFile(path.join(capAssetsDir, "splash.png"));
  await sharp(splashBuf).toFile(path.join(capAssetsDir, "splash-dark.png"));

  // 3. Tauri v2 Windows Icons (.ico + PNGs)
  const roundedIconSvg = Buffer.from(
    `<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
      <rect x="32" y="32" width="960" height="960" rx="220" ry="220" fill="white" />
    </svg>`
  );
  const desktopBaseBuf = await sharp(iconOnlyBuf)
    .composite([{ input: roundedIconSvg, blend: "dest-in" }])
    .png()
    .toBuffer();

  await sharp(desktopBaseBuf).resize(32, 32).png().toFile(path.join(tauriIconsDir, "32x32.png"));
  await sharp(desktopBaseBuf).resize(128, 128).png().toFile(path.join(tauriIconsDir, "128x128.png"));
  await sharp(desktopBaseBuf).resize(256, 256).png().toFile(path.join(tauriIconsDir, "128x128@2x.png"));
  await sharp(desktopBaseBuf).resize(512, 512).png().toFile(path.join(tauriIconsDir, "icon.png"));

  const icoSizes = [16, 32, 48, 64, 128, 256];
  const pngEntries = await Promise.all(
    icoSizes.map(async (size) => ({
      size,
      buffer: await sharp(desktopBaseBuf).resize(size, size).png().toBuffer(),
    }))
  );
  fs.writeFileSync(path.join(tauriIconsDir, "icon.ico"), packPngsIntoIco(pngEntries));

  console.log("Generated Capacitor assets (web/assets/*) and Windows Tauri icons (src-tauri/icons/*).");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
