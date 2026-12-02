import type { Coordinates } from '../../api/contract';
import type { ScreenPoint } from './atlasMarkers';

/**
 * What the reader's pointer asks of the ground the globe draws. Places are where the pointer's ray
 * meets the rendered terrain; a press on the sky, or on terrain not yet drawn, is not reported.
 */
export interface GroundListener {
	/** A deliberate click or tap, heard only while picking. A drag or a pinch is never one. */
	pick(place: Coordinates): void;
	/** A deliberate right-click, at its point on the stage. A right-button drag stays the camera's. */
	contextMenu(place: Coordinates, at: ScreenPoint): void;
	/** The camera moved or the stage changed size since the last right-click reported. */
	viewChanged(): void;
	/** Whether a context menu is open, so that the click which dismisses it takes no place. */
	menuOpen(): boolean;
}

/** Diagnostic reading of the mark, for the browser suite. */
export interface GroundMarkReading extends Coordinates {
	window: ScreenPoint | undefined;
}

export type ExposeGroundMark = (read: () => GroundMarkReading | undefined) => () => void;

/** The globe as the ground a reader can inspect. */
export interface Ground {
	/** A new subscription replaces the previous one; ending it removes every handler. */
	subscribeGround(listener: GroundListener): () => void;
	/** Whether a click or tap takes a place. The camera keeps every gesture either way. */
	setGroundPicking(picking: boolean): void;
	/** The place at the middle of the view; undefined where the middle shows no terrain. */
	groundAtViewCenter(): Coordinates | undefined;
	/** Marks a place on the terrain, replacing the one before; `undefined` takes the mark away. */
	showGroundMark(place: Coordinates | undefined): void;
}
