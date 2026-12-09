import type { MountainIndexEntry } from '../api/contract';
import { NAME_COLLATOR } from '../i18n/format';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';

export type AtlasSort = 'name' | 'elevation-desc' | 'elevation-asc';

export const DEFAULT_ATLAS_SORT: AtlasSort = 'name';
export const ATLAS_SORTS: readonly AtlasSort[] = ['name', 'elevation-desc', 'elevation-asc'];

/** A comparator of names as the language files them. */
export function byName(locale: Locale) {
	return (a: { name: string }, b: { name: string }): number =>
		NAME_COLLATOR[locale].compare(a.name, b.name);
}

/** Name, then slug, so the order never depends on the order the index was served in. */
export function byNameThenSlug(locale: Locale) {
	const names = byName(locale);

	return (a: { name: string; slug: string }, b: { name: string; slug: string }): number =>
		names(a, b) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
}

function compareBy(sort: AtlasSort, locale: Locale) {
	const names = byNameThenSlug(locale);

	switch (sort) {
		case 'name':
			return names;
		case 'elevation-desc':
			return (a: MountainIndexEntry, b: MountainIndexEntry) =>
				b.elevationMeters - a.elevationMeters || names(a, b);
		case 'elevation-asc':
			return (a: MountainIndexEntry, b: MountainIndexEntry) =>
				a.elevationMeters - b.elevationMeters || names(a, b);
	}
}

/** A new array, ordered across the whole of it. O(n log n) for n mountains. */
export function sortMountains(
	mountains: readonly MountainIndexEntry[],
	sort: AtlasSort,
	locale: Locale = DEFAULT_LOCALE
): MountainIndexEntry[] {
	return [...mountains].sort(compareBy(sort, locale));
}
