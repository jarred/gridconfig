# gridconfig

[GridConfig](https://github.com/jarred/gridconfig) describes a CSS grid that changes shape with the size of its container. You write a small YAML layout. The compiler turns it into static CSS container queries. There is no layout JavaScript at runtime.

```sh
npm install gridconfig
```

This one package has all the parts: the compiler, the Vite plugin, the `Grid` components for Svelte 5 and React 19, and the inspector. Svelte, React and Vite are optional peer dependencies. Install the ones that your project uses.

```yaml
# card.grid
gap: 8
areas: |
  image
  text

500:
  cols: 200 1fr
  areas: image text
```

```svelte
<script lang="ts">
  import { Grid } from 'gridconfig/svelte';
  import layout from './card.grid';
</script>

<Grid {layout}>
  <img data-grid-area="image" src="…" alt="" />
  <p data-grid-area="text">…</p>
</Grid>
```

## Entries

| Import                   | What it has                                                                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gridconfig`             | `grid`, `createGrid`, `compileLayout`, `parseLayout`, `baseCssFor`, and the types.                                                                                          |
| `gridconfig/object`      | The same, without the YAML parser, for code that writes layouts as objects.                                                                                                 |
| `gridconfig/runtime`     | The small parts for the browser: attribute names, base rules, `onStepChange`, `readStep`.                                                                                   |
| `gridconfig/vite`        | The Vite plugin: it loads `.grid` files, compiles static `grid` calls at build time, and gives the CSS to Vite.                                                             |
| `gridconfig/vite/client` | The types for `.grid` imports.                                                                                                                                              |
| `gridconfig/svelte`      | `Grid` for Svelte 5, and `GridStyles` for server rendering of layouts that compile at runtime.                                                                              |
| `gridconfig/react`       | `Grid` for React 19.                                                                                                                                                        |
| `gridconfig/devtools`    | The inspector. `gridconfig/devtools/auto` installs it. `Grid` does this in development.                                                                                     |
| `gridconfig/schema.json` | The JSON Schema for `.grid` files, for editor completion. Refer to [Editor support](https://github.com/jarred/gridconfig/blob/main/docs/getting-started.md#editor-support). |

## The Vite plugin

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import { gridconfig } from 'gridconfig/vite';

export default defineConfig({
  plugins: [gridconfig() /* , sveltekit() or react() */]
});
```

For TypeScript, add the types for `.grid` imports, for example in `src/vite-env.d.ts`:

```ts
/// <reference types="gridconfig/vite/client" />
```

| Option        | What it does                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------ |
| `breakpoints` | Names for queries, for every layout: `{ md: '600..' }`.                                          |
| `tokenPrefix` | A prefix for design tokens: `ds` makes `{space.2}` into `var(--ds-space-2)`.                     |
| `layer`       | The cascade layer. The default is `gridconfig`. `false` gives no layer.                          |
| `modules`     | Modules that export a `grid` from `createGrid`, so their static calls compile at build time too. |

A layout that compiles in the browser gets `breakpoints`, `tokenPrefix` and `layer` from the plugin. Refer to [Options for every layout](https://github.com/jarred/gridconfig/blob/main/docs/getting-started.md#options-for-every-layout).

## The Grid component

`Grid` renders two elements: the host, which is the query container, and the grid. Each direct child names its area with `data-grid-area`.

```tsx
import { Grid } from 'gridconfig/react';
import layout from './card.grid';

export const Card = () => (
  <Grid layout={layout} variant="compact">
    <img data-grid-area="image" src="…" alt="" />
    <p data-grid-area="text">…</p>
  </Grid>
);
```

| Prop                                            | What it does                                                                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `layout`                                        | A compiled layout: a `.grid` import, or the result of `grid`.                                                                         |
| `variant`                                       | The [variant](https://github.com/jarred/gridconfig/blob/main/docs/variants.md) of the layout. Without it, the default layout applies. |
| `area`                                          | The area of this grid in the layout of its parent, for a nested layout.                                                               |
| `debug`                                         | Opens the inspector on this grid in development.                                                                                      |
| `onstepchange` (Svelte), `onStepChange` (React) | A function that gets each change of the active step.                                                                                  |

`Grid` gives the other props (`class`, `id`, event handlers) to the grid element. In development, `Grid` loads the inspector: press Alt+Shift+G.

With server rendering in Svelte, put `GridStyles` around the page. Then the HTML from the server has the CSS of each runtime layout one time. In React, a layout that compiles at runtime gives its CSS to React, which writes it one time. Layouts from the Vite plugin do not use either.

## From the @gridconfig packages

Before 1.1, GridConfig was five packages. They now only re-export this package, so old imports continue to work in 1.x. To change:

```sh
npm uninstall @gridconfig/core @gridconfig/vite @gridconfig/svelte @gridconfig/react @gridconfig/devtools
npm install gridconfig
```

| Old import                 | New import               |
| -------------------------- | ------------------------ |
| `@gridconfig/core`         | `gridconfig`             |
| `@gridconfig/core/object`  | `gridconfig/object`      |
| `@gridconfig/core/runtime` | `gridconfig/runtime`     |
| `@gridconfig/vite`         | `gridconfig/vite`        |
| `@gridconfig/vite/client`  | `gridconfig/vite/client` |
| `@gridconfig/svelte`       | `gridconfig/svelte`      |
| `@gridconfig/react`        | `gridconfig/react`       |
| `@gridconfig/devtools`     | `gridconfig/devtools`    |

## Documentation

- [The guide](https://github.com/jarred/gridconfig/blob/main/docs/README.md): how to use GridConfig, with examples.
- [The language on one page](https://github.com/jarred/gridconfig/blob/main/docs/language.md).
- [The spec](https://github.com/jarred/gridconfig/blob/main/spec/spec.md): the exact rules, and what each 1.x release keeps stable.

MIT
