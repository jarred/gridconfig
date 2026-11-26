import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileLayout } from '../../src/core/compile.ts';
import { LayoutError } from '../../src/core/errors.ts';
import { PROJECT_OPTIONS } from '../../src/core/attributes.ts';
import { createGrid, grid } from '../../src/core/grid.ts';
import { defaultNameFor, parseLayoutObject } from '../../src/core/model.ts';
import { parseLayout } from '../../src/core/parse.ts';
import type { LayoutInput } from '../../src/core/types.ts';

const yaml = `
name: hero
areas: A
100:
  gap: 4
  areas: |
    A A
    B B
`;

const object: LayoutInput = {
	name: 'hero',
	areas: 'A',
	'100': { gap: 4, areas: 'A A\nB B' }
};

test('an object compiles to the same CSS as the YAML form', () => {
	assert.equal(grid(object).css, compileLayout(yaml).css);
});

test('query keys can be numeric literals', () => {
	const result = grid({ name: 'n', areas: 'A', 600: { areas: 'A A\nB B' } });
	assert.match(result.css, /\(min-width: 600px\)/);
});

test('the object type rejects unknown keys and array areas', () => {
	// @ts-expect-error `foo` is not a setting or a query key
	const a: LayoutInput = { areas: 'A', foo: { areas: 'A' } };
	// @ts-expect-error areas is a multi-line string
	const b: LayoutInput = { areas: ['A'] };
	assert.ok(a && b);
});

test('name is optional: file stem, then content hash', () => {
	const noName = 'areas: A\n100:\n  areas: |\n    A A\n    B B\n';
	assert.equal(parseLayout(noName, { defaultName: 'hero' }).name, 'hero');
	assert.equal(parseLayout(noName, { defaultName: 'hero.card' }).name, 'hero-card');
	assert.equal(parseLayout(noName, { defaultName: '1-hero' }).name, '_1-hero');
	assert.equal(parseLayout('name: given\nareas: A', { defaultName: 'stem' }).name, 'given');

	const hashed = parseLayout(noName).name;
	assert.match(hashed, /^grid-[0-9a-z]{7}$/);
	assert.equal(parseLayout(noName).name, hashed, 'deterministic');
	assert.notEqual(parseLayout(noName + '200:\n  gap: 1\n').name, hashed);
	// The same content gets the same name in both syntaxes.
	assert.equal(parseLayoutObject({ areas: 'A', '100': { areas: 'A A\nB B' } }).name, hashed);
});

test('a name that is present must still be valid', () => {
	assert.throws(() => parseLayout('name: 1bad\nareas: A'), /valid identifier/);
	assert.throws(() => parseLayout('name: 5\nareas: A'), /valid identifier/);
});

test('indented YAML works and keeps line numbers', () => {
	const indented =
		'\n    name: hero\n    areas: A\n    100:\n      gap: 4\n      areas: |\n        A A\n        B B\n';
	assert.equal(compileLayout(indented).css, compileLayout(yaml).css);

	try {
		compileLayout('\n    name: hero\n    areas: A\n    100:\n      gap: 1 +\n');
		assert.fail('expected an error');
	} catch (e) {
		assert.ok(e instanceof LayoutError);
		assert.equal(e.range?.start.line, 5);
	}
});

test('a layout must be plain data', () => {
	const bad = (input: unknown, message: RegExp) =>
		assert.throws(() => parseLayoutObject(input as LayoutInput), message);
	bad({ areas: 'A', gap: () => 1 }, /plain data; found a function/);
	bad({ areas: 'A', gap: Symbol('x') }, /plain data; found a symbol/);
	bad({ areas: 'A', gap: 10n }, /plain data; found a bigint/);
	bad({ areas: 'A', gap: new Date() }, /not Date/);
	bad({ areas: 'A', gap: NaN }, /finite/);
	bad(null, /must be an object/);
	bad([], /must be an object/);
});

test('undefined values are treated as absent', () => {
	const result = grid({ areas: 'A', gap: undefined, '100': undefined, name: 'u' });
	assert.equal(result.name, 'u');
	assert.doesNotMatch(result.css, /@container/);
});

test('the grid tag compiles a template', () => {
	const result = grid`
		name: tagged
		areas: A
		100:
			areas: |
				A A
				B B
	`.css;
	assert.match(result, /container tagged/);
});

test('the grid tag rejects interpolation', () => {
	const n = 4;
	assert.throws(() => grid`name: x\nareas: A\ngap: ${n}`, /layouts must be static/);
});

test('the object form passes options through', () => {
	const result = grid({ name: 't', areas: 'A', gap: '{space.2}' }, { tokenPrefix: 'ds' });
	assert.match(result.css, /var\(--ds-space-2\)/);
});

test('a layout file is one YAML document without tags', () => {
	assert.throws(
		() => parseLayout('name: a\nareas: A\n---\nname: b\nareas: B'),
		/multiple documents/
	);
	assert.throws(() => parseLayout('name: a\nareas: A\ngap: !!str 4'), /Tags are not supported/);
	assert.throws(() => parseLayout('name: a\nareas: A\ngap: !custom 4'), /Tags are not supported/);
});

test('JSON is a valid layout file', () => {
	const json = JSON.stringify({ name: 'j', areas: 'A', 100: { areas: 'A A\nB B' } });
	assert.equal(compileLayout(json).name, 'j');
});

test('createGrid gives its options to both forms', () => {
	const mine = createGrid({ tokenPrefix: 'ds', layer: false, breakpoints: { md: '600..' } });
	const tagged = mine`
		name: t
		gap: '{space.2}'
		areas: A
		md:
		  areas: A B
	`;
	const object = mine({ name: 't', gap: '{space.2}', areas: 'A', md: { areas: 'A B' } });
	assert.equal(tagged.css, object.css);
	assert.equal(tagged.layer, null);
	assert.match(tagged.css, /--grid-gap: var\(--ds-space-2\);/);
	assert.match(tagged.css, /@container t \(min-width: 600px\)/);
	// The options of one call go on top.
	assert.match(mine({ areas: 'A', gap: '{a}' }, { tokenPrefix: 'x' }).css, /var\(--x-a\)/);
});

test('the project options are the defaults of grid and of createGrid', () => {
	const key = Symbol.for(PROJECT_OPTIONS);
	const store = globalThis as { [key: symbol]: unknown };
	store[key] = { tokenPrefix: 'p', layer: 'components' };
	try {
		const plain = grid({ areas: 'A', gap: '{a}' });
		assert.equal(plain.layer, 'components');
		assert.match(plain.css, /var\(--p-a\)/);
		assert.match(
			grid`
			areas: A
			gap: '{a}'
		`.css,
			/var\(--p-a\)/
		);
		const mine = createGrid({ tokenPrefix: 'm' })({ areas: 'A', gap: '{a}' });
		assert.equal(mine.layer, 'components');
		assert.match(mine.css, /var\(--m-a\)/);
	} finally {
		delete store[key];
	}
	assert.equal(grid({ areas: 'A' }).layer, 'gridconfig');
});

test('the hashed name follows the options that change the CSS', () => {
	const input = { areas: 'A', gap: '{a}' };
	const plain = grid(input).name;
	assert.equal(grid(input, { layer: true, breakpoints: {}, debug: true }).name, plain);
	const names = new Set([
		plain,
		grid(input, { tokenPrefix: 'x' }).name,
		grid(input, { tokenPrefix: 'y' }).name,
		grid(input, { layer: false }).name,
		grid(input, { breakpoints: { md: '600..' } }).name
	]);
	assert.equal(names.size, 5);
	assert.equal(
		createGrid({ tokenPrefix: 'x' })(input).name,
		grid(input, { tokenPrefix: 'x' }).name
	);
});

test('the default name of a file, and of a generic file name', () => {
	const cases: [string, string][] = [
		['/app/src/hero.grid', 'hero'],
		['hero.grid', 'hero'],
		['/app/src/Card/layout.grid', 'Card'],
		['/app/src/Hero/Layout.grid', 'Hero'],
		['C:\\app\\src\\Card\\index.yaml', 'Card'],
		['/app/src/nav/grid.yml', 'nav'],
		['/app/src/1-hero.card.grid', '1-hero.card'],
		// No folder, or a folder that cannot be a name: the file name stays.
		['layout.grid', 'layout'],
		['/app/(..)/layout.grid', 'layout'],
		['/app/src/layouts.grid', 'layouts']
	];
	for (const [file, expected] of cases) assert.equal(defaultNameFor(file), expected, file);
	const named = (file: string) =>
		compileLayout('areas: A', { defaultName: defaultNameFor(file) }).name;
	assert.equal(named('/a/1-hero.card.grid'), '_1-hero-card');
	assert.equal(named('/a/my card/index.grid'), 'my-card');
});
