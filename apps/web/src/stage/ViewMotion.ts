import type { ScreenBox } from './globe/atlasMarkers';

/** After a press, a wheel or a key, how long the camera may take to answer. */
const ANSWER_MS = 700;
/** Frames this close belong to one movement: a glide, an eased zoom, an orbit. */
const CHAIN_MS = 300;
/** Stillness that ends a movement; wheel steps and short pauses fall inside it. */
export const REST_MS = 450;
/** A stage that changes size moves its camera on its own account. */
const RESIZE_MS = 700;

/**
 * Tells whether the reader is moving the 3D view. Movement counts from the first
 * frame that answers a press, a wheel or a key on the stage, so arriving at a mountain or
 * resizing does not count, and it lasts until nothing has moved for a moment and no finger
 * is held down.
 */
export class ViewMotion {
	private readonly listeners = new Set<() => void>();
	private readonly held = new Set<number>();
	private moving = false;
	/** Where the globe draws the presented summit's sign, relative to the stage; it has no element to ask. */
	sign: readonly ScreenBox[] = [];
	/** The title's own place, relative to the stage, while the title stands somewhere else. */
	titleHome: ScreenBox | undefined;
	private readerUntil = 0;
	private ignoreUntil = 0;
	private timer: ReturnType<typeof setTimeout> | undefined;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	readonly isMoving = (): boolean => this.moving;

	press(pointer: number): void {
		this.held.add(pointer);
		this.touched();
	}

	release(pointer: number): void {
		if (this.held.delete(pointer)) this.touched();
	}

	/** The reader asked for something that may move the view. */
	touched(): void {
		this.readerUntil = Date.now() + ANSWER_MS;
	}

	resized(): void {
		this.ignoreUntil = Date.now() + RESIZE_MS;
	}

	/** The view is not where it was a frame ago. */
	moved(): void {
		const now = Date.now();
		if (now < this.ignoreUntil || (this.held.size === 0 && now > this.readerUntil)) return;
		this.readerUntil = Math.max(this.readerUntil, now + CHAIN_MS);
		this.wait();
		this.set(true);
	}

	reset(): void {
		clearTimeout(this.timer);
		this.held.clear();
		this.readerUntil = 0;
		this.set(false);
	}

	private wait(): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			if (this.held.size > 0) this.wait();
			else this.set(false);
		}, REST_MS);
	}

	private set(moving: boolean): void {
		if (moving === this.moving) return;
		this.moving = moving;
		for (const listener of [...this.listeners]) listener();
	}
}

/** The page has one stage, whose globe reports here. */
export const viewMotion = new ViewMotion();
