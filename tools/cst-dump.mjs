#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
// Prints Biome's CST for a snippet, as seen by JS plugins.
// Usage: node tools/cst-dump.mjs '<code>' [ext=tsx]   (or pipe code on stdin with '-')
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const code = process.argv[2] === '-' || !process.argv[2] ? readFileSync(0, 'utf8') : process.argv[2];
const ext = process.argv[3] ?? 'tsx';
const dir = mkdtempSync(join(tmpdir(), 'cst-dump-'));
writeFileSync(join(dir, `snippet.${ext}`), code);
writeFileSync(
	join(dir, 'plugin.mjs'),
	`
import { defineRule, ast, registerDiagnostic } from "@biomejs/runtime/plugin";
function dump(el, depth, out) {
  const pad = "  ".repeat(depth);
  if (typeof el.childrenWithTokens !== "function") { out.push(pad + el.kind + " " + JSON.stringify(el.text)); return; }
  out.push(pad + el.kind + (el.childrenWithTokens().length ? "" : " (empty)"));
  for (const c of el.childrenWithTokens()) dump(c, depth + 1, out);
}
export const dumpCst = defineRule({ query: ast("JS_MODULE", "JS_SCRIPT"), run(root) {
  const out = []; dump(root, 0, out); registerDiagnostic(root, "information", "\\n" + out.join("\\n"));
}});`,
);
writeFileSync(
	join(dir, 'biome.json'),
	JSON.stringify({
		plugins: ['./plugin.mjs'],
		linter: { rules: { preset: 'none' } },
		formatter: { enabled: false },
		assist: { enabled: false },
	}),
);
let raw;
try {
	raw = execFileSync(
		join(repo, 'node_modules/.bin/biome'),
		['lint', '--reporter=json', '--max-diagnostics=none', `snippet.${ext}`],
		{ cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
	);
} catch (e) {
	raw = e.stdout;
}
const line = raw.split('\n').find((l) => l.startsWith('{"summary"'));
for (const d of JSON.parse(line).diagnostics) console.log(`[${d.category}] ${d.message}`);
rmSync(dir, { recursive: true, force: true });
