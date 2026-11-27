import {
	GAP_PROPERTY,
	PADDING_PROPERTY,
	STEP_PROPERTY,
	VARIANT_PROPERTY,
	attributes
} from './attributes.ts';
import { DEBUG_PROPERTY } from './debug.ts';
import { LayoutError, inVariant } from './errors.ts';
import { flowDeclarations } from './flow.ts';
import { inLayer, resolveLayer } from './layer.ts';
import type {
	CompileOptions,
	CompiledLayout,
	DebugInfo,
	DebugStep,
	Layout,
	Step,
	Warning
} from './types.ts';
import { analyseCascade, sizeText, stepLabel } from './cascade.ts';
import { conditionCss, conditionInParens, conditionKey, intersect, limitBefore } from './query.ts';
import { splitTerms } from './values.ts';

type Path = (string | number)[];
type Axis = 'cols' | 'rows';

/** What a step writes to the grid element. Nothing is inherited: the cascade does that. */
type Emitted = { cols?: string; rows?: string; areas?: string[][]; gap?: string; padding?: string };

/** Track count of a track list, or null when it can't be known statically (e.g. auto-fill). */
function countTracks(list: string): number | null {
	let n = 0;
	for (const token of splitTerms(list)) {
		const rep = /^repeat\(\s*(\d+)\s*,\s*(.+)\)$/s.exec(token);
		if (rep) {
			const inner = countTracks(rep[2]);
			if (inner === null) return null;
			n += Number(rep[1]) * inner;
		} else if (token.startsWith('repeat(')) return null;
		else if (!token.startsWith('[')) n++;
	}
	return n;
}

/**
 * The tracks of an axis that a step with `areas` does not set. Columns are equal parts of the
 * width. Rows are equal parts of the height when the container has a height (`size`). With
 * `inline-size`, the height comes from the content, and `1fr` rows would all get the height of
 * the highest row. Thus each row is `auto`: it gets the height of its content.
 *
 * An equal part is `minmax(0, 1fr)`, not `1fr`. The minimum of `1fr` is the size of the content,
 * so a long word or a wide image would make its track larger than the others.
 */
const EQUAL = 'minmax(0, 1fr)';
function infer(areas: string[][], axis: Axis, container: Layout['container']) {
	if (axis === 'cols') return `repeat(${areas[0].length}, ${EQUAL})`;
	return `repeat(${areas.length}, ${container === 'size' ? EQUAL : 'auto'})`;
}

function negated(step: Step): string {
	return `(not ${conditionInParens(step.when!)})`;
}

function block(selector: string, body: string[], indent = ''): string {
	return `${indent}${selector} {\n${body.map((l) => `${indent}  ${l}`).join('\n')}\n${indent}}`;
}

function declarations(e: Emitted, step: Step): string[] {
	const d: string[] = [];
	if (e.gap !== undefined) d.push(`${GAP_PROPERTY}: ${e.gap};`);
	if (e.padding !== undefined) d.push(`${PADDING_PROPERTY}: ${e.padding};`);
	if (e.cols) d.push(`grid-template-columns: ${e.cols};`);
	if (e.rows) d.push(`grid-template-rows: ${e.rows};`);
	if (e.areas)
		d.push(`grid-template-areas: ${e.areas.map((row) => `'${row.join(' ')}'`).join(' ')};`);
	if (step.css) d.push(step.css.endsWith(';') ? step.css : `${step.css};`);
	// Every step sets it, so the cascade gives the active step: the last step that matches.
	if (!step.variant) d.push(`${STEP_PROPERTY}: ${step.when ? step.key : 'base'};`);
	return d;
}

/** The properties that a step writes, with the path of the setting to blame in a message. */
function writes(step: Step, e: Emitted, at: (key: string) => Path): Map<string, Path> {
	const out = new Map<string, Path>();
	if (e.areas) out.set('areas', at('areas'));
	for (const axis of ['cols', 'rows'] as const)
		if (e[axis]) out.set(axis, at(step[axis] !== undefined ? axis : 'areas'));
	if (e.gap !== undefined) out.set('gap', at('gap'));
	if (e.padding !== undefined) out.set('padding', at('padding'));
	for (const area of Object.keys(step.flow ?? {})) out.set(`flow.${area}`, [...at('flow'), area]);
	if (step.css) out.set('css', at('css'));
	return out;
}

function describe(prop: string, steps: Step[]): string {
	if (prop === 'cols' || prop === 'rows') {
		const name = prop === 'cols' ? 'the columns' : 'the rows';
		// A step with `areas` also writes the tracks that it does not set.
		return steps.some((s) => s[prop] === undefined) ? `${name} (\`areas\` sets them too)` : name;
	}
	if (prop.startsWith('flow.')) return `the flow of ${prop.slice(5)}`;
	return `\`${prop}\``;
}

/**
 * Checks the cascade at every size. Each property at each size must have one clear winner: the
 * matching step that is inside every other matching step that writes the property. Then the
 * track counts must agree with the active area map.
 */
function validate(
	steps: Step[],
	emit: Emitted[],
	path: (i: number, key: string) => Path,
	warnings: Warning[],
	from = 0
) {
	const props = steps.map((s, i) => writes(s, emit[i], (key) => path(i, key)));
	const report = analyseCascade(
		steps,
		props.map((p) => new Set(p.keys()))
	);

	for (const c of report.conflicts) {
		// For a variant, the steps from `from` are the variant. They always win over the default
		// layout, which has its own checks. Only two steps of the variant can conflict.
		if (c.a < from || c.b < from) continue;
		const [a, b] = [steps[c.a], steps[c.b]];
		const overlap = intersect(a.when!, b.when!);
		const fix = overlap ? ` ("${conditionKey(overlap)}")` : '';
		const limited = limitBefore(a.when!, b.when!) ?? limitBefore(b.when!, a.when!);
		const limit = limited
			? ` (for example "${conditionKey(limited)}" in place of ${limitBefore(a.when!, b.when!) ? stepLabel(a) : stepLabel(b)})`
			: '';
		const message = `${stepLabel(a)} and ${stepLabel(b)} both set ${describe(c.prop, [a, b])}, and both match at ${sizeText(c.at)}. Add a step for the sizes where both match${fix}, or change one of them so that they do not overlap${limit}`;
		// `css` is not parsed, so the compiler cannot know if the two values set the same property.
		if (c.prop === 'css') warnings.push({ message, path: props[c.b].get('css')! });
		else throw new LayoutError(message, props[c.b].get(c.prop)!);
	}

	for (const axis of ['cols', 'rows'] as const) {
		const found = new Set<string>();
		report.winners.forEach((w, pi) => {
			const t = w.get(axis);
			const m = w.get('areas');
			if (t === undefined || m === undefined || found.has(`${t},${m}`)) return;
			found.add(`${t},${m}`);
			const list = emit[t][axis]!;
			const actual = countTracks(list);
			const areas = steps[m].areas!;
			const expected = axis === 'cols' ? areas[0].length : areas.length;
			if (actual === null || actual === expected) return;
			throw new LayoutError(
				t === m
					? `${axis} defines ${actual} tracks but the area map has ${expected}`
					: `${axis} defines ${actual} tracks but the area map from ${stepLabel(steps[m])} is active with it at ${sizeText(report.points[pi])} and has ${expected}`,
				path(t, axis)
			);
		});
	}

	for (const i of from ? [] : report.dead)
		warnings.push({
			message: `${stepLabel(steps[i])} has no effect: at each size where it matches, other steps set everything that it sets`,
			path: [steps[i].key!]
		});
}

/**
 * The default layout, or one variant. A variant has the steps of the default layout, then its
 * own steps from `from`, which win: they set only what changes.
 */
type Body = {
	variant?: string;
	steps: Step[];
	from: number;
	sel: string;
	emit: Emitted[];
	/** The area names that the area maps of this body use. */
	names: Set<string>;
	warnings: Warning[];
};

/** The path of a setting of a step: `["250", "gap"]`, or `["250", ".compact", "gap"]` in a variant. */
const pathOf = (step: Step, key: string): Path => [
	...(step.key === undefined ? [] : [step.key]),
	...(step.variant ? [`.${step.variant}`] : []),
	key
];

/** Checks one body and calculates what each step writes. */
function analyse(
	layout: Layout,
	steps: Step[],
	sel: string,
	variant: string | undefined,
	from: number
): Body {
	const path = (i: number, key: string): Path => pathOf(steps[i], key);

	// A step of a variant writes only what it sets. Thus an area map in a variant keeps the tracks
	// that apply at its sizes. When their count does not agree with the map, the step gets equal
	// tracks on that axis, as a step of the default layout does. One inferred axis can make a later
	// step of the variant disagree, so this repeats until nothing changes.
	const inferred = new Map<number, Set<Axis>>();
	const emitOf = (s: Step, i: number): Emitted =>
		s.variant
			? {
					areas: s.areas,
					cols:
						s.cols ??
						(inferred.get(i)?.has('cols') ? infer(s.areas!, 'cols', layout.container) : undefined),
					rows:
						s.rows ??
						(inferred.get(i)?.has('rows') ? infer(s.areas!, 'rows', layout.container) : undefined),
					gap: s.gap,
					padding: s.padding
				}
			: {
					areas: s.areas,
					cols: s.cols ?? (s.areas ? infer(s.areas, 'cols', layout.container) : undefined),
					rows: s.rows ?? (s.areas ? infer(s.areas, 'rows', layout.container) : undefined),
					// The base resets both so a nested layout never picks up its parent's values.
					gap: s.gap ?? (i === 0 ? '0' : undefined),
					padding: s.padding ?? (i === 0 ? '0' : undefined)
				};
	let emit = steps.map(emitOf);
	for (let round = 0; from && round < steps.length; round++) {
		const props = steps.map((s, i) => new Set(writes(s, emit[i], (key) => path(i, key)).keys()));
		let changed = false;
		for (const w of analyseCascade(steps, props).winners) {
			const m = w.get('areas');
			if (m === undefined || m < from) continue;
			for (const axis of ['cols', 'rows'] as const) {
				const t = w.get(axis);
				if (t === undefined || t === m || steps[m][axis] !== undefined) continue;
				const count = countTracks(emit[t][axis]!);
				const map = steps[m].areas!;
				if (count === null || count === (axis === 'cols' ? map[0].length : map.length)) continue;
				if (inferred.get(m)?.has(axis)) continue;
				inferred.set(m, new Set([...(inferred.get(m) ?? []), axis]));
				changed = true;
			}
		}
		if (!changed) break;
		emit = steps.map(emitOf);
	}

	const warnings: Warning[] = [];
	validate(steps, emit, path, warnings, from);

	const names = new Set(emit.flatMap((e) => e.areas?.flat() ?? []));
	names.delete('.');

	steps.forEach((step, i) => {
		if (i < from) return;
		for (const area of Object.keys(step.flow ?? {}))
			if (!names.has(area))
				throw new LayoutError(`flow names "${area}", but no area map has an area with that name`, [
					...path(i, 'flow'),
					area
				]);
	});

	if (layout.container === 'inline-size')
		steps.forEach((step, i) => {
			if (i < from) return;
			for (const key of ['cols', 'rows', 'gap', 'padding', 'css'] as const) {
				const value = step[key];
				if (value && /\d(?:cqh|cqb|cqmin|cqmax)\b/.test(value))
					warnings.push({
						message: `"${key}" uses a block-axis container unit, but \`container\` is "inline-size"; it falls back to viewport units`,
						path: path(i, key)
					});
			}
		});

	return { variant, steps, from, sel, emit, names, warnings };
}

const debugSteps = (body: Body): DebugStep[] =>
	body.steps.map((s, i) => {
		const e = body.emit[i];
		return {
			key: s.when ? s.key! : null,
			...(s.when && { when: s.when }),
			...(e.cols && { cols: e.cols }),
			...(e.rows && { rows: e.rows }),
			...(e.gap !== undefined && { gap: e.gap }),
			...(e.padding !== undefined && { padding: e.padding }),
			...(e.areas && { areas: e.areas }),
			...(s.flow && { flow: s.flow }),
			...(s.css && { css: s.css }),
			...(s.variant && { variant: s.variant })
		};
	});

function build(layout: Layout, options: CompileOptions): CompiledLayout {
	const { name } = layout;
	const layer = resolveLayer(options.layer);
	const grid = `[${attributes.layout}="${name}"]`;
	const variants = layout.variants ?? [];
	const variantAttr = (v: string) => `[${attributes.variant}="${v}"]`;

	// The rules of the default layout apply to each variant. A variant comes after them with the
	// same specificity (`:where()` adds none), so its steps win. The hide rules are different:
	// `display: none !important` cannot be undone, so each variant has its own, and the default
	// layout's hide rules apply only with no variant.
	const main = analyse(layout, layout.steps, grid, undefined, 0);
	const others = variants.map((v) =>
		inVariant(v.name, () =>
			analyse(
				layout,
				[...layout.steps, ...v.steps],
				`${grid}:where(${variantAttr(v.name)})`,
				v.name,
				layout.steps.length
			)
		)
	);
	const bodies = [main, ...others];
	const hideSel = (body: Body) =>
		body.variant !== undefined || !variants.length
			? body.sel
			: `${grid}:not(:where(${variants.map((v) => variantAttr(v.name)).join(', ')}))`;

	const warnings: Warning[] = bodies.flatMap((b) =>
		b.variant === undefined
			? b.warnings
			: b.warnings.map((w) => ({ ...w, message: `Variant "${b.variant}": ${w.message}` }))
	);

	// Every area name of the layout. A body hides each name that its active map does not have,
	// also a name that only a variant uses.
	const names = new Set(bodies.flatMap((b) => [...b.names]));

	// A step that sets an entry writes all of its properties: more than one step can match at the
	// same time, so an entry must win in full or not at all.
	const flowRules = (body: Body, step: Step, indent = '') =>
		Object.entries(step.flow ?? {}).map(([area, entry]) =>
			block(`${body.sel} > [${attributes.area}="${area}"]`, flowDeclarations(entry), indent)
		);
	const ownSteps = (body: Body) => body.steps.slice(body.from);
	const baseBlock = (body: Body) => {
		const i = body.steps.findIndex((s, j) => j >= body.from && !s.when);
		const d = i < 0 ? [] : declarations(body.emit[i], body.steps[i]);
		// Each layout sets it, so a nested layout never gets the variant of its parent.
		d.push(`${VARIANT_PROPERTY}: ${body.variant ?? 'default'};`);
		return [block(body.sel, d), ...(i < 0 ? [] : flowRules(body, body.steps[i]))];
	};
	const stepBlocks = (body: Body) =>
		ownSteps(body).flatMap((step, j) => {
			if (!step.when) return [];
			const e = body.emit[body.from + j];
			const rules = [block(body.sel, declarations(e, step), '  '), ...flowRules(body, step, '  ')];
			return [`@container ${name} ${conditionCss(step.when)} {\n${rules.join('\n')}\n}`];
		});

	const hostRule = (debug?: DebugInfo) => {
		// JSON.stringify twice: the result is a JSON string, which is also a valid CSS string.
		const data = debug ? ` ${DEBUG_PROPERTY}: ${JSON.stringify(JSON.stringify(debug))};` : '';
		return `[${attributes.host}="${name}"] { container: ${name} / ${layout.container};${data} }`;
	};
	const [mainBase, ...mainFlow] = baseBlock(main);
	const css: string[] = [
		hostRule(),
		mainBase,
		...[...names].map((n) => `${grid} > [${attributes.area}="${n}"] { grid-area: ${n}; }`),
		...mainFlow,
		...stepBlocks(main),
		...others.flatMap((body) => [...baseBlock(body), ...stepBlocks(body)])
	];

	// A step that sets `areas` hides every name its map lacks, for as long as it is the active
	// map. A later `display: none` can't be undone, so the range is exclusive: this step matches
	// and no later `areas` step does. In a variant, the steps of the variant come later than the
	// steps of the default layout, because they win.
	// These rules never go in a layer: `!important` reverses the order of layers, and an unlayered
	// `!important` rule beats every normal rule, layered or not.
	const hide: string[] = [];
	for (const body of bodies)
		body.steps.forEach((step, i) => {
			if (!step.areas) return;
			const present = new Set(step.areas.flat());
			const absent = [...names].filter((n) => !present.has(n));
			if (!absent.length) return;

			const later = body.steps.slice(i + 1).filter((s) => s.areas);
			// A later step that matches at each size (the base step of a variant) hides nothing here.
			if (later.some((s) => !s.when)) return;
			// A step with one clause is a list of parts joined by `and`, so it needs no extra ().
			const own = !step.when
				? []
				: [step.when.length === 1 ? conditionCss(step.when) : conditionInParens(step.when)];
			const when = [...own, ...later.map(negated)];
			const target =
				absent.length === 1
					? `[${attributes.area}="${absent[0]}"]`
					: `:is(${absent.map((n) => `[${attributes.area}="${n}"]`).join(', ')})`;
			const rule = `${hideSel(body)} > ${target} { display: none !important; }`;
			hide.push(when.length ? `@container ${name} ${when.join(' and ')} {\n  ${rule}\n}` : rule);
		});

	const debug: DebugInfo | undefined = options.debug
		? {
				v: 2,
				name,
				container: layout.container,
				areas: [...names],
				steps: debugSteps(main),
				...(others.length && {
					variants: Object.fromEntries(
						others.map((b) => [b.variant!, { areas: [...b.names], steps: debugSteps(b) }])
					)
				}),
				warnings: warnings.map((w) => w.message)
			}
		: undefined;
	css[0] = hostRule(debug);

	const output = [inLayer(layer, css.join('\n')), ...hide].join('\n');
	// The parser checks each value. This is the last guard for all of the output: an adapter can
	// put the CSS in a <style> element, and the text must not end that element.
	if (/<\/style/i.test(output))
		throw new LayoutError('The compiled CSS must not contain "</style"', []);
	return {
		name,
		css: output,
		layer,
		areas: [...names],
		...(variants.length && { variants: variants.map((v) => v.name) }),
		warnings,
		...(debug && { debug })
	};
}

/**
 * Compiles a parsed layout to CSS. This module has no YAML parser. `compileLayout` in
 * compile.ts also takes YAML text.
 */
export function buildLayout(layout: Layout, options: CompileOptions = {}): CompiledLayout {
	try {
		return build(layout, options);
	} catch (e) {
		if (e instanceof LayoutError && !e.range && layout.locate) e.range = layout.locate(e.path);
		throw e;
	}
}
