import { readFileSync } from "node:fs";

const checks = [
  ["README.md", "ızgara"],
  ["README.md", "İ/ı"],
  ["README.md", "Ə/ə"],
  ["README.md", "ß -> ss"],
  ["benchmark/shared.mjs", "Çıtır Tavuk Burger"],
  ["benchmark/shared.mjs", "ızgara"],
  ["src/index.ts", "İ"],
  ["src/index.ts", "Ə"]
];

let failed = false;

for (const [file, expected] of checks) {
  const text = readFileSync(file, "utf8");
  if (!text.includes(expected)) {
    console.error(`${file} is missing expected UTF-8 text: ${expected}`);
    failed = true;
  }
}

if (failed) {
  process.exitCode = 1;
} else {
  console.log("Docs/source UTF-8 sanity checks passed.");
}
