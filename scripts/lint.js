// Pixlane lint: zero dependencies.
// 1. Syntax-check every JavaScript file with `node --check`.
// 2. Scan repo text files for leaked secrets.
// Exits non-zero with a clear report when anything fails.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));

const JS_DIRS = ['public/js', 'bin', 'scripts', 'test'];
const JS_FILES = ['server.js'];
const SKIP_DIRS = new Set(['.git', 'node_modules']);
const TEXT_EXTS = new Set([
  '.js', '.mjs', '.cjs', '.json', '.html', '.css', '.md', '.yml', '.yaml',
  '.txt', '.svg', '.webmanifest', '.toml', '.sh',
]);
const TEXT_NAMES = new Set(['Dockerfile', '.gitignore', '.dockerignore', 'LICENSE']);

const SECRET_PATTERNS = [
  { name: 'GitHub personal access token', regex: /\bghp_[A-Za-z0-9]{20,}\b/ },
  { name: 'GitHub OAuth token', regex: /\bgho_[A-Za-z0-9]{20,}\b/ },
  { name: 'GitHub fine-grained token', regex: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { name: 'AWS access key id', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Private key block', regex: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: 'Hardcoded password assignment', regex: /\bpassword\s*=\s*['"][^'"]{4,}['"]/i },
  { name: 'Bearer token literal', regex: /\bBearer\s+[A-Za-z0-9._-]{24,}\b/ },
];

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name), out);
    } else if (entry.isFile()) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

let failures = 0;

// --- 1. Syntax check -------------------------------------------------------
const jsFiles = [
  ...JS_FILES.map((f) => join(ROOT, f)).filter((f) => existsSync(f)),
  ...JS_DIRS.flatMap((d) => walk(join(ROOT, d))).filter((f) => ['.js', '.mjs'].includes(extname(f))),
];
console.log(`Syntax check: ${jsFiles.length} JavaScript file(s)`);
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${relative(ROOT, file)}`);
    console.error(String(error.stderr || error.message).trim());
  }
}

// --- 2. Secret scan --------------------------------------------------------
// This file contains the patterns themselves, so it is excluded by name.
const selfPath = resolve(fileURLToPath(import.meta.url));
const textFiles = walk(ROOT).filter((f) => {
  if (resolve(f) === selfPath) return false;
  const name = f.split('/').pop();
  if (TEXT_NAMES.has(name)) return true;
  if (!TEXT_EXTS.has(extname(f).toLowerCase())) return false;
  return statSync(f).size < 2_000_000;
});
console.log(`Secret scan: ${textFiles.length} text file(s)`);
for (const file of textFiles) {
  let content;
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  for (const { name, regex } of SECRET_PATTERNS) {
    if (regex.test(content)) {
      failures += 1;
      console.error(`FAIL ${relative(ROOT, file)}: possible ${name} found`);
    }
  }
}

if (failures) {
  console.error(`\nLint failed with ${failures} problem(s).`);
  process.exit(1);
}
console.log('Lint passed: syntax OK, no secrets found.');
