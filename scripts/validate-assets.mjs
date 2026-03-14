import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const soundsPath = path.join(root, "src/lib/sounds.json");
const publicDir = path.join(root, "public");

const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;

const sounds = JSON.parse(fs.readFileSync(soundsPath, "utf8"));
const missing = [];
const oversize = [];

for (const [name, rel] of Object.entries(sounds)) {
  const relPath = rel.startsWith("/") ? rel.slice(1) : rel;
  const abs = path.join(publicDir, relPath);
  if (!fs.existsSync(abs)) {
    missing.push({ name, rel });
    continue;
  }

  const stat = fs.statSync(abs);
  const isAudio = /\.(mp3|wav|ogg|aif|aiff)$/i.test(abs);
  const limit = isAudio ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES;
  if (stat.size > limit) {
    oversize.push({
      name,
      rel,
      sizeKb: Math.round(stat.size / 1024),
      limitKb: Math.round(limit / 1024),
    });
  }
}

if (missing.length) {
  console.error("Missing assets:");
  for (const item of missing) {
    console.error(`- ${item.name}: ${item.rel}`);
  }
}

if (oversize.length) {
  console.error("Oversized assets:");
  for (const item of oversize) {
    console.error(
      `- ${item.name}: ${item.rel} (${item.sizeKb}KB > ${item.limitKb}KB limit)`,
    );
  }
}

if (missing.length || oversize.length) {
  process.exit(1);
}

console.log("Asset validation passed.");
