// Sets the release version everywhere it's written: package.json and its lock file, the Cargo workspace (which every
// crate and, through src-tauri, the installer take it from) and the README headings. Usage: npm run version:set 0.12.0
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error("Usage: npm run version:set <major.minor.patch>");
  process.exit(1);
}

const replace = (file, pattern, replacement) => {
  const text = readFileSync(file, "utf8");
  if (!pattern.test(text)) throw new Error(`No version found in ${file}`);
  writeFileSync(file, text.replace(pattern, replacement));
};

execSync(`npm version ${version} --no-git-tag-version --allow-same-version`, { stdio: "inherit" });
replace("Cargo.toml", /(\[workspace\.package\]\s*\nversion = )"[^"]+"/, `$1"${version}"`);
replace("README.md", /\(v\d+\.\d+\.\d+\)/, `(v${version})`);
replace("README.md", /## What v\d+\.\d+\.\d+ reads/, `## What v${version} reads`);
execSync("cargo update --workspace --offline", { stdio: "inherit" });
console.log(`Version set to ${version}. Commit it as "Release v${version}", tag it v${version} and push both.`);
