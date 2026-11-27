import type { Range } from './errors.ts';
import type { Condition } from './query.ts';

export type { Bound, Clause, Condition, RatioBound, RatioValue } from './query.ts';

/** How the direct children of an area are arranged. All values are resolved; `gap` is CSS. */
export type Flow = {
	direction: 'row' | 'column';
	main: 'start' | 'center' | 'end' | 'between' | 'around' | 'evenly';
	cross: 'start' | 'center' | 'end' | 'stretch' | 'baseline';
	/** A CSS value, after the value grammar. Absent means `gap: normal`. */
	gap?: string;
	wrap: boolean;
};

/** One entry of a `flow` map. `none` removes flow from the area at this step. */
export type FlowEntry = Flow | 'none';

/** A flow written as an object. Absent keys get their defaults. */
export type FlowInput = {
	direction?: Flow['direction'];
	main?: Flow['main'];
	cross?: Flow['cross'];
	/** A value: see the value grammar in the spec. An expression or a list is permitted. */
	gap?: number | string;
	wrap?: boolean;
};

export type Step = {
	/** The key this step was written under, as written; undefined for the base step. */
	key?: string;
	/**
	 * For a step of a variant: the name of the variant. The step changes the default layout at
	 * the sizes of `key` (or at each size, for the base), when the grid has this variant.
	 */
	variant?: string;
	/** The container sizes where the step matches; undefined for the base step, which matches every size. */
	when?: Condition;
	/** CSS values: the value grammar has already been applied. */
	cols?: string;
	rows?: string;
	gap?: string;
	padding?: string;
	/** Rows of cell names; '.' is an empty cell. */
	areas?: string[][];
	/** Raw declarations applied to the grid element. */
	css?: string;
	/** Flow for each named area. A step that sets an entry writes all of its properties. */
	flow?: Record<string, FlowEntry>;
};

/**
 * A variant: changes to the default layout. Each step of a variant has the sizes of the step that
 * it is in, and sets only what changes. The default layout supplies everything else.
 */
export type Variant = {
	name: string;
	/** The steps of the variant in cascade order. The base step of the variant can be absent. */
	steps: Step[];
};

export type Layout = {
	name: string;
	container: 'size' | 'inline-size';
	/**
	 * The steps in cascade order. The base step is first. A step comes after each step that
	 * contains it. Other steps follow the smallest width, then the smallest height, then the source.
	 */
	steps: Step[];
	/**
	 * The variants, in source order. The grid element selects one with `data-grid-variant`.
	 * Without the attribute, or with a name that is not here, the steps of the layout apply.
	 */
	variants?: Variant[];
	/** Maps a key path to a source range, for error reporting. */
	locate?: (path: (string | number)[]) => Range | undefined;
};

export type Warning = { message: string; path: (string | number)[] };

/** One step in the debug data. Values are CSS, after the value grammar and the track inference. */
export type DebugStep = {
	/** The query key, or null for the base step. */
	key: string | null;
	/** The container sizes where the step matches. Absent for the base step. */
	when?: Condition;
	cols?: string;
	rows?: string;
	gap?: string;
	padding?: string;
	areas?: string[][];
	flow?: Record<string, FlowEntry>;
	/** The raw declarations of the step. */
	css?: string;
	/** For a step of a variant: the name of the variant. It changes the steps of the default layout. */
	variant?: string;
};

/**
 * What a tool needs to explain a layout in the browser: the steps in cascade order (the base step
 * first, the last matching step wins for each property). Only present when compiled with `debug`.
 */
export type DebugInfo = {
	/** The version of this format. */
	v: 2;
	name: string;
	container: 'size' | 'inline-size';
	/** Every area name used by the layout. */
	areas: string[];
	steps: DebugStep[];
	/**
	 * The variants, by name. Each has the area names of its maps and its steps: the steps of the
	 * default layout, then the steps of the variant, which win. The grid element selects one with
	 * `data-grid-variant`. Absent when the layout has no variants.
	 */
	variants?: Record<string, { areas: string[]; steps: DebugStep[] }>;
	warnings: string[];
};

export type CompiledLayout = {
	name: string;
	/**
	 * Per-layout CSS. Needs `baseCssFor(layer)` on the page as well. Empty when `bundled` is true,
	 * because the bundler delivers the CSS.
	 */
	css: string;
	/**
	 * True when a build plugin imports the layout CSS and the shared base as CSS modules. An adapter
	 * then must not inject them. Absent when the layout compiled when the code ran.
	 */
	bundled?: true;
	/** The cascade layer of the CSS, or null when the layout was compiled with `layer: false`. */
	layer: string | null;
	/** Every area name used by the layout, in each variant. */
	areas: string[];
	/** The names of the variants, in source order. Absent when the layout has no variants. */
	variants?: string[];
	warnings: Warning[];
	/** Present only when compiled with `debug: true`. */
	debug?: DebugInfo;
};

export type CompileOptions = {
	/** Prefix for token variables: `{space.2}` with prefix `ds` becomes `var(--ds-space-2)`. */
	tokenPrefix?: string;
	/** Replaces the token mapping entirely. Receives `space.2`, returns a CSS value. */
	tokenVar?: (path: string) => string;
	/**
	 * Used as the layout name when the layout has no `name`. Pass a file name stem; it is made
	 * into a valid identifier. Without it, the name is a hash of the content.
	 */
	defaultName?: string;
	/**
	 * The cascade layer for the compiled CSS. A layer name, `true` (the default, "gridconfig") or
	 * `false` for no layer. The rules that hide areas are never in a layer.
	 */
	layer?: boolean | string;
	/**
	 * Adds data for development tools. The data is in `debug`, and the CSS also carries it in the
	 * custom property `--grid-debug` on the host. Use it in development only: it makes the CSS larger.
	 */
	debug?: boolean;
	/**
	 * Named breakpoints for all layouts, for example `{ md: '600..', short: 'x..500' }`. A layout
	 * can use a name as a query term. A layout can also define its own names in `breakpoints`.
	 */
	breakpoints?: Record<string, string | number>;
};

/**
 * A query key. A key is a size (`600`, `600x400`, `x400`, `..900`, `600..900`), a ratio (`16/9`,
 * `..4/3`), `portrait`, `landscape`, or a name from `breakpoints`. Spaces join terms (AND) and
 * commas join alternatives (OR). This type covers the common forms. `LayoutInput` types the names.
 */
export type QueryKey =
	| `${number}`
	| `${number}x${string}`
	| `x${string}`
	| `${number}..${string}`
	| `..${string}`
	| `${number}/${string}`
	| `${string} ${string}`
	| `${string},${string}`
	| 'portrait'
	| 'landscape';

/** The settings of a step. */
export type Settings = {
	/** A track list, for example `200 1fr` or `1fr*3`. A bare number is one track in px. */
	cols?: number | string;
	rows?: number | string;
	/** A value: see the value grammar in the spec. */
	gap?: number | string;
	padding?: number | string;
	/** A multi-line string. One line is one row. */
	areas?: string;
	/** Raw declarations for the grid element. */
	css?: string;
	/** Flow for each area: a flow string such as `column center start`, a flow object, or `none`. */
	flow?: Record<string, string | FlowInput>;
};

/**
 * The settings that the base and every query step accept. A variant key (`.compact`) holds the
 * settings that change in that variant, at the sizes of the step.
 */
export type StepInput = Settings & { [variant: `.${string}`]: Settings };

/**
 * A layout written as a plain object. It has the same shape as the YAML form. `B` is the names of
 * the breakpoints that the layout can use as keys. `P` is the names from the options of
 * `createGrid`: they can also be keys, but the layout does not define them.
 */
export type LayoutInput<B extends string = never, P extends string = never> = StepInput & {
	/** Optional. Defaults to a file name stem, or to a hash of the content. */
	name?: string;
	container?: 'size' | 'inline-size';
	/** Named breakpoints: a name and a query, for example `md: 600..`. Names can be query terms. */
	breakpoints?: Record<B, string | number>;
} & { [K in QueryKey | NoInfer<B> | P]?: StepInput };
