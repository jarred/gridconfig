// The parts of core that need no YAML parser, safe to ship to the browser.
export {
	GAP_PROPERTY,
	HOST_HEIGHT_PROPERTY,
	HOST_WIDTH_PROPERTY,
	PADDING_PROPERTY,
	PROJECT_OPTIONS,
	STEP_PROPERTY,
	VARIANT_PROPERTY,
	attributes
} from './attributes.ts';
export { baseCss, baseCssFor } from './base.ts';
export { DEFAULT_LAYER } from './layer.ts';
export { DEBUG_PROPERTY } from './debug.ts';
export { conditionCss, matches, samplePoints } from './query.ts';
export { STEP_EVENT, onStepChange, readStep } from './step.ts';
export type { StepChange, StepListener } from './step.ts';
export { STYLE_ATTRIBUTE, mountStyles, sheetsOf } from './styles.ts';
export type { Sheet } from './styles.ts';
export type { Bound, Clause, Condition, RatioBound, RatioValue } from './query.ts';
