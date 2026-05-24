import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

const maxGzipKB = Number(process.env.MAX_GZIP_KB ?? 8);
const file = "dist/index.js";
const bytes = readFileSync(file);
const gzipKB = gzipSync(bytes).length / 1024;
const rawKB = bytes.length / 1024;

console.log(`${file}: ${rawKB.toFixed(1)} KB raw, ${gzipKB.toFixed(1)} KB gzip`);
console.log(`Limit: ${maxGzipKB.toFixed(1)} KB gzip`);

if (gzipKB > maxGzipKB) {
  console.error(`Bundle size limit exceeded: ${gzipKB.toFixed(1)} KB gzip > ${maxGzipKB.toFixed(1)} KB gzip`);
  process.exitCode = 1;
}
