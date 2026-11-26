// Shared by the hydration test and its server render: a small app that shows a list of grids,
// compiled for the server or for the browser.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compile } from 'svelte/compiler';
import { grid } from 'gridconfig';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const src = join(root, 'src/svelte');
/**
 * The compiled file is in the cache, not beside its source. Thus each import that goes up from
 * the source folder (`../core/runtime.ts`) must become a URL of the source file.
 */
const fromSource = (code: string) =>
	code.replace(
		/(from\s+|import\()(['"])(\.\.\/[^'"]+)\2/g,
		(_, before, quote, path) => before + quote + pathToFileURL(join(src, path)).href + quote
	);

// The compiled files must be in the package, so that their imports resolve. This folder is ignored.
const cache = join(root, 'node_modules/.cache/gridconfig-test');

/** With this variable, the app has `GridStyles` around its grids. */
export const wrapped = Boolean(process.env.GRID_STYLES);
// The two forms of the app run as tests at the same time, so each has a folder of its own.
const out = join(cache, wrapped ? 'styles' : 'plain');

const GRIDS = `{#each layouts as layout, i (i)}
	<Grid {layout} {onstepchange} class="c"><p data-grid-area="A">a</p></Grid>
{/each}`;

const APP = `<script>
	import Grid from './Grid.MODE.js';
	import GridStyles from './GridStyles.MODE.js';
	let { layouts, onstepchange } = $props();
</script>

${wrapped ? `<GridStyles>${GRIDS}</GridStyles>` : GRIDS}`;

export const card = grid({ name: 'card', areas: 'A' });
export const changed = grid({ name: 'card', areas: 'A', 600: { areas: 'A B' } });
export const other = grid({ name: 'other', areas: 'A' });

/** Compiles `Grid` and the app, and returns the URL of the compiled app. */
export function build(mode: 'server' | 'client'): string {
	mkdirSync(out, { recursive: true });
	const write = (name: string, source: string) => {
		const file = join(out, `${name}.${mode}.js`);
		writeFileSync(
			file,
			fromSource(compile(source, { generate: mode, filename: `${name}.svelte` }).js.code)
		);
		return file;
	};
	const source = (name: string) => readFileSync(join(src, `${name}.svelte`), 'utf8');
	write('Grid', source('Grid'));
	// The compiled files have other names than the source files.
	write('GridStyles', source('GridStyles').replace('./Grid.svelte', `./Grid.${mode}.js`));
	return pathToFileURL(write('App', APP.replaceAll('MODE', mode))).href;
}
