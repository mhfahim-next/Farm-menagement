// Builds a self-contained copy of the app for hosts that run Node themselves
// (cPanel "Setup Node.js App", a VPS). See docs/DEPLOY-CPANEL.md.
//
//   npm run build:standalone
//
// Result: .next/standalone (server.js + only the node_modules it needs, with
// public/ and .next/static copied in) and farmflows-standalone.zip to upload.
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (cmd, env = {}) => execSync(cmd, { stdio: "inherit", env: { ...process.env, ...env } });

// Start from a clean standalone folder but keep .next/cache (faster rebuilds).
rmSync(".next/standalone", { recursive: true, force: true });
run("npx next build", { STANDALONE: "1", NEXT_TELEMETRY_DISABLED: "1" });

const out = ".next/standalone";
if (!existsSync(join(out, "server.js"))) {
  console.error("No .next/standalone/server.js: was output: 'standalone' turned on?");
  process.exit(1);
}

// server.js serves these itself once they are next to it.
cpSync("public", join(out, "public"), { recursive: true });
cpSync(".next/static", join(out, ".next/static"), { recursive: true });

// Image optimisation uses sharp, whose native part is per platform. A build on a
// Mac or Windows machine only has that machine's copy, so add the one for a
// Linux x64 server (almost every cPanel host). TARGET=none skips this.
const target = process.env.TARGET ?? "linux-x64";
if (target !== "none" && `${process.platform}-${process.arch}` !== target) {
  const sharp = JSON.parse(readFileSync("node_modules/sharp/package.json", "utf8"));
  const tmp = mkdtempSync(join(tmpdir(), "sharp-"));
  for (const [pkg, version] of Object.entries(sharp.optionalDependencies)) {
    if (!pkg.endsWith(target)) continue;
    const file = execSync(`npm pack ${pkg}@${version} --silent --pack-destination ${tmp}`, { encoding: "utf8" }).trim().split("\n").pop();
    const dest = join(out, "node_modules", pkg);
    mkdirSync(dest, { recursive: true });
    run(`tar -xzf ${join(tmp, file)} -C ${dest} --strip-components=1`);
    console.log(`Added ${pkg}@${version} for the server.`);
  }
  rmSync(tmp, { recursive: true, force: true });
}

// Secrets belong in the host's environment variables, not in the upload.
for (const name of readdirSync(out)) {
  if (name.startsWith(".env")) rmSync(join(out, name), { force: true });
}

rmSync("farmflows-standalone.zip", { force: true });
run(`cd ${out} && zip -qr ../../farmflows-standalone.zip .`);
console.log("\nReady: farmflows-standalone.zip (upload it and extract into the app folder).");
