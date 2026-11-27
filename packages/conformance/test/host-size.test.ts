// --grid-host-w and --grid-host-h: the size of the host, in px, for each element in the grid.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { baseCssFor, compileLayout } from 'gridconfig';
import type { Browser } from 'playwright';
import { launch } from './harness.ts';

let browser: Browser;
before(async () => {
	browser = await launch();
});
after(async () => {
	await browser.close();
});

test('a child of an inline-size layout in a size layout reads both sizes in px', async () => {
	const outer = compileLayout('name: outer\ncontainer: size\nareas: A');
	const inner = compileLayout('name: inner\nareas: B');
	const page = await browser.newPage();
	await page.setContent(`<style>
body { margin: 0; }
${baseCssFor(outer.layer)}
${outer.css}
${inner.css}
#box { width: 300px; height: 200px; }
</style>
<div id="box"><div data-grid-host="outer"><div data-grid-layout="outer">
	<div data-grid-host="inner" data-grid-area="A"><div data-grid-layout="inner" style="padding: 0 20px">
		<div data-grid-area="B"><p id="deep">deep</p></div>
	</div></div>
</div></div></div>`);
	const read = () =>
		page.evaluate(() => {
			const s = getComputedStyle(document.getElementById('deep')!);
			return [s.getPropertyValue('--grid-host-w'), s.getPropertyValue('--grid-host-h')];
		});
	// The width is the inner host. The inner host has no height of its own (inline-size), so the
	// height is the nearest size container: the outer host.
	assert.deepEqual(await read(), ['300px', '200px']);
	await page.evaluate(() => {
		document.getElementById('box')!.style.cssText = 'width: 420px; height: 260px';
	});
	assert.deepEqual(await read(), ['420px', '260px']);
	await page.close();
});
