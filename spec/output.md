# The compiled output

Part of the [GridConfig spec](./spec.md). This part is normative. It describes the CSS and the DOM that the compiler makes, and that each framework adapter must make or use. The [layout format](./format.md) describes the input.

## DOM contract

```html
<div data-grid-host="hero">
	<!-- the query container -->
	<div data-grid-layout="hero">
		<!-- the grid -->
		<h1 data-grid-area="A">…</h1>
		<!-- direct children name their cell -->
		<div data-grid-area="B">…</div>
	</div>
</div>
```

- The host is the query container, because a grid cannot query its own size.
- Children must be **direct children** of the grid element. Each child gives its cell with `data-grid-area`.
- The layout does not place a child that has no `data-grid-area`.
- The grid element can have `data-grid-variant`, with the name of a [variant](./format.md#variants). Without it, the default layout applies. An adapter gives this as a `variant` setting of its grid component.
- Layouts can nest. A nested host is in a cell. The shared base rules give it `width: 100%; height: 100%`. The host can be the area element: it then has `data-grid-host` and `data-grid-area`. An adapter gives this as an `area` setting of its grid component.

## CSS contract

The compiled output has two parts.

**Cascade layer.** By default, the compiler puts all rules in the layer `gridconfig`, except the hide rules. Thus a utility class or a page rule in a later layer can override the layout. An unlayered rule of the page also wins over the layout. The `layer` option sets the name of the layer. The value `false` gives no layer.

The shared base and the per-layout CSS must use the same layer. Use `baseCssFor(layer)` to get the correct base.

The order of layers comes from the first time that the page uses each name. A page can declare the order, for example `@layer base, gridconfig, utilities;`. Tailwind users must set `layer: 'components'`. Refer to the [Tailwind note](./tailwind-plugin.md).

**Shared base (one time for each page).** The rules use `:where()`. Thus they have zero specificity, and each per-layout rule wins over them in any source order. Two `@property` rules come first, outside the layer. Refer to [Host size](#host-size).

```css
@property --grid-host-w {
	syntax: '<length>';
	inherits: true;
	initial-value: 0px;
}
@property --grid-host-h {
	syntax: '<length>';
	inherits: true;
	initial-value: 0px;
}
@layer gridconfig {
	:where([data-grid-host]) {
		width: 100%;
		height: 100%;
	}
	:where([data-grid-layout]) {
		display: grid;
		box-sizing: border-box;
		width: 100%;
		height: 100%;
		gap: var(--grid-gap);
		padding: var(--grid-padding);
		--grid-host-w: 100cqw;
		--grid-host-h: 100cqh;
	}
}
```

### Host size

From 1.3, each grid element has `--grid-host-w` and `--grid-host-h`. They are registered as `<length>`. Thus they compute to px on the grid element, and each element in the grid inherits the px value, not `100cqw` again.

- `--grid-host-w` is the width of the host.
- `--grid-host-h` is the height of the nearest container that has a height. With `container: size`, that is the host. With `inline-size`, the host has no height of its own, so it is the nearest outer `size` container. If there is none, the browser uses the small viewport height.
- A nested layout sets its own values for its subtree. To keep the size of an outer layout, copy it to a property of your own in the outer layout, for example `css: '--screen-h: var(--grid-host-h)'`. Register that property as `<length>` too.

**Per layout.** The output for one layout has these parts:

- One block for the base step.
- One `@container` block for each query step.
- The area placement rules.
- The hide rules. These are outside the layer.
- The flow rules, if the layout has flow. Refer to [Flow output](#flow-output).

The container name is the `name` of the layout. If the base step does not set `--grid-gap` and `--grid-padding`, they are `0`.

This is example output for the `hero` example in the [spec overview](./spec.md). The format of the output is not a part of the contract:

```css
@layer gridconfig {
	[data-grid-host='hero'] {
		container: hero / size;
	}

	[data-grid-layout='hero'] {
		--grid-gap: 0;
		--grid-padding: 0;
		grid-template-columns: repeat(1, minmax(0, 1fr));
		grid-template-rows: repeat(1, minmax(0, 1fr));
		grid-template-areas: 'A';
		--grid-step: base;
	}
	[data-grid-layout='hero'] > [data-grid-area='A'] {
		grid-area: A;
	}
	[data-grid-layout='hero'] > [data-grid-area='B'] {
		grid-area: B;
	}

	@container hero (min-width: 100px) and (min-height: 100px) {
		[data-grid-layout='hero'] {
			--grid-gap: 4px;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			grid-template-rows: repeat(2, minmax(0, 1fr));
			grid-template-areas: 'A A' 'B B';
			--grid-step: 100x100;
		}
	}

	/* 200x200 keeps the two columns of 100x100: the count agrees with its map */
	@container hero (min-width: 200px) and (min-height: 200px) {
		[data-grid-layout='hero'] {
			--grid-gap: var(--space-2);
			grid-template-rows: 1fr 40px;
			grid-template-areas: 'A A' '. B';
			--grid-step: 200x200;
		}
	}
}

/* B is absent from the base map and shown by every later areas step */
@container hero (not ((min-width: 100px) and (min-height: 100px))) and (not ((min-width: 200px) and (min-height: 200px))) {
	[data-grid-layout='hero'] > [data-grid-area='B'] {
		display: none !important;
	}
}
```

## Variants output

The rules of the default layout apply to each variant. The rules of a variant key have the selector `[data-grid-layout="card"]:where([data-grid-variant="compact"])`, and they come directly after the rules of their step. `:where()` has zero specificity. Thus the selector has the same specificity as `[data-grid-layout="card"]`, and the order in the CSS decides, as for two steps. The CSS of a page wins over a variant in the same way as over a layout with no variants.

- The base block of a variant has the settings of its top-level variant key, and `--grid-variant`.
- Each variant key in a step gives an `@container` block with the conditions of the step. It has only the settings of the variant key, and tracks that the compiler calculates (refer to [Variants](./format.md#variants)). It does not set `--grid-step`.
- The `grid-area` rules and the host rule are shared.
- The hide rules are not shared, because `display: none !important` cannot be undone. The hide rules of the default layout have `:not(:where([data-grid-variant="compact"], …))`. Each variant has its own hide rules, from its active area map at each size.

```css
[data-grid-layout='card']:where([data-grid-variant='compact']) {
	grid-template-areas: 'text text';
	--grid-variant: compact;
}
@container card (min-width: 500px) {
	[data-grid-layout='card']:where([data-grid-variant='compact']) {
		grid-template-areas: 'text badge';
	}
}
```

**`--grid-variant`.** The base block of each layout sets `--grid-variant` on the grid element: the name of the variant, or `default`. A layout with no variants also sets `default`. Thus a nested layout never gets the variant of its parent. Content can use a style query: `@container style(--grid-variant: compact)`.

`compileLayout` gives the names of the variants in `variants`, in the order of their first key. A layout with no variants has no `variants`.

## Delivery

The page must have the shared base one time, and the CSS of each layout one time. There are two routes.

**Build plugin.** A layout that compiles at build time imports its CSS as CSS modules. A `.grid` file, a `.yaml?grid` import, and a static `grid` call each import two modules. One module is the shared base in the layer of the layout. The other module is the CSS of the layout. The bundler then delivers the CSS as it delivers other CSS: one time for each page, in a stylesheet, also with server rendering. In development, a change to a layout updates the styles, and the page does not reload. The compiled layout then has `bundled: true` and an empty `css`. An adapter must not inject the CSS of a bundled layout.

**Runtime.** A layout that compiles when the code runs has its CSS in `css`. The page must have `baseCssFor(layer)` and `css`, one time each. `gridconfig/runtime` has two functions for an adapter:

- `sheetsOf(layout)` gives the stylesheets of a layout: the base in its layer, and its own CSS. Each has an `id`. A bundled layout has none.
- `mountStyles(layout)` puts these stylesheets in the head of the document, and returns a function that releases them. An adapter calls it when it adds a grid to the page, and calls the result when it removes the grid. Each stylesheet is on the page one time, in a `<style data-gridconfig="…">` element, for all the grids that use it. `mountStyles` removes the stylesheet of a layout with the last grid that uses it.

Two layouts on one page cannot have the same name. Thus, if a layout has a name that is on the page but different CSS, the layout changed. Then `mountStyles` replaces the old CSS. No rule of the old layout stays.

On the server there is no document. The React adapter gives the CSS to React as `<style href precedence>`, and React writes it one time. The Svelte adapter writes the CSS to `<svelte:head>` for each grid, so the HTML from the server has it one time for each grid. Its `GridStyles` component, around the page, makes this one time for each layout. In the browser, both adapters call `mountStyles` and remove the elements from the server.

## Flow output

For each step that sets flow, the compiler writes one rule for each area in the entry. The rule has the same selector as the `grid-area` rule, and it is in the same block as the other output of the step. The rule sets six properties: `display`, `flex-direction`, `justify-content`, `align-items`, `gap`, and `flex-wrap`.

This is the output of the step `600x` in the [Flow](./format.md#flow) example:

```css
@container card (min-width: 600px) {
	[data-grid-layout='card'] > [data-grid-area='B'] {
		display: flex;
		flex-direction: row;
		justify-content: space-between;
		align-items: center;
		gap: var(--space-2);
		flex-wrap: nowrap;
	}
}
```

**`none`.** The entry `none` writes `revert-layer` for the six properties. `revert-layer` ignores all the rules in the layer of the layout, also the flow of earlier steps. The area gets the values from the earlier layers of the page, or the browser defaults. The compiler does not write `display: block`, because an element that the page makes a grid or a flex container must keep its value.

- With a layer, unlayered page CSS wins over the layout in all cases. Thus `none` changes only the layout values.
- Without a layer (`layer: false`), the browser counts all unlayered CSS as the last layer. Thus `revert-layer` also ignores the unlayered page rules that have a lower specificity than the flow rule. For example, with `[data-grid-area] { display: grid }` on the page, `none` gives `display: block`. Use a page rule with a higher specificity, or use a layer.

**Page CSS.** With a layer, unlayered page CSS wins over flow. Thus a page rule such as `.card h3 { display: grid }` stops the flow of that area, and there is no error.

The browser changes the `display` of a grid item to a block-level value. Thus an `inline-flex` value on an area computes to `flex`.

## Active step

Each step sets the custom property `--grid-step` on the grid element. The value is the query key of the step, or `base` for the base step. The cascade gives the active step: the last step that matches. Thus two steps that match at the same time give one value.

Content can use a style query to target a step. The custom property inherits, so a descendant at any depth can use it:

```css
@container style(--grid-step: 200x200) {
	h1 {
		font-size: 12cqmin;
	}
}
```

A nested layout sets its own value for its subtree. JavaScript reads the value with `readStep(grid)` from `gridconfig/runtime`. It gives the key as the author wrote it. `getComputedStyle(grid).getPropertyValue('--grid-step')` gives the same value in Chromium and Firefox. But WebKit puts an empty comment (`/**/`) between two tokens that can join. Thus `..300` becomes `./**/.300`. `readStep` removes these comments. Style queries for custom properties are in all current browsers (Baseline in 2026). An older browser ignores the rule.

Use the style query, and do not copy the size conditions of a step to page CSS. A copy of the conditions tells you that a step matches, but not that it is active.

### The active step in JavaScript

`gridconfig/runtime` has `onStepChange`. It tells code when the active step of a layout changes.

```ts
onStepChange(target: Element, listener?: (change: StepChange) => void, options?: { immediate?: boolean }): () => void

type StepChange = { step: string; previous: string | null; layout: string; grid: HTMLElement };
```

- `target` is the grid element, its host, or an element in the grid. The grid of an element is the nearest element around it with `data-grid-layout`. If there is none, the call throws an error.
- `step` is the value of `--grid-step`: the query key of the active step, or `base`. `previous` is the value before the change. `layout` is the value of `data-grid-layout`.
- The listener gets a call for each change of the value. A change of the size of the host that does not change the value gives no call.
- The first value that the function reads is the start value. It gives no call. With `immediate: true`, the listener gets one call at once with the current value, and `previous` is `null`.
- The call comes after the browser applies the styles of the new step, and before it paints.
- While a grid has one listener or more, the grid element also gets the event `gridstepchange` for each change. The event bubbles and is `composed`. Its `detail` is the `StepChange`. A call with no listener is permitted. It only starts the events.
- The result is a function that stops the listener. When the last listener of a grid stops, the function stops its observation of the host.
- If the layout has no CSS on the page yet, `--grid-step` has no value. Then there is no call, and the first value that comes is the start value.

**Method.** The function reads `--grid-step` from the computed style of the grid element. Thus its result is always the same as the result of the CSS, also when page CSS changes the size of the host. It does not calculate the conditions of the steps again. One `ResizeObserver` for each document watches the hosts that have a listener. The observer calls the function after layout, when the computed styles are up to date. The function reads the value of each host that changed size before it calls a listener, because a listener can change styles.

Each adapter gives the same thing as a setting of its grid component (`onstepchange` in Svelte, `onStepChange` in React). The component watches only when the setting has a value, and it stops when the component goes away.

In an environment with no `ResizeObserver`, for example on a server, `onStepChange` does nothing and gives a function that does nothing.

The output uses only standard CSS container queries and grid features. It has no JavaScript and no selectors for a specific framework. Thus a plain stylesheet is sufficient to use it from each framework. The Web Components adapter describes the shadow-DOM variant (selectors that use `:host` and `::slotted()`).

## Core API

```ts
grid`…`                                         // a static template; returns a compiled layout
grid(input: LayoutInput, options?): CompiledLayout
createGrid(options): typeof grid                 // a `grid` with options of its own
parseLayout(source: string, options?): Layout     // YAML text
parseLayoutObject(input: LayoutInput, options?): Layout
defaultNameFor(path: string): string              // the `defaultName` of a layout file
compileLayout(source: string | Layout, options?): { name: string; css: string; layer: string | null; areas: string[]; variants?: string[]; warnings: Warning[]; bundled?: true }
baseCss: string                       // the shared base rules in the default layer
baseCssFor(layer: string | null): string  // the shared base rules in a given layer
```

`options`: `tokenPrefix`, `tokenVar`, `defaultName`, `layer`, `debug`, `breakpoints`. The tag form takes no options of its own.

**Entries.** `gridconfig` has all of the API. `gridconfig/object` is the same API without the YAML parser, for code that writes layouts as objects. Its `grid` and `createGrid` take an object only, it has no `parseLayout`, and its `compileLayout` takes a parsed layout only. A build plugin compiles the static calls of its `grid` in the same way. `gridconfig/runtime` has the parts for the browser that do not use the compiler. These parts are the attribute names, the base rules, the functions that match a step, the stylesheets of a runtime layout, `onStepChange`, and `readStep`.

The other entries are the build plugin (`gridconfig/vite`, with the types for `.grid` imports in `gridconfig/vite/client`), the adapters (`gridconfig/svelte` and `gridconfig/react`), the inspector (`gridconfig/devtools`), and the JSON Schema (`gridconfig/schema.json`). The packages of 1.0 re-export them: `@gridconfig/core` is `gridconfig`, and `@gridconfig/vite` is `gridconfig/vite`, for example.

**Options of a project.** All the layouts of a project must compile with the same `breakpoints`, `tokenPrefix`, and `layer`, at build time and when the code runs. There are two ways to do this, and a project can use both.

- A build plugin gives its options to the page. `grid` and `createGrid` use them as defaults for each layout that compiles when the code runs. The plugin gives `tokenPrefix`, `layer`, and `breakpoints`, and `debug` in development. It cannot give `tokenVar`, because `tokenVar` is a function. The options are in `globalThis[Symbol.for('gridconfig.options')]`.
- `createGrid(options)` makes a `grid` function with the options. Use it where there is no build plugin, for example in a test runner, and for `tokenVar`. Export the function from one module of the project, and import `grid` from that module.

The order is: the options of the plugin, then the options of `createGrid`, then the options of one call (`grid({…}, options)`). A later item replaces an earlier one.

The `modules` option of the build plugin is a list of the modules that export a `grid` from `createGrid`, for example `['./src/lib/grid.ts']`. The plugin then compiles the static calls of that `grid` at build time. It compiles them with the options of the plugin. Thus the plugin and `createGrid` must get the same options: keep them in one file that both import.

`breakpoints` is a map from a name to a query, for example `{ md: '600..' }`. Refer to [Named breakpoints](./format.md#named-breakpoints). In TypeScript, the object form types the names from its own `breakpoints` key as keys. A `grid` from `createGrid` also types the names from the options of `createGrid`.

`debug: true` adds data for development tools. Refer to [the inspector](../docs/inspector.md). Use it in development only, because it makes the CSS larger.

`layer` is a name, `true` (the default name `gridconfig`), or `false` (no layer). A name can have dots for a nested layer. An invalid name is an error. So is a name that CSS reserves, for example `initial` or `revert`.

`css` is only the per-layout part. The page must also have the base rules from `baseCssFor(layer)`. `bundled` is `true` when a build plugin delivers the CSS. Then `css` is empty. Refer to [Delivery](#delivery). `layer` is the layer that the compiler used, or `null`. `areas` is a list of each area name, in all the variants. Thus generated code can give typed access.
