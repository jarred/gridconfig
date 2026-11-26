/** 1-based line and column positions within the layout source. */
export type Range = {
	start: { line: number; col: number };
	end: { line: number; col: number };
};

/** A problem in a layout file, with the key path (and, when known, the source range) it belongs to. */
export class LayoutError extends Error {
	path: (string | number)[];
	range?: Range;

	constructor(message: string, path: (string | number)[] = [], range?: Range) {
		super(message);
		this.name = 'LayoutError';
		this.path = path;
		this.range = range;
	}
}

/** Adds the name of a variant to an error from the steps of the variant. */
export function inVariant<T>(variant: string, run: () => T): T {
	try {
		return run();
	} catch (e) {
		if (e instanceof LayoutError) {
			e.message = `Variant "${variant}": ${e.message}`;
		}
		throw e;
	}
}
