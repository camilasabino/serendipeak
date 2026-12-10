import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Locale } from '../../i18n/locales';
import { TOPO_COPY } from '../topoCopy';

/** The strings MapLibre writes itself, for its `locale` option. */
export function mapLibreStrings(locale: Locale): Record<string, string> {
	const copy = TOPO_COPY[locale];

	return {
		'Map.Title': copy.canvasLabel,
		'CooperativeGesturesHandler.MobileHelpText': copy.twoFingerHint,
		'CooperativeGesturesHandler.WindowsHelpText': copy.ctrlScrollHint,
		'CooperativeGesturesHandler.MacHelpText': copy.commandScrollHint
	};
}

/**
 * MapLibre reads its `locale` option once, so a map that outlives a change of language has the
 * elements it already wrote rewritten in place.
 */
export function rewordMap(
	map: Pick<MapLibreMap, 'getCanvas' | 'getContainer'>,
	locale: Locale
): void {
	map.getCanvas().setAttribute('aria-label', TOPO_COPY[locale].canvasLabel);
	rewordGestureNotice(map.getContainer(), locale);
}

/** The notice over the map that says how to move it; MapLibre draws it anew from its own strings. */
export function rewordGestureNotice(container: ParentNode, locale: Locale): void {
	const copy = TOPO_COPY[locale];
	// The same test MapLibre makes when it chooses which key to name.
	const wheel = navigator.userAgent.includes('Mac') ? copy.commandScrollHint : copy.ctrlScrollHint;

	for (const notice of container.querySelectorAll('.maplibregl-desktop-message')) {
		notice.textContent = wheel;
	}
	for (const notice of container.querySelectorAll('.maplibregl-mobile-message')) {
		notice.textContent = copy.twoFingerHint;
	}
}
