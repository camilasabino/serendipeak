import { describe, expect, it, vi } from 'vitest';
import type { GroundListener } from '../ground';
import type { CesiumModule } from './CesiumModule';
import { GroundPicker } from './GroundPicker';

const LEFT_CLICK = 2;
const PLACE = { latitude: -32.65, longitude: -70.01 };
// The canvas sits 30 px from the left and 50 px from the top of the window.
const ORIGIN = { left: 30, top: 50 };

type Click = (event: { position: { x: number; y: number } }) => void;

class FakeHandler {
	static live: FakeHandler | undefined;
	private action: Click | undefined;
	private destroyed = false;

	constructor() {
		FakeHandler.live = this;
	}

	setInputAction(action: Click, type: number) {
		expect(type).toBe(LEFT_CLICK);
		this.action = action;
	}

	isDestroyed() {
		return this.destroyed;
	}

	destroy() {
		this.destroyed = true;
		FakeHandler.live = undefined;
	}

	/** What Cesium reports for a press and release that ended where it began. */
	click(x: number, y: number) {
		this.action?.({ position: { x, y } });
	}
}

const CESIUM = {
	ScreenSpaceEventHandler: FakeHandler,
	ScreenSpaceEventType: { LEFT_CLICK }
} as unknown as CesiumModule;

class FakeCanvas extends EventTarget {
	readonly style = { cursor: '' };

	getBoundingClientRect() {
		return ORIGIN;
	}
}

class FakeWindow extends EventTarget {
	readonly listening = new Map<string, number>();

	override addEventListener(type: string, ...rest: [never, never]) {
		this.listening.set(type, (this.listening.get(type) ?? 0) + 1);
		super.addEventListener(type, ...rest);
	}

	override removeEventListener(type: string, ...rest: [never, never]) {
		this.listening.set(type, (this.listening.get(type) ?? 0) - 1);
		super.removeEventListener(type, ...rest);
	}
}

interface PointerInit {
	x?: number;
	y?: number;
	button?: number;
	buttons?: number;
	pointerId?: number;
	pointerType?: string;
	isPrimary?: boolean;
	target?: EventTarget;
}

function setup() {
	const canvas = new FakeCanvas();
	const host = new FakeWindow();
	const placeAt = vi.fn((): typeof PLACE | undefined => PLACE);
	let onViewChange: (() => void) | undefined;
	const unwatch = vi.fn(() => {
		onViewChange = undefined;
	});
	const listener = {
		pick: vi.fn(),
		contextMenu: vi.fn(),
		viewChanged: vi.fn(),
		menuOpen: vi.fn(() => false)
	} satisfies GroundListener;
	const picker = new GroundPicker(
		CESIUM,
		canvas,
		{
			placeAt,
			watchView: (onChange) => {
				onViewChange = onChange;
				return unwatch;
			}
		},
		() => host
	);
	const release = picker.subscribe(listener);
	picker.setPicking(true);

	// The window hears the event with the canvas as its target, as in the capture phase.
	const send = (type: string, { x = 100, y = 100, target = canvas, ...init }: PointerInit = {}) => {
		const event = new Event(type);
		Object.assign(event, {
			clientX: x + ORIGIN.left,
			clientY: y + ORIGIN.top,
			button: 0,
			buttons: 1,
			pointerId: 1,
			pointerType: 'mouse',
			isPrimary: true,
			...init
		});
		Object.defineProperty(event, 'target', { value: target });
		host.dispatchEvent(event);
		return event;
	};
	const click = (x: number, y: number) => FakeHandler.live?.click(x, y);

	return {
		canvas,
		host,
		picker,
		release,
		listener,
		placeAt,
		unwatch,
		send,
		click,
		moveView: () => onViewChange?.()
	};
}

describe('GroundPicker picking', () => {
	it('takes the place under a click, at the point Cesium reports', () => {
		const { send, click, placeAt, listener } = setup();

		send('pointerdown');
		send('pointerup');
		click(100, 100);

		expect(placeAt).toHaveBeenCalledWith({ x: 100, y: 100 });
		expect(listener.pick).toHaveBeenCalledExactlyOnceWith(PLACE);
	});

	it('takes nothing while not picking, and shows a crosshair only while it is', () => {
		const { canvas, picker, send, click, listener } = setup();
		expect(canvas.style.cursor).toBe('crosshair');
		picker.setPicking(false);

		send('pointerdown');
		send('pointerup');
		click(100, 100);

		expect(listener.pick).not.toHaveBeenCalled();
		expect(canvas.style.cursor).toBe('');
	});

	it('takes nothing where the ray meets no terrain', () => {
		const { send, click, placeAt, listener } = setup();
		placeAt.mockReturnValue(undefined);

		send('pointerdown');
		send('pointerup');
		click(100, 100);

		expect(listener.pick).not.toHaveBeenCalled();
	});

	it('takes nothing after a drag that came back to where it began', () => {
		const { send, click, listener } = setup();

		send('pointerdown');
		send('pointermove', { x: 160 });
		send('pointermove');
		send('pointerup');
		click(100, 100);

		expect(listener.pick).not.toHaveBeenCalled();
	});

	it('takes nothing from a gesture a second finger joined, and takes the next tap', () => {
		const { send, click, listener } = setup();
		const finger = { pointerType: 'touch' };

		send('pointerdown', finger);
		send('pointerdown', { ...finger, pointerId: 2, isPrimary: false, x: 200 });
		send('pointerup', { ...finger, pointerId: 2, isPrimary: false, x: 200 });
		send('pointerup', finger);
		click(100, 100);
		expect(listener.pick).not.toHaveBeenCalled();

		send('pointerdown', { ...finger, pointerId: 3 });
		send('pointerup', { ...finger, pointerId: 3 });
		click(100, 100);
		expect(listener.pick).toHaveBeenCalledOnce();
	});

	it('takes nothing from the click that only dismisses an open menu', () => {
		const { send, click, listener } = setup();
		listener.menuOpen.mockReturnValue(true);

		send('pointerdown');
		listener.menuOpen.mockReturnValue(false);
		send('pointerup');
		click(100, 100);

		expect(listener.pick).not.toHaveBeenCalled();
	});
});

describe('GroundPicker context menu', () => {
	const right = { button: 2, buttons: 2 };

	it('opens on the release of a right-click, at its point on the canvas', () => {
		const { send, listener } = setup();

		send('pointerdown', right);
		expect(listener.contextMenu).not.toHaveBeenCalled();
		send('pointerup', { ...right, x: 102, y: 101 });

		expect(listener.contextMenu).toHaveBeenCalledExactlyOnceWith(PLACE, { x: 102, y: 101 });
		expect(listener.pick).not.toHaveBeenCalled();
	});

	it('opens over an already open menu, and without picking being on', () => {
		const { picker, send, listener } = setup();
		picker.setPicking(false);
		listener.menuOpen.mockReturnValue(true);

		send('pointerdown', right);
		send('pointerup', right);

		expect(listener.contextMenu).toHaveBeenCalledOnce();
	});

	it('leaves a right-button drag to the camera, even one the platform announced on press', () => {
		const { send, listener } = setup();

		send('pointerdown', right);
		const announced = send('contextmenu', right);
		send('pointermove', { ...right, y: 140 });
		send('pointerup', { ...right, y: 140 });

		expect(listener.contextMenu).not.toHaveBeenCalled();
		expect(announced.defaultPrevented).toBe(false);
	});

	it('opens for a primary press the platform reports as a menu request', () => {
		const { send, listener } = setup();

		send('pointerdown');
		send('contextmenu');
		send('pointerup');

		expect(listener.contextMenu).toHaveBeenCalledOnce();
	});

	it.each([
		['a long press by touch', { pointerType: 'touch' }],
		['a middle click', { button: 1, buttons: 4 }]
	])('stays closed for %s', (_name, init) => {
		const { send, listener } = setup();

		send('pointerdown', init);
		send('contextmenu', init);
		send('pointerup', init);

		expect(listener.contextMenu).not.toHaveBeenCalled();
	});

	it('stays closed for a chord, an element over the canvas and the sky', () => {
		const { send, placeAt, listener } = setup();

		send('pointerdown', right);
		send('pointermove', { ...right, buttons: 3 });
		send('pointerup', right);
		send('pointerdown', { ...right, target: new EventTarget() });
		send('pointerup', { ...right, target: new EventTarget() });
		placeAt.mockReturnValue(undefined);
		send('pointerdown', right);
		send('pointerup', right);

		expect(listener.contextMenu).not.toHaveBeenCalled();
	});

	it('reports the first change of the view after a right-click, once', () => {
		const { send, listener, unwatch, moveView } = setup();
		send('pointerdown', right);
		send('pointerup', right);

		moveView();
		moveView();

		expect(listener.viewChanged).toHaveBeenCalledOnce();
		expect(unwatch).toHaveBeenCalledOnce();
	});
});

describe('GroundPicker lifecycle', () => {
	it('removes every listener, its handler, watcher and cursor with the subscription', () => {
		const { canvas, host, picker, release, send, unwatch } = setup();
		send('pointerdown', { button: 2, buttons: 2 });
		send('pointerup', { button: 2 });

		picker.release();
		release();

		expect([...host.listening.values()].every((count) => count === 0)).toBe(true);
		expect(FakeHandler.live).toBeUndefined();
		expect(unwatch).toHaveBeenCalledOnce();
		expect(canvas.style.cursor).toBe('');
	});
});
