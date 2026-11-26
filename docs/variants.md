# Variants

A component can have more than one layout at the same container sizes. For example, a card can be `featured` on a home page and `compact` in a list. Put each layout in the same `.grid` file as a **variant**. The component author selects one with the `variant` prop of `Grid`.

```yaml
# card.grid
areas: |
  image
  title
  text

500:
  cols: 200 1fr
  areas: |
    image title
    image text

variants:
  compact:
    areas: title
    500:
      areas: title meta

  featured:
    gap: 16
    areas: |
      image
      title
      text
    700:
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

- The top level of the file is the **default layout**. It applies when `Grid` has no `variant`, or a name that the file does not have.
- Each variant is a complete layout. It has its own base settings and its own steps. Its base must set `areas`.
- A variant does not get the settings or the steps of the default layout. In the example, `featured` has no step at 500, and `compact` has no gap. Write each value in the variant that uses it.
- A variant shares three keys with the default layout: `name`, `container` and `breakpoints`. Set them only at the top level.
- Only one variant applies at a time. Thus two variants can set the same property at the same size, and that is not an error. The [one-winner rule](./steps.md#when-two-steps-overlap) applies to the steps of each variant.
- A variant name is an identifier, for example `compact` or `side-by-side`. It cannot be `default`.

## Areas in a variant

An element whose area is not in the active map is hidden. This rule includes the areas of the other variants. In the example, `meta` is only in `compact`. Thus the default layout and `featured` hide an element with `data-grid-area="meta"`.

A component can have the elements of all its variants. Each variant shows the ones that it uses.

## Change the variant

The prop puts the name on the grid element as `data-grid-variant`. A change of the variant changes only this attribute. The component does not mount again, and the elements stay. A CSS transition on the content can animate the change.

`onStepChange` and the `gridstepchange` event also follow a change of the variant. A variant can have other steps than the default layout. Thus a change of the variant can change the active step with no change of size.

## Style content for a variant

The grid element has the custom property `--grid-variant`. Its value is the name of the variant that applies, or `default`. Use a style query, as for `--grid-step`:

```css
@container style(--grid-variant: compact) {
  h3 {
    font-size: 1rem;
  }
}
```

Each layout sets `--grid-variant`. Thus a nested layout does not get the variant of its parent.

## Variants or two files

Use variants when the layouts are for the same component and its markup. You get one layout name, one import, and one prop to change. Use two `.grid` files when the components are different. Also use two files when each layout must have its own name, for example for `@container card (…)` in the CSS of the page.

## The inspector

The inspector shows the steps of the variant that applies, and its name in the information row. If the grid element has a variant name that the layout does not have, the inspector gives a warning.

Next: [Styling and CSS](./styling.md).
