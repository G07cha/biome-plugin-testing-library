// Prints the CHANGELOG.md section for a version tag (used by the release workflow).
import { readFileSync } from 'node:fs';

const version = (process.argv[2] ?? '').replace(/^v/, '');
const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
const start = changelog.indexOf(`## ${version}`);
if (start < 0) {
	console.error(`CHANGELOG.md has no section for ${version}`);
	process.exit(1);
}
const next = changelog.indexOf('\n## ', start + 1);
console.log(changelog.slice(start, next < 0 ? undefined : next).trim());
