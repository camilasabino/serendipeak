import type { Map as MapLibreMap } from 'maplibre-gl';

// Read from the stylesheet's tokens so the overlays and the page's chrome share one palette; the
// fallbacks are the same values, for a document that has not loaded it.
const INK_TOKEN = ['--sp-basalt', '#110f0e'] as const;
const PAPER_TOKEN = ['--sp-snow', '#f3eee8'] as const;

export interface OverlayColors {
	ink: string;
	paper: string;
}

export function overlayColors(map: MapLibreMap): OverlayColors {
	return { ink: tokenColor(map, INK_TOKEN), paper: tokenColor(map, PAPER_TOKEN) };
}

function tokenColor(map: MapLibreMap, [name, fallback]: readonly [string, string]): string {
	return getComputedStyle(map.getContainer()).getPropertyValue(name).trim() || fallback;
}
