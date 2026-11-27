# Changelog

From 1.1, GridConfig is one package, `gridconfig`. The packages of 1.0 (`@gridconfig/core`, `vite`, `svelte`, `react` and `devtools`) are deprecated, and we do not publish them again. They re-export `gridconfig` with the range `^1.1.0`, so they get each 1.x release of it, and not 2.0. The project follows [semantic versioning](https://semver.org). [Stability](./spec/spec.md#stability) says what each 1.x release keeps.

## 2.0.0 (2026-11-28)

Three rules change. Each one can change the result of a layout from 1.x.

- **A step that sets `areas` keeps the tracks when their count agrees.** In 1.x it always got equal tracks. Now it keeps the columns and rows that apply at its sizes when their count is the same as its map, and gets equal tracks when it is not. To keep equal tracks, set `cols: 1fr*N` (or `minmax(0, 1fr)*N`) in the step.
- **A variant key ranks with its step.** In 1.2 and 1.3 a variant key won at every size. Now it comes directly after its step: it wins over that step, and a more specific step inside it wins over it, unless that step has the same variant key. The one-winner rule now covers variant keys and steps together, so a variant key that ties with a step is an error.
- **The one-winner rule and the step order look at each part of an OR key.** One OR step can now have one part inside one step and another part inside a different step. Two steps that each have a part inside the other are an error.

To change a layout from 1.x:

- A step with `areas` and no `cols` that must keep equal columns: set the columns.
- A variant key that must win over a more specific step: add the variant key to that step too.
- A top-level variant key that must apply at every size: put it in the steps that set the same properties, or in the step for the sizes where it applies.
- A step that holds only variant keys and ties with a step: change its key so that it is inside that step, for example `lg landscape` in place of `600x600 landscape`.
- A variant key that was repeated in a more specific step only to win there: you can remove the copy.

## 1.3.0 (2026-11-28)

- Each grid element has `--grid-host-w` and `--grid-host-h`: the size of the host, as registered lengths. They compute to px, so each element in the grid can use them, also in a nested layout that only measures its own width. Refer to [The size of the host](./docs/styling.md#the-size-of-the-host).
- The base CSS starts with two `@property` rules, outside the cascade layer.
- The inspector warns about a custom property that the layout uses with no fallback and that has no value.
- The inspector reports page CSS outside a cascade layer that changes the padding or the gap of a layout.
- The debug data has the `css` of each step.

## 1.2.0 (2026-11-26)

**Variants inherit** ([spec](./spec/format.md#variants), [guide](./docs/variants.md))

This changes the meaning of the variants of 1.1.0. 1.1.0 was out for one hour, and npm marks it as deprecated.

- A variant key holds only the settings that change. It starts from the default layout. At the top level, `.compact:` changes the base step. In a step, `500: { .compact: … }` changes that step.
- `500 .compact:` as a key is an error. Put `.compact` inside the step `500`.
- An area map in a variant keeps the tracks of the default layout when their count agrees, and gets equal tracks when it does not.
- A variant does not change `--grid-step`. Thus `onStepChange` does not watch the variant attribute any more.
- The debug data of a variant has the steps of the default layout, then the steps of the variant.

## 1.1.0 (2026-11-26)

**One package**

- All of GridConfig is now the package `gridconfig`: `gridconfig`, `gridconfig/object`, `gridconfig/runtime`, `gridconfig/vite`, `gridconfig/vite/client`, `gridconfig/svelte`, `gridconfig/react`, `gridconfig/devtools` and `gridconfig/schema.json`. Svelte, React and Vite are optional peer dependencies.
- The `@gridconfig/*` packages only re-export the parts of `gridconfig`, so that each import from 1.0 continues to work. npm marks them as deprecated. Refer to [the package README](./packages/gridconfig/README.md#from-the-gridconfig-packages) to change.
- The Vite plugin compiles the static `grid` calls of `gridconfig` and of `@gridconfig/core`.
- The `$id` of the JSON Schema is `https://unpkg.com/gridconfig/schema.json`.

**Variants** ([spec](./spec/format.md#variants), [guide](./docs/variants.md))

- A key with a variant term is a step of a variant: `.compact` is its base step, and `500 .compact` is a step at 500 px. A variant is another layout for the same component at the same container sizes. It shares `name`, `container` and `breakpoints` with the default layout, and it does not inherit from it.
- The `variant` prop of `Grid` (Svelte and React) sets `data-grid-variant` on the grid element. With no variant, or a name that the layout does not have, the default layout applies.
- The grid element has `--grid-variant`: the name of the variant, or `default`. Each layout sets it.
- `onStepChange` and the `gridstepchange` event follow a change of the variant.
- `CompiledLayout.variants` lists the names. The debug data has the steps of each variant. The inspector shows the variant that applies, and warns about a name that the layout does not have.
- The JSON Schema accepts variants.

A layout with no variants gives the same result as in 1.0. Its CSS has one more declaration: `--grid-variant: default`.

## 1.0.0 (2026-11-17)

The first release.

**The format** ([spec](./spec/format.md))

- A layout is YAML in a `.grid` file, a `grid` template, or an object. The top level is the base step. Each other key is a step.
- Query keys for width, height, ranges, ratios and orientation, with AND (a space), OR (a comma) and named breakpoints.
- The one-winner rule: at each size, each setting has one clear winner. Two steps that can tie are an error that gives the size where they meet. The order of the steps in the file never decides the result.
- Area maps as text, tracks with `SIZE*N`, values with px numbers, custom properties, design tokens and simple math.
- `flow` arranges the content of an area with flexbox, and it follows the steps.
- Errors with the line and the column. Warnings for `css` values that overlap, steps with no effect, and height units without a height.

**The output** ([spec](./spec/output.md))

- Static CSS container queries in the cascade layer `gridconfig`. No layout JavaScript at runtime.
- The DOM contract `data-grid-host`, `data-grid-layout` and `data-grid-area`, the same in each framework.
- `--grid-step`, `--grid-gap` and `--grid-padding` on the grid element, for style queries and for content.
- `onStepChange` and `readStep` in `@gridconfig/core/runtime` for work that CSS cannot do.

**The packages**

- `@gridconfig/core`: the parser and the compiler, with `grid`, `createGrid` and `compileLayout`. `/object` leaves out the YAML parser. `/schema.json` is a JSON Schema for editor completion.
- `@gridconfig/vite`: loads `.grid` files, compiles static `grid` calls at build time, and bundles the CSS.
- `@gridconfig/svelte` (Svelte 5) and `@gridconfig/react` (React 19): the `Grid` component, with server rendering.
- `@gridconfig/devtools`: a read-only overlay that draws the areas, the tracks and the active step, and finds mistakes in the markup.

**Tests**

- The browser tests examine each fixture in Chromium, Firefox and WebKit, at many container sizes, with and without a cascade layer.
