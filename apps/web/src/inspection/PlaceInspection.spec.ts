import { describe, expect, it, vi } from 'vitest';
import { PlaceInspection } from './PlaceInspection';

const ACONCAGUA = { latitude: -32.65321, longitude: -70.01112 };
const TAVEUNI = { latitude: -16.85, longitude: 179.97 };

describe('PlaceInspection', () => {
	it('starts inactive and moves through the places, telling its listeners each time', () => {
		const tool = new PlaceInspection();
		const listener = vi.fn();
		tool.subscribe(listener);

		expect(tool.snapshot()).toEqual({ phase: 'inactive' });
		tool.start();
		tool.select(ACONCAGUA);
		tool.select(TAVEUNI);

		expect(tool.snapshot()).toEqual({ phase: 'selected', place: TAVEUNI });
		expect(listener).toHaveBeenCalledTimes(3);
	});

	it('keeps one snapshot until something changes, and says nothing when nothing does', () => {
		const tool = new PlaceInspection();
		const listener = vi.fn();
		tool.subscribe(listener);
		tool.start();
		const before = tool.snapshot();

		tool.start();
		tool.select({ latitude: Number.NaN, longitude: 0 });
		tool.stop();
		tool.stop();

		expect(before).toEqual({ phase: 'awaiting' });
		expect(listener).toHaveBeenCalledTimes(2);
	});

	it('takes no place before it starts', () => {
		const tool = new PlaceInspection();
		const listener = vi.fn();
		tool.subscribe(listener);

		tool.select(ACONCAGUA);

		expect(tool.snapshot()).toEqual({ phase: 'inactive' });
		expect(listener).not.toHaveBeenCalled();
	});

	it('forgets the place when it stops', () => {
		const tool = new PlaceInspection();
		tool.start();
		tool.select(ACONCAGUA);

		tool.stop();

		expect(tool.snapshot()).toEqual({ phase: 'inactive' });
	});

	it('stops telling a listener that unsubscribed, or once disposed', () => {
		const tool = new PlaceInspection();
		const gone = vi.fn();
		const kept = vi.fn();
		tool.subscribe(gone)();
		tool.subscribe(kept);

		tool.start();
		tool.dispose();
		tool.select(ACONCAGUA);

		expect(gone).not.toHaveBeenCalled();
		expect(kept).toHaveBeenCalledTimes(1);
	});
});
