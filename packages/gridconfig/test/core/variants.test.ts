// Variants: other layouts for the same component and the same container sizes, in one file. A key
// with a variant term (`.compact`, `500 .compact`) is a step of that variant.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileLayout } from '../../src/core/compile.ts';
import { LayoutError } from '../../src/core/errors.ts';
import { grid } from '../../src/core/grid.ts';

const CARD = `
name: card
areas: |
  image
  text
.compact:
  areas: text
.featured:
  gap: 8
  areas: |
    image image
    text  text
500:
  cols: 200 1fr
  areas: image text
500 .compact:
  areas: text badge
`;

const fails = (source: string, message: RegExp, path?: (string | number)[]) =>
	assert.throws(
		() => compileLayout(source),
		(e: unknown) =>
			e instanceof LayoutError &&
			message.test(e.message) &&
			(path === undefined || JSON.stringify(e.path) === JSON.stringify(path))
	);

test('the compiled layout lists the variants in the order of their first key', () => {
	const out = compileLayout(CARD);
	assert.deepEqual(out.variants, ['compact', 'featured']);
	assert.deepEqual(out.areas, ['image', 'text', 'badge']);
	assert.deepEqual(out.warnings, []);
});

test('a layout with no variants has no variants key, and sets --grid-variant to default', () => {
	const out = compileLayout('name: plain\nareas: A');
	assert.equal(out.variants, undefined);
	assert.match(out.css, /--grid-variant: default;/);
	assert.doesNotMatch(out.css, /data-grid-variant/);
});

test('the keys with no variant term are the default layout', () => {
	const { css } = compileLayout(CARD, { layer: false });
	const notVariant =
		'[data-grid-layout="card"]:not(:where([data-grid-variant="compact"], [data-grid-variant="featured"]))';
	assert.ok(css.includes(`${notVariant} {\n  --grid-gap: 0;`));
	assert.ok(css.includes(`@container card (min-width: 500px) {\n  ${notVariant} {`));
	assert.match(css, /--grid-step: base;\n {2}--grid-variant: default;/);
});

test('each variant has its own selector, base step and steps', () => {
	const { css } = compileLayout(CARD, { layer: false });
	const compact = '[data-grid-layout="card"]:where([data-grid-variant="compact"])';
	assert.ok(css.includes(`${compact} {\n  --grid-gap: 0;`));
	assert.match(css, /--grid-step: base;\n {2}--grid-variant: compact;/);
	assert.ok(
		css.includes(
			`@container card (min-width: 500px) {\n  ${compact} {\n    grid-template-columns: repeat(2, minmax(0, 1fr));`
		)
	);
	assert.match(css, /--grid-gap: 8px;[^}]*--grid-variant: featured;/);
});

test('--grid-step is the key without the variant term', () => {
	const { css } = compileLayout(CARD, { layer: false });
	assert.match(css, /grid-template-areas: 'text badge';\n {4}--grid-step: 500;/);
	const named = compileLayout(
		'breakpoints:\n  md: 300..\nareas: A\n.c:\n  areas: A\nmd   .c:\n  gap: 4',
		{ layer: false }
	);
	assert.match(named.css, /--grid-gap: 4px;\n {4}--grid-step: md;/);
});

test('a variant does not inherit the steps or the settings of the default layout', () => {
	const { css } = compileLayout(CARD, { layer: false });
	const featured = '[data-grid-layout="card"]:where([data-grid-variant="featured"])';
	assert.equal(css.includes(`@container card (min-width: 500px) {\n  ${featured}`), false);
	assert.equal(css.split('200px 1fr').length, 2);
});

test('the placement rules are shared, and each name is hidden where a variant does not use it', () => {
	const { css } = compileLayout(CARD, { layer: false });
	for (const name of ['image', 'text', 'badge'])
		assert.ok(
			css.includes(`[data-grid-layout="card"] > [data-grid-area="${name}"] { grid-area: ${name}; }`)
		);
	assert.ok(
		css.includes(
			'[data-grid-layout="card"]:where([data-grid-variant="featured"]) > [data-grid-area="badge"] { display: none !important; }'
		)
	);
	assert.match(
		css,
		/@container card \(not \(min-width: 500px\)\) \{\n {2}\[data-grid-layout="card"\]:where\(\[data-grid-variant="compact"\]\) > :is\(\[data-grid-area="image"\], \[data-grid-area="badge"\]\)/
	);
});

test('the selectors have the same specificity as a layout with no variants', () => {
	const { css } = compileLayout(CARD, { layer: false });
	const selectors = css.match(/^\s*\[data-grid-layout="card"\][^{]*\{/gm) ?? [];
	assert.ok(selectors.length > 0);
	for (const s of selectors) {
		const plain = s.replace(/:not\(:where\([^)]*\]\)\)|:where\(\[[^\]]*\]\)/g, '');
		assert.doesNotMatch(plain, /:where|:not/, s);
	}
});

test('a variant term works with breakpoints, AND, and OR', () => {
	const out = compileLayout(
		`
container: size
breakpoints:
  md: 250..
areas: A
.c:
  areas: A
md landscape .c:
  gap: 4
..200, x..100 .c:
  padding: 2
.c md x300:
  css: 'color: red'
`,
		{ layer: false }
	);
	assert.match(out.css, /@container grid-\w+ \(min-width: 250px\) and \(orientation: landscape\)/);
	assert.match(out.css, /--grid-step: \.\.200, x\.\.100;/);
	assert.match(out.css, /--grid-step: md x300;/);
});

test('the steps of each variant obey the one-winner rule and the track counts', () => {
	fails(
		'container: size\nareas: A\n.v:\n  areas: A\nx400 .v:\n  gap: 4\n600 .v:\n  gap: 8',
		/^Variant "v": "x400 \.v" and "600 \.v" both set `gap`/,
		['600 .v', 'gap']
	);
	fails(
		'areas: A\n.v:\n  areas: A B\n600 .v:\n  cols: 1fr',
		/^Variant "v": cols defines 1 tracks/,
		['600 .v', 'cols']
	);
	fails('areas: A\n.v:\n  areas: A\n600 .v:\n  gap: 1\n600.. .v:\n  gap: 2', /duplicates/, [
		'600.. .v'
	]);
});

test('two variants, and a variant and the default layout, can set the same property at one size', () => {
	const out = compileLayout(
		'container: size\nareas: A\nx400:\n  gap: 2\n.a:\n  areas: A\n600 .a:\n  gap: 8\n.b:\n  areas: A\nx400 .b:\n  gap: 4'
	);
	assert.deepEqual(out.warnings, []);
});

test('the base step of a variant must exist and set areas', () => {
	fails('areas: A\n600 .v:\n  gap: 4', /The variant "v" has steps but no base step/, ['600 .v']);
	fails('areas: A\n.v:\n  gap: 4', /"\.v" is the base step of the variant "v", so it must set/, [
		'.v'
	]);
	fails('areas: A\n.v:\n  areas: A\n  name: x', /`name` can only be set at the top level/, [
		'.v',
		'name'
	]);
});

test('a key selects one variant, and not "default"', () => {
	fails('areas: A\n.a .b:\n  areas: A', /more than one variant term/, ['.a .b']);
	fails('areas: A\n.default:\n  areas: A', /"\.default" cannot be a variant/, ['.default']);
	fails('areas: A\n.v:\n  areas: A\n".v, 600":\n  gap: 1', /is a part of its own/, ['.v, 600']);
});

test('a breakpoint cannot have a variant term', () => {
	fails('breakpoints:\n  md: 250.. .c\nareas: A', /A breakpoint is a size only/, [
		'breakpoints',
		'md'
	]);
});

test('a variant uses the container of the layout', () => {
	fails('areas: A\n.v:\n  areas: A\nx400 .v:\n  gap: 4', /Set `container: size`/, ['x400 .v']);
});

test('an error in a variant has the range of its key', () => {
	try {
		compileLayout('areas: A\n.v:\n  areas: A\n600 .v:\n  gap: 1 +\n');
		assert.fail('no error');
	} catch (e) {
		assert.ok(e instanceof LayoutError);
		assert.deepEqual(e.path, ['600 .v', 'gap']);
		assert.equal(e.range?.start.line, 5);
	}
});

test('the warnings of a variant name the variant', () => {
	const out = compileLayout('areas: A\n.v:\n  areas: A\n  gap: 2cqh');
	assert.equal(out.warnings.length, 1);
	assert.match(out.warnings[0].message, /^Variant "v": "gap" uses a block-axis container unit/);
	assert.deepEqual(out.warnings[0].path, ['.v', 'gap']);
});

test('flow in a variant names an area of the variant', () => {
	const out = compileLayout(CARD + '  flow:\n    badge: row end\n');
	assert.match(
		out.css,
		/\[data-grid-layout="card"\]:where\(\[data-grid-variant="compact"\]\) > \[data-grid-area="badge"\] \{\n\s+display: flex;/
	);
	fails('areas: A\n.v:\n  areas: B\n  flow:\n    A: row', /^Variant "v": flow names "A"/, [
		'.v',
		'flow',
		'A'
	]);
});

test('the debug data has the steps of each variant, named without the variant term', () => {
	const { debug } = compileLayout(CARD, { debug: true });
	assert.deepEqual(Object.keys(debug!.variants!), ['compact', 'featured']);
	assert.deepEqual(debug!.variants!.compact.areas, ['text', 'badge']);
	assert.deepEqual(
		debug!.variants!.compact.steps.map((s) => s.key),
		[null, '500']
	);
	assert.deepEqual(
		debug!.steps.map((s) => s.key),
		[null, '500']
	);
	assert.equal(compileLayout('areas: A', { debug: true }).debug!.variants, undefined);
});

test('the object form takes variant keys', () => {
	const out = grid({ name: 'obj', areas: 'A', '.wide': { areas: 'A B' }, '600 .wide': { gap: 4 } });
	assert.deepEqual(out.variants, ['wide']);
	assert.deepEqual(out.areas, ['A', 'B']);
});

test('a range is not a variant term', () => {
	const out = compileLayout('areas: A\n..600:\n  gap: 4\n600..:\n  gap: 8');
	assert.equal(out.variants, undefined);
});
