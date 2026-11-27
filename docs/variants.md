# Variants

A component can have other states at the same container sizes. For example, a panel can be `collapsed`, or a card can be `compact` in a list. Each state is a **variant**. The component selects one with the `variant` prop of `Grid`.

A variant key, such as `.collapsed`, holds only what changes. Put it in the step that it changes:

```yaml
# panel.grid
gap: 3
cols: 1fr 24
areas: |
  title toggle
  body  body

.collapsed:
  areas: title toggle

400:
  cols: 24 160 1fr
  areas: |
    toggle title body
    .      .     body
  .collapsed:
    areas: toggle title title
```

```svelte
<Grid {layout} variant={collapsed ? 'collapsed' : undefined}>
  <h2 data-grid-area="title">…</h2>
  <button data-grid-area="toggle" onclick={() => (collapsed = !collapsed)}>…</button>
  <div data-grid-area="body">…</div>
</Grid>
```

The collapsed panel has the gap and the columns of the default layout. Only its area maps change. The body is hidden, and its rows and gaps are gone.

## The rules

- The settings and steps outside the variant keys are the **default layout**. It applies when `Grid` has no `variant`, or a name that the file does not have.
- `.collapsed` at the top level changes the base step. It applies at each size.
- `.collapsed` in a step changes that step. It applies at the sizes of the step, also with breakpoints, AND and OR.
- A variant starts from the default layout. Everything that a variant key does not set comes from the default layout.
- A variant key ranks with its step. It wins over its step and the steps around it, and it loses to the more specific steps inside it, unless they have the same variant key. A variant key at the top level ranks with the base step.
- A variant key holds settings only. It cannot hold `name`, `container`, `breakpoints` or another variant key.
- A variant name is an identifier, for example `compact` or `side-by-side`. It cannot be `default`.
- To change a variant at a size where the default layout has no step, write a step that holds only the variant key. It is not a step of the default layout.

## Steps that you add later

A step of the default layout also applies to each variant where it is the most specific step. Thus, when you add a step that sets `areas`, think about each variant. For example, add a step at 600 with an area map that has `body`. The collapsed panel then shows the body at 600, until you add `.collapsed` to that step.

## Tracks

An area map in a variant follows the same rule as a step: it keeps the columns and the rows that apply when their count agrees with the map. In the example, `.collapsed` in `400` keeps the columns `24 160 1fr`. When the count does not agree, the variant gets equal tracks on that axis. The collapsed panel has one row in place of two, so it gets one `auto` row. Set `cols` or `rows` in the variant key to choose other tracks.

## Areas in a variant

An element whose area is not in the active map is hidden. A component can have the elements of all its variants. Each variant shows the ones that its maps have. Thus a collapsed panel can keep its body mounted, with the state of its controls, while the body is hidden.

## Change the variant

The prop puts the name on the grid element as `data-grid-variant`. A change of the variant changes only this attribute. The component does not mount again, and the elements stay. A CSS transition on the content can animate the change.

## Style content for a step or a variant

A variant does not change `--grid-step`. At 400 px the active step is `400` in each variant. Thus a style query for a step works in each variant.

The grid element also has the custom property `--grid-variant`. Its value is the name of the variant that applies, or `default`. Use a style query, as for `--grid-step`:

```css
@container style(--grid-variant: collapsed) {
  h2 {
    font-size: 1rem;
  }
}
```

Each layout sets `--grid-variant`. Thus a nested layout does not get the variant of its parent.

## Space between rows

CSS Grid keeps the gap between two rows also when a row is empty. Thus, if you only remove an element, its empty row and its gap stay. A variant with an area map that does not have the row removes both. Sometimes the space between rows must follow the content in other cases too. Then set the row gap to 0 (`gap: 0 3`), and give the children a margin.

## Variants or two files

Use variants for the states of one component and its markup. You get one layout name, one import, and one prop to change. Use two `.grid` files when the components are different. Also use two files when each layout must have its own name, for example for `@container card (…)` in the CSS of the page.

## The inspector

The inspector shows the steps of the variant that applies, and its name in the information row. If the grid element has a variant name that the layout does not have, the inspector gives a warning.

Next: [Styling and CSS](./styling.md).
