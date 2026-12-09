import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import type { HitMountain } from '../stage/globe/markerHits';
import { byNameThenSlug } from './atlasSort';

/**
 * The mountains of a choice as the chooser lists them: alphabetically by name, so a reader can
 * find one by scanning rather than by guessing which was nearest the press. The order depends only
 * on the mountains, never on where they were pressed or in what order they were found.
 * O(n log n); n is the handful of markers that merge on screen.
 */
export function inChooserOrder(
	mountains: readonly HitMountain[],
	locale: Locale = DEFAULT_LOCALE
): HitMountain[] {
	return [...mountains].sort(byNameThenSlug(locale));
}
