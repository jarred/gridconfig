// Runs after `svelte-package`. It makes the published package plain JavaScript that needs no
// bundler:
//
// 1. The source imports other source files with `.ts` (`../core/runtime.ts`). svelte-package
//    keeps these specifiers. This script changes each relative `.ts` specifier to `.js`.
// 2. The inspector imports its stylesheet with `./style.css?raw`, which only a bundler such as
//    Vite understands. This script puts the text of the stylesheet in the built file.
//
// Usage: node scripts/postbuild.js [dist]
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(process.argv[2] ?? join(root, 'dist'));

const SPECIFIER = /(['"])(\.\.?\/[^'"\n]+)\.ts\1/g;
for (const entry of readdirSync(dist, { recursive: true, withFileTypes: true })) {
	if (!entry.isFile() || !/\.(?:js|ts|svelte)$/.test(entry.name)) continue;
	const file = join(entry.parentPath, entry.name);
	const code = readFileSync(file, 'utf8');
	const out = code.replace(SPECIFIER, (_, quote, path) => `${quote}${path}.js${quote}`);
	if (out !== code) writeFileSync(file, out);
}

const inspector = join(dist, 'devtools/inspector.js');
const IMPORT = /^import (\w+) from '\.\/style\.css\?raw';$/m;
const code = readFileSync(inspector, 'utf8');
const match = IMPORT.exec(code);
if (!match) throw new Error(`${inspector}: no import of ./style.css?raw found`);
const css = readFileSync(join(root, 'src/devtools/style.css'), 'utf8');
writeFileSync(
	inspector,
	code.replace(IMPORT, () => `const ${match[1]} = ${JSON.stringify(css)};`)
);

// The stylesheet is now in the inspector, and the declaration of `?raw` is only for the source.
rmSync(join(dist, 'devtools/style.css'));
rmSync(join(dist, 'devtools/raw.d.ts'));

for (const entry of readdirSync(dist, { recursive: true, withFileTypes: true })) {
	if (!entry.isFile()) continue;
	const text = readFileSync(join(entry.parentPath, entry.name), 'utf8');
	if (/\?raw['"]/.test(text)) throw new Error(`${entry.name}: a ?raw import is left`);
	if (new RegExp(SPECIFIER.source).test(text))
		throw new Error(`${entry.name}: a .ts import is left`);
}
