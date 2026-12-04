import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	OPTIONAL_LAYERS_GRACE_MS,
	VIEW_DEADLINE_MS,
	ViewReadiness,
	type DrawingMap
} from './ViewReadiness';

/** A renderer whose arrivals and frames are the test's to choose; its style is in, nothing else. */
class FakeMap implements DrawingMap {
	style = true;
	everything = false;
	essentials = false;
	failed = false;
	painted = false;
	offScreen = false;
	requested = 0;
	paintQueries = 0;
	private readonly listeners = new Set<() => void>();

	styleArrived(): boolean {
		return this.style;
	}

	everythingSettled(): boolean {
		return this.everything;
	}

	essentialsSettled(): boolean {
		return this.essentials;
	}

	essentialsFailed(): boolean {
		return this.failed;
	}

	baseMapPainted(): boolean {
		this.paintQueries += 1;
		return this.painted;
	}

	hidden(): boolean {
		return this.offScreen;
	}

	onFrame(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	requestFrame(): void {
		this.requested += 1;
	}

	frame(): void {
		for (const listener of [...this.listeners]) listener();
	}

	arrive(): void {
		this.everything = true;
		this.essentials = true;
		this.painted = true;
	}

	get listening(): number {
		return this.listeners.size;
	}
}

function watching(map = new FakeMap()) {
	const onDrawn = vi.fn();
	const onUnavailable = vi.fn();
	const readiness = new ViewReadiness(map, { onDrawn, onUnavailable });
	readiness.watch();

	return { map, onDrawn, onUnavailable, readiness };
}

function expectNothingLeft(map: FakeMap): void {
	expect(map.listening).toBe(0);
	expect(vi.getTimerCount()).toBe(0);
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('ViewReadiness with everything arriving', () => {
	it('asks for a frame and judges nothing before one is drawn', () => {
		const { map, onDrawn } = watching();
		map.arrive();

		expect(map.requested).toBe(1);
		expect(onDrawn).not.toHaveBeenCalled();
	});

	it('reports a view already cached at its first frame, once, with no wait', () => {
		const { map, onDrawn, onUnavailable } = watching();
		map.arrive();

		map.frame();
		map.frame();

		expect(onDrawn).toHaveBeenCalledOnce();
		expectNothingLeft(map);
		vi.advanceTimersByTime(VIEW_DEADLINE_MS);
		expect(onDrawn).toHaveBeenCalledOnce();
		expect(onUnavailable).not.toHaveBeenCalled();
	});

	it('trusts what arrived without failure, painted or not, without reading the frame', () => {
		const { map, onDrawn } = watching();
		map.arrive();
		map.painted = false;

		map.frame();

		expect(onDrawn).toHaveBeenCalledOnce();
		expect(map.paintQueries).toBe(0);
	});
});

describe('ViewReadiness with optional layers pending', () => {
	it('gives them a grace before settling for the essentials', () => {
		const { map, onDrawn } = watching();
		map.essentials = true;

		map.frame();
		vi.advanceTimersByTime(OPTIONAL_LAYERS_GRACE_MS - 1);
		map.frame();
		expect(onDrawn).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		map.frame();

		expect(onDrawn).toHaveBeenCalledOnce();
		expectNothingLeft(map);
	});

	it('keeps waiting past the grace while an essential is missing', () => {
		const { map, onDrawn, onUnavailable } = watching();

		vi.advanceTimersByTime(OPTIONAL_LAYERS_GRACE_MS);
		map.frame();
		expect(onDrawn).not.toHaveBeenCalled();
		expect(onUnavailable).not.toHaveBeenCalled();

		map.essentials = true;
		map.frame();

		expect(onDrawn).toHaveBeenCalledOnce();
	});
});

describe('ViewReadiness with an essential failure', () => {
	it('gives up as soon as nothing else is coming and no base map was painted', () => {
		const { map, onDrawn, onUnavailable } = watching();
		map.everything = true;
		map.essentials = true;
		map.failed = true;

		map.frame();

		expect(onUnavailable).toHaveBeenCalledOnce();
		expect(onDrawn).not.toHaveBeenCalled();
		expectNothingLeft(map);
	});

	it('shows a base map painted well enough despite it', () => {
		const { map, onDrawn, onUnavailable } = watching();
		map.arrive();
		map.failed = true;

		map.frame();

		expect(onDrawn).toHaveBeenCalledOnce();
		expect(onUnavailable).not.toHaveBeenCalled();
	});

	it('does not wait for optional layers beyond the grace to give up', () => {
		const { map, onUnavailable } = watching();
		map.essentials = true;
		map.failed = true;

		map.frame();
		expect(onUnavailable).not.toHaveBeenCalled();
		vi.advanceTimersByTime(OPTIONAL_LAYERS_GRACE_MS);
		map.frame();

		expect(onUnavailable).toHaveBeenCalledOnce();
	});
});

describe('ViewReadiness at the deadline', () => {
	it('is unavailable without usable cartography, needing no further frame', () => {
		const { map, onDrawn, onUnavailable } = watching();
		map.frame();

		vi.advanceTimersByTime(VIEW_DEADLINE_MS - 1);
		expect(onUnavailable).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);

		expect(onUnavailable).toHaveBeenCalledOnce();
		expect(onDrawn).not.toHaveBeenCalled();
		expectNothingLeft(map);
	});

	it('shows a base map painted well enough while some of it is still on its way', () => {
		const { map, onDrawn, onUnavailable } = watching();
		map.painted = true;
		map.frame();

		vi.advanceTimersByTime(VIEW_DEADLINE_MS);

		expect(onDrawn).toHaveBeenCalledOnce();
		expect(onUnavailable).not.toHaveBeenCalled();
	});

	it('gives up on a style that never arrives', () => {
		const map = new FakeMap();
		map.style = false;
		const { onUnavailable } = watching(map);
		map.frame();

		vi.advanceTimersByTime(VIEW_DEADLINE_MS);

		expect(onUnavailable).toHaveBeenCalledOnce();
		expectNothingLeft(map);
	});

	it('gives up on a view never given a frame, whatever has arrived', () => {
		const { map, onDrawn, onUnavailable } = watching();
		map.arrive();

		vi.advanceTimersByTime(VIEW_DEADLINE_MS);

		expect(onUnavailable).toHaveBeenCalledOnce();
		expect(onDrawn).not.toHaveBeenCalled();
	});

	it('starts the wait again off screen, where no frame is due', () => {
		const { map, onDrawn, onUnavailable } = watching();
		map.offScreen = true;

		vi.advanceTimersByTime(VIEW_DEADLINE_MS * 3);
		expect(onUnavailable).not.toHaveBeenCalled();

		map.offScreen = false;
		map.arrive();
		map.frame();

		expect(onDrawn).toHaveBeenCalledOnce();
		expectNothingLeft(map);
	});
});

describe('ViewReadiness when the camera is sent elsewhere', () => {
	it('starts over for a new view, owing nothing to the earlier wait', () => {
		const { map, onDrawn, onUnavailable, readiness } = watching();
		map.essentials = true;
		vi.advanceTimersByTime(OPTIONAL_LAYERS_GRACE_MS - 1);

		readiness.moved();
		vi.advanceTimersByTime(1);
		map.frame();
		vi.advanceTimersByTime(VIEW_DEADLINE_MS - OPTIONAL_LAYERS_GRACE_MS);

		expect(onUnavailable).not.toHaveBeenCalled();
		expect(onDrawn).not.toHaveBeenCalled();
		expect(map.listening).toBe(1);
	});

	it('keeps the one deadline while the style is still on its way', () => {
		const map = new FakeMap();
		map.style = false;
		const { onUnavailable, readiness } = watching(map);
		vi.advanceTimersByTime(VIEW_DEADLINE_MS - 1);

		readiness.moved();
		readiness.moved();
		vi.advanceTimersByTime(1);

		expect(onUnavailable).toHaveBeenCalledOnce();
		expectNothingLeft(map);
	});

	it('is silent once cancelled, leaving no timer or listener behind', () => {
		const { map, onDrawn, onUnavailable, readiness } = watching();
		readiness.moved();

		readiness.cancel();
		map.arrive();
		map.frame();
		vi.advanceTimersByTime(VIEW_DEADLINE_MS);

		expect(onDrawn).not.toHaveBeenCalled();
		expect(onUnavailable).not.toHaveBeenCalled();
		expectNothingLeft(map);
	});
});
