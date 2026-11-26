// Variants: other layouts for the same component and the same container sizes, in one file.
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
500:
  cols: 200 1fr
  areas: image text
variants:
  compact:
    areas: text
    500:
      areas: text badge
  featured:
    gap: 8
    areas: |
      image image
      text  text
`;

const fails = (source: string, message: RegExp, path?: (string | number)[]) =>
	assert.throws(
		() => compileLayout(source),
		(e: unknown) =>
			e instanceof LayoutError &&
			message.test(e.message) &&
			(path === undefined || JSON.stringify(e.path) === JSON.stringify(path))
	);

test('the compiled layout lists the variants, and the areas of all of them', () => {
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

test('the default layout applies when the grid has no variant, or a name that is not a variant', () => {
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

test('a variant does not inherit the steps or the settings of the default layout', () => {
	const { css } = compileLayout(CARD, { layer: false });
	const featured = '[data-grid-layout="card"]:where([data-grid-variant="featured"])';
	// The default layout has a step at 500. The featured variant has none.
	assert.equal(css.includes(`@container card (min-width: 500px) {\n  ${featured}`), false);
	assert.equal(css.split('200px 1fr').length, 2);
});

test('the placement rules are shared, and each name is hidden where a variant does not use it', () => {
	const { css } = compileLayout(CARD, { layer: false });
	for (const name of ['image', 'text', 'badge'])
		assert.ok(
			css.includes(`[data-grid-layout="card"] > [data-grid-area="${name}"] { grid-area: ${name}; }`)
		);
	// `badge` is only in the compact variant. The default layout and featured hide it at all sizes.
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
	// :where() has no specificity, so :not(:where(…)) adds none.
	const { css } = compileLayout(CARD, { layer: false });
	const selectors = css.match(/^\s*\[data-grid-layout="card"\][^{]*\{/gm) ?? [];
	assert.ok(selectors.length > 0);
	for (const s of selectors) {
		const plain = s.replace(/:not\(:where\([^)]*\]\)\)|:where\(\[[^\]]*\]\)/g, '');
		assert.doesNotMatch(plain, /:where|:not/, s);
	}
});

test('the steps of each variant obey the one-winner rule and the track counts', () => {
	fails(
		`
container: size
areas: A
variants:
  v:
    areas: A
    x400:
      gap: 4
    600:
      gap: 8
`,
		/^Variant "v": "x400" and "600" both set `gap`/,
		['variants', 'v', '600', 'gap']
	);
	fails(
		`
areas: A
variants:
  v:
    areas: A B
    600:
      cols: 1fr
`,
		/^Variant "v": cols defines 1 tracks/,
		['variants', 'v', '600', 'cols']
	);
});

test('two variants can set the same property at the same size: only one applies', () => {
	const out = compileLayout(`
container: size
areas: A
x400:
  gap: 2
variants:
  a:
    areas: A
    600:
      gap: 8
  b:
    areas: A
    x400:
      gap: 4
`);
	assert.deepEqual(out.warnings, []);
});

test('a variant must set areas, and cannot set the keys that it shares', () => {
	fails('areas: A\nvariants:\n  v:\n    gap: 4', /The base step must set `areas`/, [
		'variants',
		'v'
	]);
	for (const key of ['name: x', 'container: size', 'breakpoints: {}', 'variants: {}'])
		fails(
			`areas: A\nvariants:\n  v:\n    areas: A\n    ${key}`,
			/can only be set at the top level/,
			['variants', 'v', key.split(':')[0]]
		);
});

test('a variant name is an identifier, and not "default"', () => {
	fails('areas: A\nvariants:\n  default:\n    areas: A', /"default" cannot be the name/, [
		'variants',
		'default'
	]);
	fails('areas: A\nvariants:\n  "1x":\n    areas: A', /not a valid variant name/);
	fails('areas: A\nvariants: 3', /must be a mapping from a variant name/, ['variants']);
	fails('areas: A\nvariants:', /`variants` has no value/, ['variants']);
	fails('areas: A\nvariants:\n  v: 3', /The variant "v" must be a mapping/);
});

test('a variant uses the breakpoints and the container of the layout', () => {
	const out = compileLayout(`
container: size
breakpoints:
  tall: x400
areas: A
variants:
  v:
    areas: A
    tall:
      gap: 4
`);
	assert.match(out.css, /@container grid-\w+ \(min-height: 400px\)/);
	fails(
		'areas: A\nvariants:\n  v:\n    areas: A\n    x400:\n      gap: 4',
		/Set `container: size`/,
		['variants', 'v', 'x400']
	);
});

test('an error in a variant has the range of its source', () => {
	try {
		compileLayout('areas: A\nvariants:\n  v:\n    areas: A\n    600:\n      gap: 1 +\n');
		assert.fail('no error');
	} catch (e) {
		assert.ok(e instanceof LayoutError);
		assert.deepEqual(e.path, ['variants', 'v', '600', 'gap']);
		assert.equal(e.range?.start.line, 6);
	}
});

test('the warnings of a variant name the variant', () => {
	const out = compileLayout('areas: A\nvariants:\n  v:\n    areas: A\n    gap: 2cqh');
	assert.equal(out.warnings.length, 1);
	assert.match(out.warnings[0].message, /^Variant "v": "gap" uses a block-axis container unit/);
	assert.deepEqual(out.warnings[0].path, ['variants', 'v', 'gap']);
});

test('flow in a variant names an area of the variant', () => {
	const out = compileLayout(
		CARD.replace(
			'      areas: text badge',
			'      areas: text badge\n      flow:\n        badge: row end'
		)
	);
	assert.match(
		out.css,
		/\[data-grid-layout="card"\]:where\(\[data-grid-variant="compact"\]\) > \[data-grid-area="badge"\] \{\n\s+display: flex;/
	);
	fails(
		'areas: A\nvariants:\n  v:\n    areas: B\n    flow:\n      A: row',
		/^Variant "v": flow names "A"/,
		['variants', 'v', 'flow', 'A']
	);
});

test('the debug data has the steps of each variant', () => {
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

test('the object form takes variants', () => {
	const out = grid({
		name: 'obj',
		areas: 'A',
		variants: { wide: { areas: 'A B', 600: { gap: 4 } } }
	});
	assert.deepEqual(out.variants, ['wide']);
	assert.deepEqual(out.areas, ['A', 'B']);
	// A value of undefined counts as absent.
	assert.equal(grid({ name: 'absent', areas: 'A', variants: undefined }).variants, undefined);
});

test('a layout from before 1.1 with a breakpoint named "variants" keeps its meaning', () => {
	const out = compileLayout(`
breakpoints:
  variants: 600..
areas: A
variants:
  gap: 4
`);
	assert.equal(out.variants, undefined);
	assert.match(out.css, /@container grid-\w+ \(min-width: 600px\)/);
});

test('variants change the name hash, so two layouts with different variants get two names', () => {
	const a = compileLayout('areas: A\nvariants:\n  v:\n    areas: A');
	const b = compileLayout('areas: A\nvariants:\n  w:\n    areas: A');
	assert.notEqual(a.name, b.name);
});
