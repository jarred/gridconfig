# Variants

A component can have more than one layout at the same container sizes. For example, a card can be `featured` on a home page and `compact` in a list. Put each layout in the same `.grid` file as a **variant**. The component author selects one with the `variant` prop of `Grid`.

A key with a dot and a name, such as `.compact`, is a step of a variant. Thus each step can be next to the same step of the other layouts:

```yaml
# card.grid
breakpoints:
  md: 500..
  lg: 700..

areas: |
  image
  title
  text

.compact:
  areas: title

.featured:
  gap: 16
  areas: |
    image
    title
    text

md:
  cols: 200 1fr
  areas: |
    image title
    image text

md .compact:
  areas: title meta

lg .featured:
  cols: 2fr 1fr
  areas: |
    image title
    image text
```

```svelte
<Grid {layout} variant="featured">
  <img data-grid-area="image" src="…" alt="" />
  <h3 data-grid-area="title">…</h3>
  <p data-grid-area="text">…</p>
</Grid>
```

## The rules

- The keys with no variant term are the **default layout**. It applies when `Grid` has no `variant`, or a name that the file does not have.
- `.compact` alone is the base step of the variant `compact`. It applies at each size, and it must set `areas`.
- `md .compact` is a step of the variant. It works as `md` works for the default layout. A key can use breakpoints, AND and OR with a variant term: `md landscape .compact`, `..400, x..300 .compact`.
- A variant does not get the settings or the steps of the default layout. In the example, `md` does not apply to `featured`, and `compact` has no gap. Write each value in the variant that uses it.
- A variant shares three keys with the default layout: `name`, `container` and `breakpoints`. Set them only at the top level.
- Only one variant applies at a time. Thus two variants can set the same property at the same size, and that is not an error. The [one-winner rule](./steps.md#when-two-steps-overlap) applies to the steps of each variant.
- A variant name is an identifier, for example `compact` or `side-by-side`. It cannot be `default`. A key can have one variant term.
- The order of the keys in the file does not matter. Put each variant step next to its counterpart, or put all the steps of a variant together.

## Areas in a variant

An element whose area is not in the active map is hidden. This rule includes the areas of the other variants. In the example, `meta` is only in `compact`. Thus the default layout and `featured` hide an element with `data-grid-area="meta"`.

A component can have the elements of all its variants. Each variant shows the ones that it uses.

## Change the variant

The prop puts the name on the grid element as `data-grid-variant`. A change of the variant changes only this attribute. The component does not mount again, and the elements stay. A CSS transition on the content can animate the change.

`onStepChange` and the `gridstepchange` event also follow a change of the variant. A variant can have other steps than the default layout. Thus a change of the variant can change the active step with no change of size.

## Style content for a step or a variant

`--grid-step` does not include the variant term. At 500 px, `md` and `md .compact` both give `md`. Thus a style query for a step works in each variant.

The grid element also has the custom property `--grid-variant`. Its value is the name of the variant that applies, or `default`. Use a style query, as for `--grid-step`:

```css
@container style(--grid-variant: compact) {
  h3 {
    font-size: 1rem;
  }
}
```

Each layout sets `--grid-variant`. Thus a nested layout does not get the variant of its parent.

## A collapsed state

A variant can remove rows, for example in a panel that collapses to its header. Do not only remove the elements. CSS Grid keeps the gap between two rows also when a row is empty. Thus a layout with `gap: 3` and an empty second row is 3 px higher than its first row.

Use a variant with an area map that has only the rows that stay:

```yaml
gap: 3
areas: |
  title toggle
  body  body

.collapsed:
  gap: 3
  areas: title toggle
```

The variant hides `body`, so the component can keep the element and its state. If the space between rows must also follow the content, set the row gap to 0 (`gap: 0 3`) and give the children a margin.

## Variants or two files

Use variants when the layouts are for the same component and its markup. You get one layout name, one import, and one prop to change. Use two `.grid` files when the components are different. Also use two files when each layout must have its own name, for example for `@container card (…)` in the CSS of the page.

## The inspector

The inspector shows the steps of the variant that applies, and its name in the information row. If the grid element has a variant name that the layout does not have, the inspector gives a warning.

Next: [Styling and CSS](./styling.md).
