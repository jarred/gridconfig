// The rules of 2.0: ties per part of an OR key, and steps that keep their tracks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileLayout } from '../../src/core/compile.ts';
import { LayoutError } from '../../src/core/errors.ts';

test('one OR step can have one part inside one step and the other part inside another', () => {
	const out = compileLayout(
		`
name: o
container: size
breakpoints:
  tall: ..480 portrait
  wide: 640.. landscape
  small: '..360 portrait, 640..700x..350 landscape'
areas: A
tall:
  areas: A B
wide:
  areas: B A
small:
  areas: B
`,
		{ layer: false, debug: true }
	);
	assert.deepEqual(out.warnings, []);
	// `small` comes after both steps that hold one of its parts, so it wins in each.
	assert.deepEqual(
		out.debug!.steps.map((s) => s.key),
		[null, 'tall', 'wide', 'small']
	);
});

test('a part that is not inside the other step is still a tie', () => {
	assert.throws(
		() =>
			compileLayout(
				'container: size\nareas: A\n..480 portrait:\n  areas: A B\n"..360 portrait, 640.. landscape":\n  areas: B\n600..800 landscape:\n  areas: B A'
			),
		(e: unknown) => e instanceof LayoutError && /both set/.test(e.message)
	);
});

test('two steps that each have a part inside the other are an error', () => {
	assert.throws(
		() => compileLayout('areas: A\n"..300, 500..600":\n  gap: 1\n"..400, 550..560":\n  padding: 2'),
		(e: unknown) => e instanceof LayoutError && /each have a part inside the other/.test(e.message)
	);
});

test('a step that sets areas keeps the tracks when their count agrees', () => {
	const { css } = compileLayout('name: k\ncols: 200 1fr\nareas: A B\n600:\n  areas: B A', {
		layer: false
	});
	const step = css.slice(css.indexOf('@container k (min-width: 600px)'));
	assert.doesNotMatch(step.split('}')[0], /grid-template-columns/);
	assert.equal(css.split('200px 1fr').length, 2);
});

test('a step that sets areas gets equal tracks when the count does not agree', () => {
	const { css } = compileLayout('name: k\ncols: 200 1fr\nareas: A B\n600:\n  areas: A B C', {
		layer: false
	});
	assert.match(
		css,
		/@container k \(min-width: 600px\) \{\n {2}\[data-grid-layout="k"\] \{\n {4}grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/
	);
});

test('a step keeps the tracks of the step that applies at its sizes, also inferred ones', () => {
	// At 900, the map of 900 has 3 columns, and 600 gives 3 equal columns: 900 keeps them.
	const { css } = compileLayout(
		'name: k\ncols: 200 1fr\nareas: A B\n600:\n  areas: A B C\n900:\n  areas: C B A',
		{ layer: false }
	);
	const step = css.slice(css.indexOf('@container k (min-width: 900px)'));
	assert.doesNotMatch(step.split('}')[0], /grid-template-columns/);
});
