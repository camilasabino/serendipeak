/** What a view is judged by, read from the renderer. */
export interface DrawingMap {
	/** Without its style the renderer knows neither what it needs nor what it has. */
	styleArrived(): boolean;
	/** Every source and image the view asks for has arrived or failed. */
	everythingSettled(): boolean;
	/** The essential cartography the view asks for has arrived or failed. */
	essentialsSettled(): boolean;
	/** Some request for essential cartography has failed on this map. */
	essentialsFailed(): boolean;
	/** Essential cartography is painted over enough of the view for it to be read as a map. */
	baseMapPainted(): boolean;
	/** Off screen, where no frame is drawn. */
	hidden(): boolean;
	/** Hears every frame drawn from now on; returns the way to stop. */
	onFrame(listener: () => void): () => void;
	/** Asks for a frame even if nothing changed. */
	requestFrame(): void;
}

export interface ViewOutcome {
	/** There is a map to show, complete or still short of optional layers. */
	onDrawn(): void;
	/** There is no readable base map to show. */
	onUnavailable(): void;
}

/** How long the optional layers, remote terrain above all, may hold back an otherwise drawn map. */
export const OPTIONAL_LAYERS_GRACE_MS = 4_000;
/** The longest a view is waited for, its style included. */
export const VIEW_DEADLINE_MS = 12_000;

/**
 * Decides when the view a map was asked for is worth showing, or that it never will be. Both limits
 * run from the one moment the view was asked for, so waiting for the style spends the same budget as
 * waiting for its tiles.
 *
 * - Everything settled, nothing essential failed: drawn, at once.
 * - Essentials arrived, optional layers pending: drawn once the grace is over.
 * - An essential failed: drawn if enough of the base map was painted all the same, else unavailable.
 * - Deadline: drawn if the base map can be read, else unavailable. A view never given a frame is
 *   unavailable too, except off screen, where no frame is due and the wait starts again.
 *
 * Frames are what it judges by, so what it reads is about the view in force and has been painted:
 * right after a camera move the renderer still answers for the tiles of the place it left.
 */
export class ViewReadiness {
	private release: (() => void) | undefined;

	constructor(
		private readonly map: DrawingMap,
		private readonly outcome: ViewOutcome
	) {}

	/** Waits for the view asked for now, dropping any wait for an earlier one. */
	watch(): void {
		this.cancel();
		let graceOver = false;
		let framed = false;
		const stopListening = this.map.onFrame(() => {
			framed = true;
			if (!this.map.essentialsSettled() || !(this.map.everythingSettled() || graceOver)) {
				return;
			}
			this.conclude(!this.map.essentialsFailed() || this.map.baseMapPainted());
		});
		const grace = setTimeout(() => {
			graceOver = true;
			this.map.requestFrame();
		}, OPTIONAL_LAYERS_GRACE_MS);
		const expire = () => {
			if (this.map.hidden()) {
				deadline = setTimeout(expire, VIEW_DEADLINE_MS);
				return;
			}
			const arrived = this.map.essentialsSettled() && !this.map.essentialsFailed();
			this.conclude(framed && (arrived || this.map.baseMapPainted()));
		};
		let deadline = setTimeout(expire, VIEW_DEADLINE_MS);
		this.release = () => {
			stopListening();
			clearTimeout(grace);
			clearTimeout(deadline);
		};
		this.map.requestFrame();
	}

	/**
	 * The camera was sent to another place. Before the style is in, the wait already running covers
	 * it: starting over would let a style that never arrives be waited for again and again.
	 */
	moved(): void {
		if (this.map.styleArrived()) {
			this.watch();
		}
	}

	cancel(): void {
		this.release?.();
		this.release = undefined;
	}

	private conclude(readable: boolean): void {
		this.cancel();
		if (readable) {
			this.outcome.onDrawn();
		} else {
			this.outcome.onUnavailable();
		}
	}
}
