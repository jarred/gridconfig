import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findCalls, lineOf, localNames } from '../../src/vite/extract.ts';

const names = new Set(['grid']);

test('finds the local names of grid', () => {
	assert.deepEqual([...localNames(`import { grid } from 'gridconfig';`)], ['grid']);
	assert.deepEqual([...localNames(`import { compileLayout, grid as g } from "gridconfig"`)], ['g']);
	assert.deepEqual([...localNames(`import type { grid } from 'gridconfig'`)], []);
	assert.deepEqual([...localNames(`import { grid } from 'other'`)], []);
	assert.deepEqual([...localNames(`import { type grid } from 'gridconfig'`)], []);
	assert.deepEqual([...localNames(`import { grid } from '@gridconfig/core'`)], ['grid']);
});

test('finds a template', () => {
	const code = 'const a = grid`\n  areas: A\n`;';
	const [call] = findCalls(code, names);
	assert.equal(call.kind, 'template');
	assert.equal(call.kind === 'template' && call.source, '\n  areas: A\n');
	assert.equal(code.slice(call.start, call.end), 'grid`\n  areas: A\n`');
});

test('reports interpolation', () => {
	const [call] = findCalls('grid`areas: ${x}`', names);
	assert.equal(call.kind, 'interpolation');
});

test('reads a static object', () => {
	const code = `grid({
		name: 'hero', // a comment
		areas: "A",
		600: { gap: 4, areas: \`A A
B B\` },
		'x400': { padding: -2.5, css: 'a\\nb' },
		list: [1, true, null, undefined],
	})`;
	const [call] = findCalls(code, names);
	assert.equal(call.kind, 'object');
	assert.deepEqual(call.kind === 'object' && call.value, {
		name: 'hero',
		areas: 'A',
		600: { gap: 4, areas: 'A A\nB B' },
		x400: { padding: -2.5, css: 'a\nb' },
		list: [1, true, null, undefined]
	});
});

test('skips calls that are not static', () => {
	const cases = [
		'grid(config)',
		'grid({ ...base, areas: "A" })',
		'grid({ areas: a + b })',
		'grid({ [key]: 1 })',
		'grid({ gap: size })',
		'grid({ areas: `${a}` })',
		'grid({ areas: "A" }, { tokenPrefix: "ds" })',
		'grid({ get a() { return 1 } })',
		'grid({ a: 0x10 })'
	];
	for (const code of cases) assert.deepEqual(findCalls(code, names), [], code);
});

test('ignores names that are part of other words or properties', () => {
	const cases = ['mygrid`a`', 'x.grid`a`', 'grids`a`', '$grid`a`', 'grid2({ areas: "A" })'];
	for (const code of cases) assert.deepEqual(findCalls(code, names), [], code);
});

test('finds calls in a single-file component', () => {
	const code = `<script lang="ts">
	import { grid } from 'gridconfig';
	const hero = grid\`
		areas: A
	\`;
</script>

<Grid layout={grid({ areas: 'A' })} />`;
	const calls = findCalls(code, names);
	assert.deepEqual(
		calls.map((c) => c.kind),
		['template', 'object']
	);
	assert.equal(lineOf(code, calls[0].start), 3);
});

test('supports an alias', () => {
	const calls = findCalls('g`areas: A` + g({ areas: "B" })', new Set(['g']));
	assert.equal(calls.length, 2);
});

test('ignores calls in comments and strings', () => {
	const code = [
		"// grid({ areas: 'A' })",
		'/* grid`areas: A` */',
		`const help = "call grid({ areas: 'A' }) to make one";`,
		"const text = `write grid({ areas: 'A' }) ${grid({ areas: 'IN' })} here`;",
		"const url = 'http://example.com'; const real = grid({ areas: 'R' });",
		"<p>don't</p>",
		'const t = grid`areas: T`;'
	].join('\n');
	const calls = findCalls(code, names);
	assert.deepEqual(
		calls.map((c) => code.slice(c.start, c.end)),
		["grid({ areas: 'IN' })", "grid({ areas: 'R' })", 'grid`areas: T`']
	);
});

test('skips a file that gives the name to a different variable', () => {
	const cases = [
		"function f(grid) { return grid({ areas: 'B' }); }",
		"const f = (a, grid) => grid({ areas: 'B' });",
		"const f = grid => grid({ areas: 'B' });",
		"const { grid } = tools; grid({ areas: 'B' });",
		"let { layout: grid } = $props(); grid({ areas: 'B' });",
		"let grid; grid({ areas: 'B' });"
	];
	for (const code of cases) assert.deepEqual(findCalls(code, names), [], code);
	// A parameter with a different name is not a new `grid`.
	const map = "const all = items.map((x) => grid({ areas: 'A' }));";
	assert.equal(findCalls(map, names).length, 1);
	assert.equal(findCalls("const { a } = grid({ areas: 'A' });", names).length, 1);
});

test('ignores calls in an HTML comment', () => {
	const code = [
		"<!-- <Grid layout={grid({ areas: 'A' })} /> -->",
		"<Grid layout={grid({ areas: 'B' })} />",
		"<!--\n  grid({ areas: 'C' })\n-->"
	].join('\n');
	const calls = findCalls(code, names);
	assert.deepEqual(
		calls.map((c) => code.slice(c.start, c.end)),
		["grid({ areas: 'B' })"]
	);
});

test('in Markdown, ignores calls in a fenced code block', () => {
	const code = [
		"export const live = grid({ areas: 'LIVE' });",
		'',
		'```ts',
		"const a = grid({ areas: 'A' });",
		'const b = grid`areas: B`;',
		'```',
		'',
		'~~~~',
		"grid({ areas: 'C' })",
		'```',
		"grid({ areas: 'D' })",
		'~~~~',
		'',
		"Inline `grid({ areas: 'E' })` is text too.",
		'',
		"<Grid layout={grid({ areas: 'AFTER' })} />"
	].join('\n');
	const found = (markdown: boolean) =>
		findCalls(code, names, { markdown }).map((c) => code.slice(c.start, c.end));
	assert.deepEqual(found(true), ["grid({ areas: 'LIVE' })", "grid({ areas: 'AFTER' })"]);
	// The fences have no meaning in other files.
	assert.ok(found(false).length > 2);
	// A block that is not closed goes to the end of the file.
	assert.deepEqual(findCalls("```\ngrid({ areas: 'A' })", names, { markdown: true }), []);
});
