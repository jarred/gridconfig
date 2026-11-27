import {
	GAP_PROPERTY,
	HOST_HEIGHT_PROPERTY,
	HOST_WIDTH_PROPERTY,
	PADDING_PROPERTY,
	attributes
} from './attributes.ts';
import { DEFAULT_LAYER, inLayer } from './layer.ts';

const rules = `:where([${attributes.host}]) { width: 100%; height: 100%; }
:where([${attributes.layout}]) {
  display: grid;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  gap: var(${GAP_PROPERTY});
  padding: var(${PADDING_PROPERTY});
  ${HOST_WIDTH_PROPERTY}: 100cqw;
  ${HOST_HEIGHT_PROPERTY}: 100cqh;
}`;

/**
 * The registration of the host size. A registered length computes to px on the grid element, so
 * the value that inherits is the size of the host, not `100cqw` again. `@property` is global and
 * is not in a layer.
 */
const properties = [HOST_WIDTH_PROPERTY, HOST_HEIGHT_PROPERTY]
	.map((p) => `@property ${p} { syntax: '<length>'; inherits: true; initial-value: 0px; }`)
	.join('\n');

/**
 * Shared rules, needed once per page. Pass the `layer` of the compiled layout (`CompiledLayout.layer`)
 * so that the base and the layout use the same cascade layer. `null` means no layer.
 */
export function baseCssFor(layer: string | null = DEFAULT_LAYER): string {
	return `${properties}\n${inLayer(layer, rules)}`;
}

/** The shared rules in the default layer. */
export const baseCss = baseCssFor();
