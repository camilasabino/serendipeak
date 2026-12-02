import type { ScreenSpaceEventHandler } from 'cesium';
import type { Coordinates } from '../../../api/contract';
import type { ScreenPoint } from '../atlasMarkers';
import type { GroundListener } from '../ground';
import type { CesiumModule } from './CesiumModule';

// Further than a click wanders, and the same tolerance Cesium gives its own clicks.
const DRAG_TOLERANCE_PX = 5;
const PRIMARY_BUTTON = 0;
const SECONDARY_BUTTON = 2;
const OPTIONS = { capture: true, passive: true } as const;

/** What the picker needs of the view behind the canvas. */
export interface PickableGround {
	placeAt(point: ScreenPoint): Coordinates | undefined;
	/** Hears every change of the camera or the canvas size from now on. */
	watchView(onChange: () => void): () => void;
}

export interface PickerCanvas {
	readonly style: { cursor: string };
	getBoundingClientRect(): { left: number; top: number };
}

interface Press {
	pointerId: number;
	x: number;
	y: number;
	touch: boolean;
	/** A right-button press, or one the platform reports as a request for a context menu. */
	secondary: boolean;
	/** It dragged, or another pointer or button joined it: never a click again. */
	spoiled: boolean;
	/** It began while a context menu was open, and only dismisses it. */
	dismissing: boolean;
}

/**
 * Turns presses on the canvas into places on the ground, without taking any gesture from the camera:
 * nothing here prevents or stops an event.
 *
 * Cesium's own click event decides what is a click or a tap while picking, as for the atlas markers.
 * It compares only where a press began and ended, so the press is also followed in between: one that
 * wandered and came back, or that a second finger joined, takes nothing.
 *
 * A right-click is decided on release, not on the `contextmenu` event: some platforms raise that as
 * the button goes down, before it can be told from the right-button drag that zooms the camera. The
 * event is only used to learn that a primary press was a request for the menu (Ctrl and click on
 * macOS). Touch never opens it.
 *
 * The listeners sit on the window in the capture phase, ahead of the menu's own dismissal and of
 * Cesium's handlers, so a press is understood before either reacts to it.
 */
export class GroundPicker {
	private handler: ScreenSpaceEventHandler | undefined;
	private listener: GroundListener | undefined;
	private press: Press | undefined;
	private readonly down = new Set<number>();
	private unwatch: (() => void) | undefined;
	private picking = false;
	private released = false;

	constructor(
		private readonly cesium: CesiumModule,
		private readonly canvas: PickerCanvas & EventTarget,
		private readonly ground: PickableGround,
		private readonly host: () => EventTarget = () => window
	) {}

	subscribe(listener: GroundListener): () => void {
		if (this.released) {
			return () => {};
		}
		this.listener = listener;
		this.attach();

		return () => {
			if (this.listener === listener) {
				this.listener = undefined;
				this.detach();
			}
		};
	}

	setPicking(picking: boolean): void {
		if (this.released || picking === this.picking) {
			return;
		}
		this.picking = picking;
		// Written only on a change, so the atlas picker's pointer cursor is never clobbered.
		this.canvas.style.cursor = picking ? 'crosshair' : '';
	}

	/** Idempotent. */
	release(): void {
		if (this.released) {
			return;
		}
		this.setPicking(false);
		this.released = true;
		this.listener = undefined;
		this.detach();
	}

	private attach(): void {
		if (this.handler) {
			return;
		}
		const { ScreenSpaceEventHandler, ScreenSpaceEventType } = this.cesium;
		const handler = new ScreenSpaceEventHandler(this.canvas as unknown as HTMLCanvasElement);
		handler.setInputAction(
			({ position }: ScreenSpaceEventHandler.PositionedEvent) => this.click(position),
			ScreenSpaceEventType.LEFT_CLICK
		);
		this.handler = handler;
		const host = this.host();
		host.addEventListener('pointerdown', this.onPointerDown, OPTIONS);
		host.addEventListener('pointermove', this.onPointerMove, OPTIONS);
		host.addEventListener('pointerup', this.onPointerUp, OPTIONS);
		host.addEventListener('pointercancel', this.onPointerCancel, OPTIONS);
		host.addEventListener('contextmenu', this.onContextMenu, OPTIONS);
	}

	private detach(): void {
		const handler = this.handler;
		if (!handler) {
			return;
		}
		this.handler = undefined;
		const host = this.host();
		host.removeEventListener('pointerdown', this.onPointerDown, OPTIONS);
		host.removeEventListener('pointermove', this.onPointerMove, OPTIONS);
		host.removeEventListener('pointerup', this.onPointerUp, OPTIONS);
		host.removeEventListener('pointercancel', this.onPointerCancel, OPTIONS);
		host.removeEventListener('contextmenu', this.onContextMenu, OPTIONS);
		this.press = undefined;
		this.down.clear();
		this.stopWatching();
		if (!handler.isDestroyed()) {
			handler.destroy();
		}
	}

	private click(position: ScreenPoint): void {
		if (!this.picking || !this.listener || this.press?.spoiled || this.press?.dismissing) {
			return;
		}
		const place = this.ground.placeAt(position);
		if (place) {
			this.listener.pick(place);
		}
	}

	// Arrow properties: attached and detached as the same listeners. The press outlives its release,
	// since Cesium reports the click afterwards; the next press replaces it.
	private readonly onPointerDown = (raw: Event): void => {
		const event = raw as PointerEvent;
		if (event.target !== this.canvas) {
			return;
		}
		// A primary pointer starts a new gesture, even where an earlier release went unheard.
		if (event.isPrimary) {
			this.down.clear();
		}
		if (this.down.size > 0 && this.press) {
			this.press.spoiled = true;
		} else {
			this.press = {
				pointerId: event.pointerId,
				x: event.clientX,
				y: event.clientY,
				touch: event.pointerType === 'touch',
				secondary: event.button === SECONDARY_BUTTON,
				spoiled: event.button !== PRIMARY_BUTTON && event.button !== SECONDARY_BUTTON,
				dismissing: this.listener?.menuOpen() ?? false
			};
		}
		this.down.add(event.pointerId);
	};

	private readonly onPointerMove = (raw: Event): void => {
		const event = raw as PointerEvent;
		const press = this.press;
		if (!press || !this.down.has(event.pointerId) || event.pointerId !== press.pointerId) {
			return;
		}
		// A second button pressed during the first arrives as a move, with both in `buttons`.
		const chord = (event.buttons & (event.buttons - 1)) !== 0;
		if (chord || wandered(press, event)) {
			press.spoiled = true;
		}
	};

	private readonly onPointerUp = (raw: Event): void => {
		const event = raw as PointerEvent;
		const wasDown = this.down.delete(event.pointerId);
		const press = this.press;
		if (!wasDown || !press || event.pointerId !== press.pointerId) {
			return;
		}
		if (wandered(press, event)) {
			press.spoiled = true;
		}
		if (press.secondary && !press.spoiled && !press.touch) {
			this.openContextMenu(event);
		}
	};

	private readonly onPointerCancel = (raw: Event): void => {
		const event = raw as PointerEvent;
		this.down.delete(event.pointerId);
		if (this.press?.pointerId === event.pointerId) {
			this.press.spoiled = true;
		}
	};

	private readonly onContextMenu = (event: Event): void => {
		if (event.target === this.canvas && this.press && this.down.has(this.press.pointerId)) {
			this.press.secondary = true;
		}
	};

	private openContextMenu({ clientX, clientY }: PointerEvent): void {
		const listener = this.listener;
		const origin = this.canvas.getBoundingClientRect();
		const at = { x: clientX - origin.left, y: clientY - origin.top };
		const place = listener && this.ground.placeAt(at);
		if (!listener || !place) {
			return;
		}
		this.stopWatching();
		this.unwatch = this.ground.watchView(() => {
			this.stopWatching();
			this.listener?.viewChanged();
		});
		listener.contextMenu(place, at);
	}

	private stopWatching(): void {
		const unwatch = this.unwatch;
		this.unwatch = undefined;
		unwatch?.();
	}
}

function wandered(press: Press, event: PointerEvent): boolean {
	return Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_TOLERANCE_PX;
}
