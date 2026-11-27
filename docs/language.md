# The complete language on one page

```yaml
name: card # optional; defaults to the file name
container: size # optional; inline-size (default) or size
breakpoints: # optional; names for keys
  wide: 900..

# The base: applies at every size. It must set `areas`.
gap: 8
padding: 16
cols: 200 1fr
rows: auto 1fr
areas: |
  image title
  image text
flow:
  title: row between center

# A step: a key, and the settings that change from that size.
600x400:
  gap: 12
  areas: |
    image title
    image text
    image actions
  css: |
    --accent: var(--blue);

  # Optional: a variant key. It holds only what changes in this variant, at these sizes.
  .compact:
    areas: |
      title title
      text  text

# A variant key at the top level changes the base step.
.compact:
  areas: |
    title title
```

## Keys

| Key               | Matches                      | Must have `container: size` |
| ----------------- | ---------------------------- | --------------------------- |
| `600`             | width ≥ 600                  |                             |
| `..600`           | width < 600                  |                             |
| `600..900`        | 600 ≤ width < 900            |                             |
| `x400`            | height ≥ 400                 | yes                         |
| `600x400`         | width ≥ 600 and height ≥ 400 | yes                         |
| `600x..400`       | width ≥ 600 and height < 400 | yes                         |
| `16/9`            | ratio ≥ 16:9                 | yes                         |
| `4/3..16/9`       | 4:3 ≤ ratio < 16:9           | yes                         |
| `landscape`       | wider than high              | yes                         |
| `portrait`        | as high as wide, or higher   | yes                         |
| `600 landscape`   | both (a space is AND)        | yes                         |
| `'..400, x..300'` | either (a comma is OR)       | yes                         |
| `wide`            | a name from `breakpoints`    |                             |

A minimum is in the range. A maximum is not in the range. At each size, each setting comes from the most specific step that matches. Two steps that can tie on a setting are an error that says how to fix it. Refer to [Steps](./steps.md).

## Settings

| Setting   | Value                                 | Example                     |
| --------- | ------------------------------------- | --------------------------- |
| `areas`   | the area map                          | `A B` / `header header`     |
| `cols`    | tracks                                | `200 1fr`, `1fr*3`          |
| `rows`    | tracks                                | `auto 1fr auto`             |
| `gap`     | a value                               | `8`, `'{space.2}'`          |
| `padding` | a value                               | `16 24`                     |
| `flow`    | a map from an area to a flow          | `title: row between center` |
| `css`     | raw declarations for the grid element | `--accent: red;`            |

## Area maps

- Spaces separate the cells: `nav main main`. `.` is an empty cell.
- With only capitals and dots, and no spaces, each character is a cell: `AAB`.
- An area must be a rectangle. An area that is not in the active map is hidden.

## Values

| You write     | CSS                       |
| ------------- | ------------------------- |
| `8`           | `8px`                     |
| `--x`         | `var(--x)`                |
| `'{a.b}'`     | `var(--a-b)`              |
| `--x * 2`     | `calc(var(--x) * 2)`      |
| `1fr*3`       | `repeat(3, 1fr)` (tracks) |
| anything else | no change                 |

## Flow

`[row|column] [main] [cross] [gap <value>] [wrap]`, or `none`.

- main: `start center end between around evenly`
- cross: `start center end stretch baseline`

## Variants

- `.compact` holds what changes in the variant `compact`. At the top level it changes the base step. In a step it changes that step, and it ranks with that step: a more specific step still wins.
- Everything that a variant key does not set comes from the default layout.
- An area map, in a step or a variant, keeps the tracks that apply when their count agrees. Else it gets equal tracks.
- A variant does not change `--grid-step`.
- `variant="compact"` on `Grid` gives `data-grid-variant="compact"` on the grid element. With no variant, or a name that is not in the file, the default layout applies.
- A variant hides each area of the layout that its active map does not have.

Refer to [Variants](./variants.md).

## In CSS

| Use                                         | For                                    |
| ------------------------------------------- | -------------------------------------- |
| `@container style(--grid-step: wide)`       | style content for the active step      |
| `@container style(--grid-variant: compact)` | style content for a variant            |
| `var(--grid-gap)`, `var(--grid-padding)`    | the gap and padding of the layout      |
| `var(--grid-host-w)`, `var(--grid-host-h)`  | the size of the host, in px            |
| `cqw`, `cqh`, `cqmin`                       | sizes relative to the container        |
| `@layer …, gridconfig, …;`                  | the place of the layout in your layers |

## In JavaScript

| Use                                  | For                                       |
| ------------------------------------ | ----------------------------------------- |
| `onStepChange(element, fn)`          | run code when the active step changes     |
| `readStep(grid)`                     | the active step now                       |
| `gridstepchange` event               | the same, as an event on the grid element |
| `onstepchange` / `onStepChange` prop | the same, on the Svelte and React `Grid`  |

Refer to [React to a step in JavaScript](./styling.md#react-to-a-step-in-javascript).

## Markup

```html
<div data-grid-host="card">
  <!-- the container: Grid makes it -->
  <div data-grid-layout="card">
    <!-- the grid; data-grid-variant="compact" selects a variant -->
    <img data-grid-area="image" />
    <!-- each direct child names its area -->
  </div>
</div>
```
