// The logic of the inspector that needs no DOM. The DOM code in inspector.ts calls it.
import { matches, samplePoints } from '../core/runtime.ts';
import type { DebugInfo, DebugStep } from '../core/index.ts';

export type Resolved = {
	/** The index of the active step: the last step that matches the size. 0 is the base step. */
	step: number;
	cols?: string;
	rows?: string;
	gap?: string;
	padding?: string;
	areas?: string[][];
};

/** The values that apply at a container size. With a variant, its steps come last and win. This is what the browser cascade does: the last matching step that sets a property wins. */
export function resolve(info: DebugInfo, w: number, h: number): Resolved {
	const out: Resolved = { step: 0 };
	info.steps.forEach((s, i) => {
		if (!matches(s.when, w, h)) return;
		// A step of a variant changes the layout, not the active step.
		if (!s.variant) out.step = i;
		for (const k of ['cols', 'rows', 'gap', 'padding', 'areas'] as const)
			if (s[k] !== undefined) (out as Record<string, unknown>)[k] = s[k];
	});
	return out;
}

/** The label of a step: its query key, or "base". */
export const stepLabel = (s: DebugStep) => s.key ?? 'base';

/**
 * The size to give a container so that a step is the active one: the nearest such size to the
 * current size, in whole px when possible. A step that is never the active one keeps the size.
 */
export function sizeForStep(
	info: DebugInfo,
	index: number,
	current: { w: number; h: number }
): { w: number; h: number } {
	const t = thresholds(info);
	// Each edge, and 1 px each side of it, so a size just inside a max is a candidate.
	const near = (list: number[], now: number) => [now, ...list.flatMap((v) => [v - 1, v, v + 1])];
	const points = samplePoints(
		info.steps.map((s) => s.when),
		{ w: near(t.w, current.w), h: near(t.h, current.h) }
	);
	let best: { w: number; h: number } | null = null;
	let bestDistance = Infinity;
	const consider = (w: number, h: number, whole: boolean) => {
		if (w <= 0 || h <= 0 || resolve(info, w, h).step !== index) return;
		// A whole px size is better than a nearer fraction.
		const distance = Math.hypot(w - current.w, h - current.h) + (whole ? 0 : 1e6);
		if (distance < bestDistance) {
			best = { w, h };
			bestDistance = distance;
		}
	};
	for (const [pw, ph] of points) {
		for (const w of [Math.floor(pw), Math.ceil(pw)])
			for (const h of [Math.floor(ph), Math.ceil(ph)]) consider(w, h, true);
		consider(pw, ph, Number.isInteger(pw) && Number.isInteger(ph));
	}
	return best ?? current;
}

/** The sizes where a step starts or ends, for snapping a drag. */
export function thresholds(info: DebugInfo): { w: number[]; h: number[] } {
	const w = new Set<number>();
	const h = new Set<number>();
	for (const s of info.steps)
		for (const c of s.when ?? []) {
			for (const v of [c.w?.min, c.w?.max]) if (v !== undefined) w.add(v);
			for (const v of [c.h?.min, c.h?.max]) if (v !== undefined) h.add(v);
		}
	return { w: [...w].sort((a, b) => a - b), h: [...h].sort((a, b) => a - b) };
}

/** The value in `list` that is nearest to `value`, if it is within `distance`. */
export function snap(value: number, list: number[], distance: number): number {
	let best = value;
	let bestDistance = distance + 1;
	for (const t of list) {
		const d = Math.abs(t - value);
		if (d <= distance && d < bestDistance) {
			best = t;
			bestDistance = d;
		}
	}
	return best;
}

/** Splits at spaces that are not inside () or []. */
export function splitTop(list: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let current = '';
	for (const ch of list.trim()) {
		if (ch === '(' || ch === '[') depth++;
		else if (ch === ')' || ch === ']') depth--;
		if (/\s/.test(ch) && depth === 0) {
			if (current) out.push(current);
			current = '';
		} else current += ch;
	}
	if (current) out.push(current);
	return out;
}

/** One term for each track of an authored track list, or null when the count is not known (auto-fill). Line names are dropped. */
export function expandTracks(list: string): string[] | null {
	const out: string[] = [];
	for (const term of splitTop(list)) {
		if (term.startsWith('[')) continue;
		const rep = /^repeat\(\s*(\d+)\s*,\s*([\s\S]+)\)$/.exec(term);
		if (rep) {
			const inner = expandTracks(rep[2]);
			if (!inner) return null;
			for (let i = 0; i < Number(rep[1]); i++) out.push(...inner);
		} else if (term.startsWith('repeat(')) return null;
		else out.push(term);
	}
	return out;
}

/** The sizes in px of a computed track list such as "[a] 100px 50.5px". */
export function parseTrackSizes(computed: string): number[] {
	const list = computed.replace(/\[[^\]]*\]/g, ' ').trim();
	if (!list || list === 'none') return [];
	return list.split(/\s+/).map((t) => parseFloat(t));
}

/** The area map of a computed `grid-template-areas`, such as `"A A" "B B"`. Null when there is none. */
export function parseAreas(computed: string): string[][] | null {
	const rows = [...computed.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) =>
		(m[1] ?? m[2]).trim().split(/\s+/)
	);
	return rows.length ? rows : null;
}

export type AreaBox = { name: string; row: number; col: number; rows: number; cols: number };

/** The first and last row and column of each named area. `.` is not an area. */
export function areaBoxes(map: string[][]): AreaBox[] {
	const boxes = new Map<string, { r0: number; r1: number; c0: number; c1: number }>();
	map.forEach((row, r) =>
		row.forEach((name, c) => {
			if (name === '.') return;
			const b = boxes.get(name);
			if (!b) boxes.set(name, { r0: r, r1: r, c0: c, c1: c });
			else {
				b.r0 = Math.min(b.r0, r);
				b.r1 = Math.max(b.r1, r);
				b.c0 = Math.min(b.c0, c);
				b.c1 = Math.max(b.c1, c);
			}
		})
	);
	return [...boxes].map(([name, b]) => ({
		name,
		row: b.r0,
		col: b.c0,
		rows: b.r1 - b.r0 + 1,
		cols: b.c1 - b.c0 + 1
	}));
}

/** The start of each track, from the start of the content box. */
export function trackStarts(sizes: number[], gap: number): number[] {
	const out: number[] = [];
	let at = 0;
	for (const s of sizes) {
		out.push(at);
		at += s + gap;
	}
	return out;
}

/** Reads the value of the `--grid-debug` custom property: a CSS string that holds JSON. */
export function parseDebug(raw: string, hostName: string): DebugInfo | null {
	const text = raw.trim();
	if (!text.startsWith('"')) return null;
	try {
		const info = JSON.parse(JSON.parse(text)) as DebugInfo;
		// A nested host inherits the custom property of its parent when it has none of its own.
		return info.v === 2 && info.name === hostName ? info : null;
	} catch {
		return null;
	}
}

/**
 * The debug data of the variant that the grid element selects with `data-grid-variant`. Without
 * the attribute, with "default", or with a name that the layout does not have, the default layout
 * applies. `unknown` is the name when the layout does not have it.
 */
export function selectVariant(
	info: DebugInfo,
	variant: string | null
): { info: DebugInfo; variant: string | null; unknown: string | null } {
	const own = variant !== null ? info.variants?.[variant] : undefined;
	if (own) return { info: { ...info, steps: own.steps }, variant, unknown: null };
	return {
		info,
		variant: null,
		unknown: variant !== null && variant !== 'default' ? variant : null
	};
}

/** The custom properties that the layout sets itself, or that GridConfig sets. They always have a value. */
const OWN = /^--grid-/;

/**
 * The custom properties that the values of the layout use with no fallback, each with the first
 * step that uses it. `var(--a, 8px)` has a fallback, so it is not here. A property that a step sets
 * in its `css` is not here either.
 */
export function usedVariables(info: DebugInfo): Map<string, string> {
	const set = new Set<string>();
	for (const s of info.steps)
		for (const m of (s.css ?? '').matchAll(/(--[\w-]+)\s*:/g)) set.add(m[1]);
	const out = new Map<string, string>();
	for (const s of info.steps) {
		const where = s.variant ? `.${s.variant} in ${stepLabel(s)}` : stepLabel(s);
		const values = [s.cols, s.rows, s.gap, s.padding, s.css];
		for (const value of values)
			for (const m of (value ?? '').matchAll(/var\(\s*(--[\w-]+)\s*\)/g))
				if (!OWN.test(m[1]) && !set.has(m[1]) && !out.has(m[1])) out.set(m[1], where);
	}
	return out;
}

export type Finding = { level: 'error' | 'warning' | 'info'; message: string };

export type DomFacts = {
	hostSize: { w: number; h: number };
	hasGrid: boolean;
	/** The `data-grid-area` of each direct child of the grid. Null when the child has none. */
	children: { label: string; area: string | null }[];
	/** The area names of the layout, when known. */
	known: string[] | null;
	/** The names in the area map that is active now. */
	mapped: string[];
	container: 'size' | 'inline-size' | null;
	warnings: string[];
	/** A `data-grid-variant` that the layout does not have. */
	unknownVariant?: string | null;
	/** The names of the variants of the layout, when known. */
	variants?: string[];
	/** Custom properties that the layout uses and that have no value, each with a step that uses it. */
	missing?: { name: string; where: string }[];
	/** A property of the grid element where the page CSS wins over the layout. */
	overridden?: { property: string; layout: string; page: string }[];
};

/** Problems with the way the page uses the layout. */
export function diagnose(f: DomFacts): Finding[] {
	const out: Finding[] = [];
	if (!f.hasGrid) {
		out.push({
			level: 'error',
			message: 'No element with data-grid-layout is a direct child of the host.'
		});
		return out;
	}
	if (f.container !== 'inline-size' && f.hostSize.h === 0)
		out.push({
			level: 'error',
			message: 'The host has no height. Its parent needs a definite height.'
		});
	if (f.hostSize.w === 0)
		out.push({ level: 'error', message: 'The host has no width. Its parent needs a width.' });

	const known = new Set(f.known ?? f.mapped);
	const used = new Set<string>();
	for (const c of f.children) {
		if (c.area === null)
			out.push({
				level: 'warning',
				message: `${c.label} has no data-grid-area, so the layout does not place it.`
			});
		else {
			used.add(c.area);
			if (!known.has(c.area))
				out.push({
					level: 'warning',
					message: `Area "${c.area}" is not in the layout. Check the name.`
				});
		}
	}
	for (const name of f.mapped)
		if (!used.has(name)) out.push({ level: 'info', message: `No element uses area "${name}".` });
	if (f.unknownVariant)
		out.push({
			level: 'warning',
			message: `The layout has no variant "${f.unknownVariant}", so the default layout applies.${f.variants?.length ? ` Its variants: ${f.variants.join(', ')}.` : ' It has no variants.'}`
		});
	for (const { name, where } of f.missing ?? [])
		out.push({
			level: 'warning',
			message: `${name} has no value here, so the browser ignores the declarations that use it (first in ${where}). Check the name, or give it a fallback: var(${name}, 0px).`
		});
	for (const { property, layout, page } of f.overridden ?? [])
		out.push({
			level: 'info',
			message: `The page CSS sets the ${property} of this grid to ${page}, in place of ${layout} from the layout. A rule outside a cascade layer wins over the layer of the layout. If that is a reset, put it in a layer before the layout.`
		});
	for (const w of f.warnings) out.push({ level: 'warning', message: w });
	return out;
}
