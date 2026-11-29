import { renderPixelRatio } from '../renderResolution';

export interface ResolutionViewer {
	resolutionScale: number;
	resize(): void;
	isDestroyed(): boolean;
}

export interface ResolutionHost {
	readonly devicePixelRatio: number;
	addEventListener(type: 'resize', listener: () => void): void;
	removeEventListener(type: 'resize', listener: () => void): void;
	matchMedia(query: string): {
		addEventListener(type: 'change', listener: () => void): void;
		removeEventListener(type: 'change', listener: () => void): void;
	};
}

/**
 * Renders the Viewer at the display's density, within `MAX_RENDER_PIXEL_RATIO`. Cesium defaults to
 * drawing at CSS resolution and leaving the browser to stretch the canvas, which blurs everything on
 * it on a high-density display: terrain, and above all the small sprites and text of the markers.
 *
 * The canvas is resized on the spot, so whatever is drawn next reads the new density from it. The
 * display's density changes with browser zoom and when the window moves between screens; each
 * change is applied and then announced, so sprites drawn for the old one can be redrawn. Browsers
 * differ in whether a zoom reaches the resolution query, the window's resize, or both, so both are
 * watched; the density is read afresh each time and a repeat changes nothing.
 */
export class ViewerResolution {
	private readonly listeners = new Set<() => void>();
	private readonly onDensityChange = () => this.follow();
	private watched: ReturnType<ResolutionHost['matchMedia']> | undefined;
	private released = false;

	constructor(
		private readonly viewer: ResolutionViewer,
		private readonly host: ResolutionHost = window
	) {
		this.apply();
		this.watch();
		this.host.addEventListener('resize', this.onDensityChange);
	}

	/** Calls `listener` after the stage's drawing density has changed. */
	listen(listener: () => void): () => void {
		this.listeners.add(listener);

		return () => this.listeners.delete(listener);
	}

	release(): void {
		this.released = true;
		this.host.removeEventListener('resize', this.onDensityChange);
		this.watched?.removeEventListener('change', this.onDensityChange);
		this.watched = undefined;
		this.listeners.clear();
	}

	private apply(): boolean {
		const ratio = renderPixelRatio(this.host.devicePixelRatio);
		if (this.viewer.isDestroyed() || this.viewer.resolutionScale === ratio) {
			return false;
		}

		// With the browser-recommended resolution on, which is Cesium's default, the scale is the
		// pixel ratio itself.
		this.viewer.resolutionScale = ratio;
		this.viewer.resize();

		return true;
	}

	// A resolution query matches one density, so it is armed again for the density that replaced it.
	private watch(): void {
		this.watched?.removeEventListener('change', this.onDensityChange);
		this.watched = this.host.matchMedia(`(resolution: ${this.host.devicePixelRatio}dppx)`);
		this.watched.addEventListener('change', this.onDensityChange);
	}

	private follow(): void {
		if (this.released) {
			return;
		}
		this.watch();
		if (!this.apply()) {
			return;
		}
		for (const listener of [...this.listeners]) {
			listener();
		}
	}
}
