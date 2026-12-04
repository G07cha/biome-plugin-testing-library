// Builds the plugin bundle once per vitest run (§7.3 step 4); tests read TL_BUNDLE.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildBundle, REPO } from './harness.ts';

export default async function setup() {
	const dir = join(REPO, 'tests/.tmp/bundle');
	mkdirSync(dir, { recursive: true });
	process.env.TL_BUNDLE = await buildBundle(dir);
}
