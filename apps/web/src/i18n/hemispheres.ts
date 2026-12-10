import type { Catalog } from './catalog';

/** The letters after a coordinate's degrees. The figures themselves are written the same everywhere. */
export const HEMISPHERE_LETTERS: Catalog<
	Readonly<Record<'north' | 'south' | 'east' | 'west', string>>
> = {
	en: { north: 'N', south: 'S', east: 'E', west: 'W' },
	es: { north: 'N', south: 'S', east: 'E', west: 'O' }
};
