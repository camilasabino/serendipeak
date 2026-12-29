import type { Map as MapLibreMap } from 'maplibre-gl';
import { MAP_LABELS } from '../../mapLabels';

// Read from the stylesheet's tokens so the overlays and the page's chrome share one palette; the
// fallbacks are the same values, for a document that has not loaded it.
const INK_TOKEN = ['--sp-basalt', MAP_LABELS.ink] as const;
const PAPER_TOKEN = ['--sp-snow', MAP_LABELS.paper] as const;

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
