// Variants: a variant key (`.compact`) in a step changes the default layout at the sizes of that
// step, when the grid element has the variant. It sets only what changes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileLayout } from '../../src/core/compile.ts';
import { LayoutError } from '../../src/core/errors.ts';
import { grid } from '../../src/core/grid.ts';

const PANEL = `
name: panel
gap: 3
cols: 1fr 24
areas: |
  A C
  B B
.collapsed:
  areas: A C
250:
  cols: 24 1fr 24
  areas: |
    C A A
    . B B
  .collapsed:
    areas: C A A
`;

const fails = (source: string, message: RegExp, path?: (string | number)[]) =>
	assert.throws(
		() => compileLayout(source),
		(e: unknown) =>
			e instanceof LayoutError &&
			message.test(e.message) &&
			(path === undefined || JSON.stringify(e.path) === JSON.stringify(path))
	);

const COLLAPSED = '[data-grid-layout="panel"]:where([data-grid-variant="collapsed"])';

test('the compiled layout lists the variants in the order of their first key', () => {
	const out = compileLayout('areas: A\n600:\n  gap: 1\n  .b:\n    gap: 2\n.a:\n  gap: 3\n');
	assert.deepEqual(out.variants, ['b', 'a']);
	assert.deepEqual(compileLayout(PANEL).warnings, []);
});

test('a layout with no variants has no variants key, and sets --grid-variant to default', () => {
	const out = compileLayout('name: plain\nareas: A');
	assert.equal(out.variants, undefined);
	assert.match(out.css, /--grid-variant: default;/);
	assert.doesNotMatch(out.css, /data-grid-variant/);
});

test('the rules of the default layout apply to each variant, and a variant writes only what it sets', () => {
	const { css } = compileLayout(PANEL, { layer: false });
	// The default layout has no :not(): its rules apply to the variants too.
	assert.ok(css.includes('[data-grid-layout="panel"] {\n  --grid-gap: 3px;'));
	// The rows of the default layout do not agree with the one row of the variant, so the variant
	// gets equal rows. The columns agree, so they stay. At 250, the one row of `.collapsed` applies,
	// and it agrees with the map of `.collapsed` in 250.
	assert.ok(
		css.includes(
			`${COLLAPSED} {\n  grid-template-rows: repeat(1, auto);\n  grid-template-areas: 'A C';\n  --grid-variant: collapsed;\n}`
		)
	);
	assert.ok(
		css.includes(
			`@container panel (min-width: 250px) {\n  ${COLLAPSED} {\n    grid-template-areas: 'C A A';\n  }\n}`
		)
	);
});

test('the rules of a variant key come directly after the rules of its step', () => {
	const { css } = compileLayout(PANEL, { layer: false });
	const base = css.indexOf(`${COLLAPSED} {`);
	const step250 = css.indexOf(
		'@container panel (min-width: 250px) {\n  [data-grid-layout="panel"] {'
	);
	const key250 = css.indexOf(`@container panel (min-width: 250px) {\n  ${COLLAPSED} {`);
	assert.ok(base > 0 && base < step250 && step250 < key250);
});

test('a variant key does not set --grid-step', () => {
	const { css } = compileLayout(PANEL, { layer: false });
	const blocks = css.split(/\n(?=\S)/).filter((b) => b.includes(':where([data-grid-variant'));
	assert.ok(blocks.length >= 2);
	for (const b of blocks) assert.doesNotMatch(b, /--grid-step/);
});

test('the default layout hides only without a variant, and each variant has its own hide rules', () => {
	const { css } = compileLayout(PANEL, { layer: false });
	// Without a variant, B is never hidden: both maps of the default layout have it.
	assert.doesNotMatch(
		css,
		/:not\(:where\(\[data-grid-variant="collapsed"\]\)\) > \[data-grid-area="B"\]/
	);
	// With the variant, B is hidden at each size.
	assert.ok(
		css.includes(
			`@container panel (not (min-width: 250px)) {\n  ${COLLAPSED} > [data-grid-area="B"]`
		)
	);
	assert.ok(
		css.includes(`@container panel (min-width: 250px) {\n  ${COLLAPSED} > [data-grid-area="B"]`)
	);
});

test('a variant hides an area that only the variant shows, without the variant', () => {
	const { css } = compileLayout('name: v\nareas: A\n.more:\n  areas: A B', { layer: false });
	assert.ok(
		css.includes(
			'[data-grid-layout="v"]:not(:where([data-grid-variant="more"])) > [data-grid-area="B"] { display: none !important; }'
		)
	);
});

test('an area map in a variant keeps the tracks that agree with it, and infers the others', () => {
	const { css } = compileLayout(PANEL, { layer: false });
	assert.equal(css.split('24px 1fr 24px').length, 2);
	const variantBlocks = css
		.split(/\n(?=\S)/)
		.filter((b) => b.includes(':where([data-grid-variant'))
		.join('\n');
	assert.doesNotMatch(variantBlocks, /grid-template-columns/);
	// Three areas and two inherited columns: the variant gets three equal columns.
	const wide = compileLayout('name: w\ncols: 1fr 24\nareas: A C\n.v:\n  areas: A B C', {
		layer: false
	});
	assert.match(
		wide.css,
		/:where\(\[data-grid-variant="v"\]\) \{\n {2}grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/
	);
	// Tracks that the variant sets must agree with its own map.
	fails(
		'areas: A\n.v:\n  cols: 1fr\n  areas: A B',
		/^Variant "v": cols defines 1 tracks but the area map has 2/,
		['.v', 'cols']
	);
});

test('a variant key ranks with its step: a more specific step of the default layout wins', () => {
	const { css } = compileLayout('name: r\nareas: A\n.v:\n  gap: 8\n300:\n  gap: 4\n', {
		layer: false
	});
	// `.v` at the top level ranks with the base step, so `300` wins from 300 px.
	const v = css.indexOf('[data-grid-layout="r"]:where([data-grid-variant="v"]) {');
	const step = css.indexOf('@container r (min-width: 300px) {\n  [data-grid-layout="r"] {');
	assert.ok(v > 0 && v < step);
	// The same variant key in `300` wins there.
	const both = compileLayout(
		'name: r\nareas: A\n.v:\n  gap: 8\n300:\n  gap: 4\n  .v:\n    gap: 8',
		{
			layer: false
		}
	).css;
	assert.ok(
		both.indexOf('@container r (min-width: 300px) {\n  [data-grid-layout="r"]:where') >
			both.indexOf('@container r (min-width: 300px) {\n  [data-grid-layout="r"] {')
	);
});

test('the one-winner rule covers variant keys and the steps of the default layout', () => {
	fails(
		'container: size\nareas: A\nx400:\n  .v:\n    gap: 4\n600:\n  .v:\n    gap: 8',
		/^Variant "v": "\.v" in "x400" and "\.v" in "600" both set `gap`/,
		['600', '.v', 'gap']
	);
	fails(
		'container: size\nareas: A\nx400:\n  gap: 1\n600:\n  .v:\n    gap: 8',
		/^Variant "v": "x400" and "\.v" in "600" both set `gap`/,
		['600', '.v', 'gap']
	);
	// A more specific step of the default layout settles a tie between two variant keys.
	assert.deepEqual(
		compileLayout(
			'container: size\nareas: A\nx400:\n  .v:\n    gap: 4\n600:\n  .v:\n    gap: 8\n600x400:\n  gap: 3'
		).warnings,
		[]
	);
	// A variant key inside a step of the default layout does not tie with it.
	assert.deepEqual(compileLayout('areas: A\n300:\n  gap: 1\n600:\n  .v:\n    gap: 8').warnings, []);
});

test('a step with only variant keys is not a step of the default layout', () => {
	const { css } = compileLayout('name: o\nareas: A\n300:\n  .v:\n    gap: 4', { layer: false });
	assert.doesNotMatch(css, /--grid-step: 300/);
	assert.match(css, /@container o \(min-width: 300px\) \{\n {2}\[data-grid-layout="o"\]:where/);
});

test('variant keys: errors', () => {
	fails('areas: A\n.default:\n  gap: 1', /"\.default" cannot be a variant/, ['.default']);
	fails('areas: A\n.v:\n  name: x', /`name` can only be set at the top level/, ['.v', 'name']);
	fails('areas: A\n600:\n  .v:\n    .w:\n      gap: 1', /A variant cannot be inside a variant/, [
		'600',
		'.v',
		'.w'
	]);
	fails('areas: A\n600:\n  .v:\n    gaps: 1', /Unknown setting "gaps"/, ['600', '.v', 'gaps']);
	fails('areas: A\n600:\n  .v: 3', /must be a mapping of settings/, ['600', '.v']);
	fails('areas: A\n.v: {}', /sets nothing/, ['.v']);
	fails('areas: A\n600:\n  .v:\n    gap: 1 +', /operator/, ['600', '.v', 'gap']);
	fails('areas: A\n600 .v:\n  gap: 1', /Put the variant inside the step: "600:"/, ['600 .v']);
	fails('breakpoints:\n  md: 250.. .c\nareas: A', /A breakpoint is a size only/, [
		'breakpoints',
		'md'
	]);
});

test('an error in a variant has the range of its setting', () => {
	try {
		compileLayout('areas: A\n600:\n  .v:\n    gap: 1 +\n');
		assert.fail('no error');
	} catch (e) {
		assert.ok(e instanceof LayoutError);
		assert.deepEqual(e.path, ['600', '.v', 'gap']);
		assert.equal(e.range?.start.line, 4);
	}
});

test('the warnings of a variant name the variant, and come only from the variant', () => {
	const out = compileLayout('areas: A\ngap: 1cqh\n.v:\n  padding: 2cqh');
	assert.deepEqual(
		out.warnings.map((w) => [w.message.slice(0, 30), w.path]),
		[
			['"gap" uses a block-axis contai', ['gap']],
			['Variant "v": "padding" uses a ', ['.v', 'padding']]
		]
	);
});

test('flow in a variant replaces the entry of the default layout', () => {
	const { css } = compileLayout(
		'name: f\nareas: A B\nflow:\n  B: column\n.v:\n  flow:\n    B: row end',
		{ layer: false }
	);
	assert.match(
		css,
		/\[data-grid-layout="f"\]:where\(\[data-grid-variant="v"\]\) > \[data-grid-area="B"\] \{\n\s+display: flex;\n\s+flex-direction: row;\n\s+justify-content: flex-end;/
	);
	fails('areas: A\n.v:\n  flow:\n    X: row', /^Variant "v": flow names "X"/, ['.v', 'flow', 'X']);
});

test('the debug data of a variant has the default steps, then the variant steps', () => {
	const { debug } = compileLayout(PANEL, { debug: true });
	const steps = debug!.variants!.collapsed.steps;
	assert.deepEqual(
		steps.map((s) => [s.key, s.variant ?? null]),
		[
			[null, null],
			[null, 'collapsed'],
			['250', null],
			['250', 'collapsed']
		]
	);
	assert.equal(steps[1].cols, undefined);
});

test('the object form takes variant keys', () => {
	const out = grid({
		name: 'obj',
		areas: 'A',
		'.wide': { areas: 'A B' },
		600: { '.wide': { gap: 4 } }
	});
	assert.deepEqual(out.variants, ['wide']);
	assert.deepEqual(out.areas, ['A', 'B']);
});

test('a range is not a variant', () => {
	assert.equal(compileLayout('areas: A\n..600:\n  gap: 4\n600..:\n  gap: 8').variants, undefined);
});
