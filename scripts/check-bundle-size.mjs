import fs from "node:fs";
import path from "node:path";

const distAssets = path.join(process.cwd(), "dist", "assets");
const MAX_ENTRY_KB = 350;

if (!fs.existsSync(distAssets)) {
  console.error("dist/assets not found. Run `npm run build` first.");
  process.exit(1);
}

const files = fs.readdirSync(distAssets);
const jsEntries = files.filter((f) => /^index-.*\.js$/.test(f));
if (jsEntries.length === 0) {
  console.error("No entry bundle file found.");
  process.exit(1);
}

let hasFailure = false;
for (const file of jsEntries) {
  const abs = path.join(distAssets, file);
  const sizeKb = fs.statSync(abs).size / 1024;
  if (sizeKb > MAX_ENTRY_KB) {
    hasFailure = true;
    console.error(`${file} is ${sizeKb.toFixed(1)}KB (max ${MAX_ENTRY_KB}KB).`);
  } else {
    console.log(`${file} is ${sizeKb.toFixed(1)}KB`);
  }
}

if (hasFailure) {
  process.exit(1);
}
