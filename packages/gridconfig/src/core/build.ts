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
import { analyseCascade, orderSteps, sizeText, stepInside, stepLabel } from './cascade.ts';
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
	inVariantBody = false
) {
	const props = steps.map((s, i) => writes(s, emit[i], (key) => path(i, key)));
	const report = analyseCascade(
		steps,
		props.map((p) => new Set(p.keys()))
	);

	for (const c of report.conflicts) {
		// In a variant, two steps of the default layout have their own checks already.
		if (inVariantBody && !steps[c.a].variant && !steps[c.b].variant) continue;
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

	for (const i of inVariantBody ? [] : report.dead)
		warnings.push({
			message: `${stepLabel(steps[i])} has no effect: at each size where it matches, other steps set everything that it sets`,
			path: [steps[i].key!]
		});
}

/**
 * The default layout, or one variant. A variant has the steps of the default layout with the
 * variant keys in the cascade: each variant key comes directly after the step that it is in.
 */
type Body = {
	variant?: string;
	steps: Step[];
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
	main?: Body
): Body {
	const path = (i: number, key: string): Path => pathOf(steps[i], key);
	const own = (i: number) => variant === undefined || !!steps[i].variant;

	// A step writes only what it sets. A step that sets `areas` and not the tracks of an axis keeps
	// the tracks that apply at its sizes, when their count agrees with its area map. When it does
	// not agree, the step gets equal tracks on that axis. The base step has no tracks to keep, so it
	// always gets them. One inferred axis can make a later step disagree, so this repeats until
	// nothing changes.
	const inferred = new Map<number, Set<Axis>>();
	const tracksOf = (s: Step, i: number, axis: Axis) =>
		s[axis] ??
		(s.areas && (i === 0 || inferred.get(i)?.has(axis))
			? infer(s.areas, axis, layout.container)
			: undefined);
	// In a variant, the steps of the default layout write what they write with no variant: their
	// CSS is the same rules.
	const emitOf = (s: Step, i: number): Emitted =>
		main && !s.variant ? main.emit[main.steps.indexOf(s)] : emitDefault(s, i);
	const emitDefault = (s: Step, i: number): Emitted => ({
		areas: s.areas,
		cols: tracksOf(s, i, 'cols'),
		rows: tracksOf(s, i, 'rows'),
		// The base resets both so a nested layout never picks up its parent's values.
		gap: s.gap ?? (i === 0 ? '0' : undefined),
		padding: s.padding ?? (i === 0 ? '0' : undefined)
	});
	let emit = steps.map(emitOf);
	// One step at a time, the earliest first: its tracks can be the ones that a later step keeps.
	for (let round = 0; round < 2 * steps.length; round++) {
		const props = steps.map((s, i) => new Set(writes(s, emit[i], (key) => path(i, key)).keys()));
		let next: [number, Axis] | undefined;
		for (const w of analyseCascade(steps, props).winners) {
			const m = w.get('areas');
			if (m === undefined) continue;
			for (const axis of ['cols', 'rows'] as const) {
				const t = w.get(axis);
				// A later step that sets only tracks wins them: inferring here would not help. The
				// track check gives the error.
				if (t === undefined || t >= m || !own(m) || steps[m][axis] !== undefined) continue;
				if (inferred.get(m)?.has(axis)) continue;
				const count = countTracks(emit[t][axis]!);
				const map = steps[m].areas!;
				if (count === null || count === (axis === 'cols' ? map[0].length : map.length)) continue;
				if (!next || m < next[0]) next = [m, axis];
			}
		}
		if (!next) break;
		inferred.set(next[0], new Set([...(inferred.get(next[0]) ?? []), next[1]]));
		emit = steps.map(emitOf);
	}

	const warnings: Warning[] = [];
	validate(steps, emit, path, warnings, variant !== undefined);

	const names = new Set(emit.flatMap((e) => e.areas?.flat() ?? []));
	names.delete('.');

	steps.forEach((step, i) => {
		if (!own(i)) return;
		for (const area of Object.keys(step.flow ?? {}))
			if (!names.has(area))
				throw new LayoutError(`flow names "${area}", but no area map has an area with that name`, [
					...path(i, 'flow'),
					area
				]);
	});

	if (layout.container === 'inline-size')
		steps.forEach((step, i) => {
			if (!own(i)) return;
			for (const key of ['cols', 'rows', 'gap', 'padding', 'css'] as const) {
				const value = step[key];
				if (value && /\d(?:cqh|cqb|cqmin|cqmax)\b/.test(value))
					warnings.push({
						message: `"${key}" uses a block-axis container unit, but \`container\` is "inline-size"; it falls back to viewport units`,
						path: path(i, key)
					});
			}
		});

	return { variant, steps, sel, emit, names, warnings };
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

/**
 * A place in the cascade: a step of the default layout, or the sizes of a step that holds only
 * variant keys. The variant keys of a place come directly after it.
 */
type Place = { key: string | undefined; when: Step['when']; step?: Step };

/**
 * The places in cascade order: the steps of the default layout in their order, and each step
 * that holds only variant keys directly after the last step that contains it.
 */
function placesOf(layout: Layout): Place[] {
	const places: Place[] = layout.steps.map((step) => ({ key: step.key, when: step.when, step }));
	const known = new Set(layout.steps.map((s) => s.key));
	const extra = new Map<string, Place>();
	for (const v of layout.variants ?? [])
		for (const s of v.steps)
			if (s.when && !known.has(s.key) && !extra.has(s.key!))
				extra.set(s.key!, { key: s.key, when: s.when });
	// Outer places first, so that an inner one finds them.
	const sorted = orderSteps([{}, ...[...extra.values()].map((p) => ({ key: p.key, when: p.when }))])
		.slice(1)
		.map((s) => extra.get(s.key!)!);
	// Each one goes after the last place that contains it, then after the places that come
	// earlier by the usual order (smallest width, then height) and that are not inside it. Thus the
	// order of the steps of the default layout does not change.
	const low = (when: Step['when'], dim: 'w' | 'h') =>
		when ? Math.min(...when.map((c) => c[dim]?.min ?? 0)) : -1;
	const rank = (when: Step['when']) => [low(when, 'w'), low(when, 'h')];
	const sooner = (a: Step['when'], b: Step['when']) => {
		const [x, y] = [rank(a), rank(b)];
		return x[0] - y[0] || x[1] - y[1];
	};
	for (const place of sorted) {
		let at = 0;
		places.forEach((other, i) => {
			if (other.when === undefined || stepInside(place.when, other.when)) at = i;
		});
		at++;
		while (
			at < places.length &&
			!stepInside(places[at].when, place.when) &&
			sooner(places[at].when, place.when) <= 0
		)
			at++;
		places.splice(at, 0, place);
	}
	return places;
}

function build(layout: Layout, options: CompileOptions): CompiledLayout {
	const { name } = layout;
	const layer = resolveLayer(options.layer);
	const grid = `[${attributes.layout}="${name}"]`;
	const variants = layout.variants ?? [];
	const variantAttr = (v: string) => `[${attributes.variant}="${v}"]`;
	const places = placesOf(layout);
	const keysAt = (v: (typeof variants)[number], place: Place) =>
		v.steps.filter((s) => (place.when === undefined ? !s.when : s.when && s.key === place.key));

	// The rules of a variant key come directly after the rules of its step. They have the same
	// specificity (`:where()` adds none), so the order decides, as for two steps. The hide rules
	// are different: `display: none !important` cannot be undone, so each variant has its own, and
	// the hide rules of the default layout apply only with no variant.
	const main = analyse(layout, layout.steps, grid, undefined);
	const others = variants.map((v) =>
		inVariant(v.name, () =>
			analyse(
				layout,
				places.flatMap((place) => [...(place.step ? [place.step] : []), ...keysAt(v, place)]),
				`${grid}:where(${variantAttr(v.name)})`,
				v.name,
				main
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
	const flowRules = (sel: string, step: Step, indent = '') =>
		Object.entries(step.flow ?? {}).map(([area, entry]) =>
			block(`${sel} > [${attributes.area}="${area}"]`, flowDeclarations(entry), indent)
		);
	const emitted = (body: Body, step: Step): Emitted => body.emit[body.steps.indexOf(step)] ?? {};
	/** The rules of a step: its block and its flow rules, in an `@container` for a query step. */
	const rules = (body: Body, step: Step, extra: string[] = []) => {
		const indent = step.when ? '  ' : '';
		const d = [...declarations(emitted(body, step), step), ...extra];
		const out = [
			...(d.length ? [block(body.sel, d, indent)] : []),
			...flowRules(body.sel, step, indent)
		];
		if (!step.when || !out.length) return out;
		return [`@container ${name} ${conditionCss(step.when)} {\n${out.join('\n')}\n}`];
	};

	const hostRule = (debug?: DebugInfo) => {
		// JSON.stringify twice: the result is a JSON string, which is also a valid CSS string.
		const data = debug ? ` ${DEBUG_PROPERTY}: ${JSON.stringify(JSON.stringify(debug))};` : '';
		return `[${attributes.host}="${name}"] { container: ${name} / ${layout.container};${data} }`;
	};
	const css: string[] = [hostRule()];
	places.forEach((place, i) => {
		if (place.step) {
			// Each layout sets --grid-variant, so a nested layout never gets the variant of its parent.
			const extra = i === 0 ? [`${VARIANT_PROPERTY}: default;`] : [];
			const [first, ...rest] = rules(main, place.step, extra);
			css.push(first);
			if (i === 0)
				css.push(
					...[...names].map((n) => `${grid} > [${attributes.area}="${n}"] { grid-area: ${n}; }`)
				);
			css.push(...rest);
		}
		others.forEach((body, vi) => {
			const keys = keysAt(variants[vi], place);
			if (i === 0 && !keys.length) keys.push({ variant: body.variant });
			for (const step of keys)
				css.push(...rules(body, step, i === 0 ? [`${VARIANT_PROPERTY}: ${body.variant};`] : []));
		});
	});

	// A step that sets `areas` hides every name its map lacks, for as long as it is the active
	// map. A later `display: none` can't be undone, so the range is exclusive: this step matches
	// and no later `areas` step does.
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
			const when = [...new Set([...own, ...later.map(negated)])];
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
