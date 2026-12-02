import { sameAtlasFocus, type AtlasView as GeographicView } from '../../stage/globe/atlasView';
import type { AtlasCamera } from './atlasMapFraming';

/** What the reader has narrowed the atlas to, as far as where to look is concerned. */
export interface AtlasFraming {
	/** The geographic choices themselves: continent, country and range. */
	scope: string;
	/** The places those choices put in view, as the globe frames them. */
	view: GeographicView;
}

/** The map as it was left, so a visit elsewhere can come back to it. */
export interface AtlasMapState {
	camera: AtlasCamera;
	framing: AtlasFraming;
	/** The camera still rests where the framing put it; false once the reader has moved the map. */
	framed: boolean;
}

/**
 * Whether the camera belongs somewhere new. Places that did not change never move it. An untouched
 * map follows them as the globe does; a map the reader moved is moved again only by a new
 * geographic choice, never by what merely narrows the places inside the same one.
 */
export function reframes(
	current: Pick<AtlasMapState, 'framing' | 'framed'>,
	next: AtlasFraming
): boolean {
	if (sameAtlasFocus(current.framing.view.focus, next.view.focus)) {
		return false;
	}

	return current.framed || current.framing.scope !== next.scope;
}

/** The one thing kept of a map that was closed, in memory only. */
export class AtlasMapMemory {
	private state: AtlasMapState | undefined;

	recall(): AtlasMapState | undefined {
		return this.state;
	}

	remember(state: AtlasMapState): void {
		this.state = state;
	}
}
