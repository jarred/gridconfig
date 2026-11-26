import { GAP_PROPERTY, PADDING_PROPERTY } from './attributes.ts';
import { LayoutError, inVariant } from './errors.ts';
import { parseFlow } from './flow.ts';
import { DEFAULT_LAYER, resolveLayer } from './layer.ts';
import type { Range } from './errors.ts';
import type { CompileOptions, Layout, LayoutInput, Step, Variant } from './types.ts';
import { orderSteps } from './cascade.ts';
import { isQueryTerm, parseQuery, usesHeight } from './query.ts';
import type { Condition } from './query.ts';
import { OPERATORS, compileValue, convertTerm, splitTerms } from './values.ts';

type Path = (string | number)[];

const TOP_LEVEL = new Set([
	'name',
	'container',
	'gap',
	'padding',
	'cols',
	'rows',
	'areas',
	'css',
	'flow',
	'breakpoints'
]);
const SETTINGS = new Set(['gap', 'padding', 'cols', 'rows', 'areas', 'css', 'flow']);
const IDENT = /^[A-Za-z_][\w-]*$/;
const RESERVED_AREAS = new Set([
	'auto',
	'span',
	'default',
	'inherit',
	'initial',
	'unset',
	'revert',
	'revert-layer'
]);
/** Words that CSS does not permit as a container name. The layout name is the container name. */
const RESERVED_NAMES = new Set([
	'none',
	'and',
	'or',
	'not',
	'default',
	'inherit',
	'initial',
	'unset',
	'revert',
	'revert-layer'
]);

/** A value that uses the custom property that it sets is a cycle, and CSS makes it invalid. */
function noSelfReference(css: string, property: string, setting: string, path: Path) {
	if (new RegExp(`var\\(\\s*${property}\\s*[,)]`).test(css))
		throw new LayoutError(
			`\`${setting}\` cannot use ${property}: the layout sets ${property} from this value`,
			path
		);
}

/**
 * `css` is raw declarations. The compiler does not parse them, but they must stay inside the rule
 * of the grid element: each {, string and comment must be closed, and no } can close the rule.
 */
function checkCss(css: string, path: Path) {
	if (/<\/style/i.test(css)) throw new LayoutError('`css` must not contain "</style"', path);
	let depth = 0;
	for (let i = 0; i < css.length; i++) {
		const ch = css[i];
		if (ch === '\\') i++;
		else if (ch === '"' || ch === "'") {
			for (i++; i < css.length && css[i] !== ch; i++) {
				if (css[i] === '\\') i++;
				else if (css[i] === '\n') break;
			}
			if (css[i] !== ch) throw new LayoutError('`css` has a string that is not closed', path);
		} else if (ch === '/' && css[i + 1] === '*') {
			const end = css.indexOf('*/', i + 2);
			if (end < 0) throw new LayoutError('`css` has a comment that is not closed', path);
			i = end + 1;
		} else if (ch === '{') depth++;
		else if (ch === '}' && --depth < 0)
			throw new LayoutError('`css` has a "}" with no "{" before it', path);
	}
	if (depth > 0) throw new LayoutError('`css` has a "{" that is not closed', path);
}

/** `100 1fr` -> 100px 1fr; `1fr*3` -> repeat(3, 1fr). The area map gives the track count. */
function tracks(value: unknown, options: CompileOptions, path: Path): string {
	if (typeof value === 'number') value = String(value);
	if (typeof value !== 'string') throw new LayoutError('Expected a number or a string', path);

	const terms = splitTerms(value, path);
	if (!terms.length) throw new LayoutError('Value is empty', path);

	return terms
		.map((term) => {
			if (OPERATORS.has(term))
				throw new LayoutError(
					`Operators are not supported in track lists ("${term}"); use calc()`,
					path
				);
			const min = /^(\d+)x(.+)$/.exec(term);
			if (min)
				throw new LayoutError(
					`"${term}" is not a track. For ${min[1]} tracks of at least ${min[2]}, write minmax(${min[2]}, 1fr)*${min[1]}`,
					path
				);
			const rep = /^(.+)\*(\d+)$/.exec(term);
			if (rep && Number(rep[2]) === 0)
				throw new LayoutError(
					`"${term}" has a count of 0. The count in SIZE*N must be 1 or more`,
					path
				);
			if (rep) return `repeat(${rep[2]}, ${convertTerm(rep[1], false, options, path)})`;
			return convertTerm(term, false, options, path);
		})
		.join(' ');
}

function parseAreas(source: unknown, path: Path): string[][] {
	if (typeof source !== 'string') throw new LayoutError('Expected a multi-line string', path);
	const lines = source
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean);
	if (!lines.length) throw new LayoutError('Area map is empty', path);

	// A map of only capitals and dots, with no spaces, has one cell for each character (`AAB`).
	// Each other map has one name for each word, so a single column of names works (`image`).
	const chars = lines.every((l) => /^[A-Z.]+$/.test(l));
	const hint = chars
		? '. This map has no spaces and only capitals, so each character is a cell. For names with more than one letter, use lowercase or put spaces between the cells'
		: '';
	const grid = lines.map((l) =>
		(chars ? [...l] : l.split(/\s+/)).map((c) => (/^\.+$/.test(c) ? '.' : c))
	);

	grid.forEach((row, i) => {
		if (row.length !== grid[0].length)
			throw new LayoutError(
				`Row ${i + 1} has ${row.length} cells, expected ${grid[0].length}${hint}`,
				path
			);
		for (const cell of row) {
			if (cell === '.') continue;
			if (!IDENT.test(cell)) throw new LayoutError(`Invalid area name "${cell}"`, path);
			if (RESERVED_AREAS.has(cell.toLowerCase()))
				throw new LayoutError(`"${cell}" is reserved and cannot be used as an area name`, path);
		}
	});

	const boxes = new Map<string, { r0: number; r1: number; c0: number; c1: number; n: number }>();
	grid.forEach((row, r) =>
		row.forEach((name, c) => {
			if (name === '.') return;
			const b = boxes.get(name) ?? { r0: r, r1: r, c0: c, c1: c, n: 0 };
			b.r0 = Math.min(b.r0, r);
			b.r1 = Math.max(b.r1, r);
			b.c0 = Math.min(b.c0, c);
			b.c1 = Math.max(b.c1, c);
			b.n++;
			boxes.set(name, b);
		})
	);
	for (const [name, b] of boxes)
		if ((b.r1 - b.r0 + 1) * (b.c1 - b.c0 + 1) !== b.n)
			throw new LayoutError(`Area "${name}" is not a filled rectangle${hint}`, path);

	return grid;
}

function parseStep(
	raw: Record<string, unknown>,
	key: string | undefined,
	options: CompileOptions
): Step {
	const at = (setting: string): Path => (key === undefined ? [setting] : [key, setting]);
	const step: Step = {};
	// `gap:` with nothing after it is null in YAML. It is a mistake, not a setting that is absent.
	for (const k of SETTINGS)
		if (raw[k] === null) throw new LayoutError(`\`${k}\` has no value`, at(k));
	if (key !== undefined) {
		step.key = key;
		for (const k of Object.keys(raw)) {
			if (k === 'name' || k === 'container')
				throw new LayoutError(`\`${k}\` can only be set at the top level`, at(k));
			if (!SETTINGS.has(k)) throw new LayoutError(`Unknown setting "${k}" in "${key}"`, at(k));
		}
	}
	if (raw.cols != null) step.cols = tracks(raw.cols, options, at('cols'));
	if (raw.rows != null) step.rows = tracks(raw.rows, options, at('rows'));
	if (raw.gap != null) {
		step.gap = compileValue(raw.gap, options, at('gap'));
		noSelfReference(step.gap, GAP_PROPERTY, 'gap', at('gap'));
	}
	if (raw.padding != null) {
		step.padding = compileValue(raw.padding, options, at('padding'));
		noSelfReference(step.padding, PADDING_PROPERTY, 'padding', at('padding'));
	}
	if (raw.areas != null) step.areas = parseAreas(raw.areas, at('areas'));
	if (raw.css != null) {
		if (typeof raw.css !== 'string')
			throw new LayoutError('`css` must be a string of declarations', at('css'));
		step.css = raw.css.trim();
		checkCss(step.css, at('css'));
	}
	if (raw.flow != null) step.flow = parseFlow(raw.flow, options, at('flow'));
	return step;
}

/** Layouts are plain data: JSON-like values only, so the same input always compiles the same way. */
function assertPlain(value: unknown, path: Path): void {
	if (value === undefined || value === null) return;
	switch (typeof value) {
		case 'string':
		case 'boolean':
			return;
		case 'number':
			if (!Number.isFinite(value)) throw new LayoutError('Numbers must be finite', path);
			return;
		case 'object': {
			if (Array.isArray(value)) {
				value.forEach((v, i) => assertPlain(v, [...path, i]));
				return;
			}
			const proto = Object.getPrototypeOf(value);
			if (proto !== Object.prototype && proto !== null)
				throw new LayoutError(
					`A layout must be plain data, not ${proto.constructor?.name ?? 'an object with a custom prototype'}`,
					path
				);
			for (const [k, v] of Object.entries(value)) assertPlain(v, [...path, k]);
			return;
		}
		default:
			throw new LayoutError(`A layout must be plain data; found a ${typeof value}`, path);
	}
}

function stable(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
	if (value && typeof value === 'object') {
		const o = value as Record<string, unknown>;
		const keys = Object.keys(o)
			.filter((k) => o[k] !== undefined)
			.sort();
		return `{${keys.map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
	}
	// Block scalars end with a newline; the same text written as a plain string does not.
	return JSON.stringify(typeof value === 'string' ? value.trim() : value) ?? 'null';
}

/** FNV-1a, 32 bit. Small, synchronous and the same in every runtime. */
function hash(text: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return (h >>> 0).toString(36).padStart(7, '0');
}

/**
 * The options that change the CSS of a layout, as text for the name hash. Empty when all of them
 * have their defaults, so that a layout with no options keeps its name. `tokenVar` is a function
 * and cannot be a part of the hash.
 */
function optionsKey(options: CompileOptions): string {
	const layer = resolveLayer(options.layer);
	const used = {
		...(options.tokenPrefix && { tokenPrefix: options.tokenPrefix }),
		...(layer !== DEFAULT_LAYER && { layer }),
		...(options.breakpoints &&
			Object.keys(options.breakpoints).length > 0 && { breakpoints: options.breakpoints })
	};
	return Object.keys(used).length ? stable(used) : '';
}

/** Turns a file name stem such as `hero.card` or `1-hero` into a valid layout name. */
function toIdentifier(text: string): string | undefined {
	const id = text.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '');
	if (!id) return undefined;
	return /^[A-Za-z_]/.test(id) && !RESERVED_NAMES.has(id.toLowerCase()) ? id : `_${id}`;
}

/** File names that say nothing about a layout. A file with one of them gets the name of its folder. */
const GENERIC_STEMS = new Set(['layout', 'index', 'grid']);

/**
 * The `defaultName` of a layout file: the file name without its extension. A generic file name
 * (`layout`, `index` or `grid`) gives the name of the folder, so that `Card/layout.grid` and
 * `Hero/layout.grid` are `Card` and `Hero`. A tool gives the result to the compiler, which makes
 * it a valid name.
 */
export function defaultNameFor(file: string): string {
	const parts = file.split(/[\\/]+/).filter(Boolean);
	const stem = (parts.pop() ?? '').replace(/\.[^.]*$/, '');
	const folder = parts.pop();
	return GENERIC_STEMS.has(stem.toLowerCase()) && folder && toIdentifier(folder) ? folder : stem;
}

const RESERVED_BREAKPOINTS = new Set(['base', ...TOP_LEVEL]);

function addBreakpoints(
	names: Map<string, Condition>,
	source: unknown,
	where: string,
	path: Path,
	taken?: Map<string, Condition>
) {
	if (source === undefined || source === null) return;
	if (typeof source !== 'object' || Array.isArray(source))
		throw new LayoutError(`${where} must be a mapping from a name to a query`, path);
	for (const [name, query] of Object.entries(source as Record<string, unknown>)) {
		const at = [...path, name];
		if (!IDENT.test(name) || isQueryTerm(name) || RESERVED_BREAKPOINTS.has(name))
			throw new LayoutError(
				`"${name}" cannot be a breakpoint name. A name is an identifier that is not a query term (such as x400 or portrait), "base", or a top-level key`,
				at
			);
		if (taken?.has(name))
			throw new LayoutError(
				`The breakpoint "${name}" is also in the \`breakpoints\` option. Use a different name`,
				at
			);
		if (typeof query !== 'string' && typeof query !== 'number')
			throw new LayoutError(`The breakpoint "${name}" must be a query, for example 600..`, at);
		if ([...String(query).matchAll(VARIANT_TERM)].length)
			throw new LayoutError(
				`The breakpoint "${name}" has a variant term. A breakpoint is a size only: put the variant in the key, for example "${name} .compact"`,
				at
			);
		// A breakpoint cannot use another name, so the order of the names does not matter.
		names.set(name, parseQuery(String(query), new Map(), at));
	}
}

/** The named breakpoints: the `breakpoints` option, then the names in the layout. */
function breakpointNames(own: unknown, shared: unknown): Map<string, Condition> {
	const fromOption = new Map<string, Condition>();
	addBreakpoints(fromOption, shared, 'The `breakpoints` option', []);
	const names = new Map(fromOption);
	addBreakpoints(names, own, '`breakpoints`', ['breakpoints'], fromOption);
	return names;
}

/** A variant term in a key: `.compact`. A range such as `..600` has a digit after its dots. */
const VARIANT_TERM = /(^|[\s,])\.([A-Za-z_][\w-]*)(?=$|[\s,])/g;
/** A key that is a variant: `.compact`. */
const VARIANT_KEY = /^\.([A-Za-z_][\w-]*)$/;

/** The variants of a layout as they are found: for each name, its steps in source order. */
type Found = Map<string, Step[]>;

/**
 * Takes the variant keys (`.compact`) out of a step. Each one is a step of that variant, with the
 * sizes of the step that it is in. `parent` is the key of the step, or undefined for the top level.
 * Returns the step without its variant keys.
 */
function takeVariants(
	raw: Record<string, unknown>,
	parent: string | undefined,
	found: Found,
	options: CompileOptions
): Record<string, unknown> {
	const own: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(raw)) {
		const match = VARIANT_KEY.exec(key);
		if (!match) {
			own[key] = value;
			continue;
		}
		if (value === undefined) continue;
		const at = parent === undefined ? [key] : [parent, key];
		const name = match[1];
		if (name.toLowerCase() === 'default')
			throw new LayoutError(
				'".default" cannot be a variant: the default layout is the steps outside the variant keys',
				at
			);
		if (!value || typeof value !== 'object' || Array.isArray(value))
			throw new LayoutError(`"${key}" must be a mapping of settings`, at);
		const body = value as Record<string, unknown>;
		for (const k of Object.keys(body)) {
			if (VARIANT_KEY.test(k))
				throw new LayoutError(`A variant cannot be inside a variant ("${k}" in "${key}")`, [
					...at,
					k
				]);
			if (k === 'name' || k === 'container' || k === 'breakpoints')
				throw new LayoutError(
					`\`${k}\` can only be set at the top level. A variant shares it with the default layout`,
					[...at, k]
				);
			if (!SETTINGS.has(k)) throw new LayoutError(`Unknown setting "${k}" in "${key}"`, [...at, k]);
		}
		if (!Object.keys(body).some((k) => body[k] !== undefined))
			throw new LayoutError(
				`"${key}" sets nothing. A variant key holds the settings that change`,
				at
			);
		// parseStep gives paths from `key`. The path of a setting is [parent, key, setting].
		let step: Step;
		try {
			step = parseStep(body, key, options);
		} catch (e) {
			if (e instanceof LayoutError && parent !== undefined) e.path = [parent, ...e.path];
			throw e;
		}
		step.key = parent;
		step.variant = name;
		let list = found.get(name);
		if (!list) found.set(name, (list = []));
		list.push(step);
	}
	return own;
}

/**
 * The query steps of the default layout, and the steps of each variant. A variant key in a step
 * (`250: { .compact: { … } }`) is a step of the variant at the sizes of that step. A step that holds
 * only variant keys is not a step of the default layout.
 */
function parseKeySteps(
	obj: Record<string, unknown>,
	container: Layout['container'],
	names: Map<string, Condition>,
	options: CompileOptions,
	found: Found
): Step[] {
	const queries: Step[] = [];
	for (const [key, value] of Object.entries(obj)) {
		if (TOP_LEVEL.has(key) || VARIANT_KEY.test(key) || value === undefined) continue;
		const term = [...key.matchAll(VARIANT_TERM)][0];
		if (term)
			throw new LayoutError(
				`"${key}" has the variant term .${term[2]}. Put the variant inside the step: "${key.replace(VARIANT_TERM, '$1').replace(/\s+/g, ' ').trim()}:" with ".${term[2]}:" in it`,
				[key]
			);
		const when = parseQuery(key, names, [key]);
		if (container === 'inline-size' && usesHeight(when))
			throw new LayoutError(
				`"${key}" needs the height of the container. Set \`container: size\` at the top level and give the host a height, or use a width query`,
				[key]
			);
		if (!value || typeof value !== 'object' || Array.isArray(value))
			throw new LayoutError(`"${key}" must be a mapping`, [key]);

		const before = [...found.values()].reduce((n, l) => n + l.length, 0);
		const raw = takeVariants(value as Record<string, unknown>, key, found, options);
		const added = [...found.values()].reduce((n, l) => n + l.length, 0) > before;
		for (const list of found.values())
			for (const step of list) if (step.key === key) step.when = when;
		const step = parseStep(raw, key, options);
		step.when = when;
		// A step with only variant keys sets nothing for the default layout.
		if (added && !Object.keys(raw).length) continue;
		queries.push(step);
	}
	return queries;
}

/**
 * The variants in the order of their first key, each with its steps in cascade order. A step of a
 * variant sets only what changes: the default layout supplies everything else.
 */
function orderVariants(found: Found): Variant[] {
	return [...found].map(([name, steps]) => {
		const base = steps.find((s) => !s.when);
		const queries = steps.filter((s) => s.when);
		// The order of the steps needs a base step first. A variant without one gets an empty one.
		const ordered = inVariant(name, () => orderSteps([base ?? {}, ...queries]));
		return { name, steps: base ? ordered : ordered.slice(1) };
	});
}

/**
 * Builds a validated layout from a plain object. This is the shared entry point: the YAML parser
 * ends here, and so does a layout written in JavaScript.
 *
 * `name` is optional. Without it, the name comes from `options.defaultName` (a file name stem),
 * and then from a hash of the content. The same content always gets the same name.
 */
export function parseLayoutObject(
	input: LayoutInput<never> | object,
	options: CompileOptions = {},
	locate?: (path: Path) => Range | undefined
): Layout {
	try {
		const raw = input as unknown;
		if (!raw || typeof raw !== 'object' || Array.isArray(raw))
			throw new LayoutError('A layout must be an object (a YAML mapping)');
		assertPlain(raw, []);
		const obj = raw as Record<string, unknown>;
		for (const k of ['name', 'container', 'breakpoints'])
			if (obj[k] === null) throw new LayoutError(`\`${k}\` has no value`, [k]);

		let name = obj.name;
		if (name === undefined || name === null) {
			name =
				(options.defaultName !== undefined ? toIdentifier(options.defaultName) : undefined) ??
				`grid-${hash(stable(obj) + optionsKey(options))}`;
		} else if (typeof name !== 'string' || !IDENT.test(name))
			throw new LayoutError('`name` must be a valid identifier', ['name']);
		else if (RESERVED_NAMES.has(name.toLowerCase()))
			throw new LayoutError(`"${name}" is reserved in CSS and cannot be the name of a layout`, [
				'name'
			]);

		const container = obj.container ?? 'inline-size';
		if (container !== 'size' && container !== 'inline-size')
			throw new LayoutError('`container` must be "size" or "inline-size"', ['container']);

		// The variants come in the order of their first key in the source.
		const found: Found = new Map();
		for (const [key, value] of Object.entries(obj)) {
			const names = VARIANT_KEY.test(key)
				? [key]
				: value && typeof value === 'object' && !Array.isArray(value) && !TOP_LEVEL.has(key)
					? Object.keys(value).filter((k) => VARIANT_KEY.test(k))
					: [];
			for (const k of names) if (!found.has(k.slice(1))) found.set(k.slice(1), []);
		}
		const base = parseStep(takeVariants(obj, undefined, found, options), undefined, options);
		if (!base.areas) throw new LayoutError('The base step must set `areas`', []);

		const names = breakpointNames(obj.breakpoints, options.breakpoints);

		const steps = orderSteps([base, ...parseKeySteps(obj, container, names, options, found)]);
		const variants = found.size ? orderVariants(found) : undefined;
		return {
			name: name as string,
			container,
			steps,
			...(variants && { variants }),
			locate
		};
	} catch (e) {
		if (e instanceof LayoutError && !e.range && locate) e.range = locate(e.path);
		throw e;
	}
}
