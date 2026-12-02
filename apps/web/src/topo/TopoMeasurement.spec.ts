import { describe, expect, it, vi } from 'vitest';
import { pathOf } from './measurement';
import { TopoMeasurement } from './TopoMeasurement';

const EIGER = { latitude: 46.5775, longitude: 8.0053 };
const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };
const MONT_BLANC = { latitude: 45.8327, longitude: 6.8652 };

function measuring(...places: (typeof EIGER)[]): TopoMeasurement {
	const tool = new TopoMeasurement();
	tool.start();
	for (const place of places) {
		tool.place(place);
	}

	return tool;
}

describe('TopoMeasurement', () => {
	it('starts inactive and moves through the places, telling its listeners each time', () => {
		const tool = new TopoMeasurement();
		const listener = vi.fn();
		tool.subscribe(listener);

		expect(tool.snapshot()).toEqual({ phase: 'inactive' });
		tool.start();
		tool.place(EIGER);
		tool.place(MATTERHORN);
		tool.place(MONT_BLANC);

		expect(tool.snapshot()).toMatchObject({ phase: 'extending' });
		expect(pathOf(tool.snapshot())!.points).toEqual([EIGER, MATTERHORN, MONT_BLANC]);
		expect(listener).toHaveBeenCalledTimes(4);
	});

	it('does not finish by itself, and keeps taking places after two', () => {
		const tool = measuring(EIGER, MATTERHORN);

		tool.place(MONT_BLANC);

		expect(tool.snapshot().phase).toBe('extending');
	});

	it('keeps one snapshot until something changes, and says nothing when nothing does', () => {
		const tool = new TopoMeasurement();
		const listener = vi.fn();
		tool.subscribe(listener);
		tool.start();
		const before = tool.snapshot();

		tool.start();
		tool.clear();
		tool.undo();
		tool.finish();
		tool.place({ latitude: Number.NaN, longitude: 0 });
		tool.stop();
		tool.stop();

		expect(before).toEqual({ phase: 'first' });
		expect(tool.snapshot()).toEqual({ phase: 'inactive' });
		expect(listener).toHaveBeenCalledTimes(2);
	});

	it('undoes the last place, one at a time, down to waiting for the first', () => {
		const tool = measuring(EIGER, MATTERHORN, MONT_BLANC);
		const listener = vi.fn();
		tool.subscribe(listener);

		tool.undo();
		expect(pathOf(tool.snapshot())!.points).toEqual([EIGER, MATTERHORN]);
		tool.undo();
		tool.undo();
		tool.undo();

		expect(tool.snapshot()).toEqual({ phase: 'first' });
		expect(listener).toHaveBeenCalledTimes(3);
	});

	it('finishes with a leg to keep, and then takes no further place and no undo', () => {
		const tool = measuring(EIGER);
		tool.finish();
		expect(tool.snapshot().phase).toBe('extending');

		tool.place(MATTERHORN);
		tool.finish();
		const finished = tool.snapshot();
		tool.place(MONT_BLANC);
		tool.undo();
		tool.finish();

		expect(finished.phase).toBe('finished');
		expect(tool.snapshot()).toBe(finished);
	});

	it('clears to the first place and stays in the mode, from a finished measurement too', () => {
		const tool = measuring(EIGER, MATTERHORN);
		tool.clear();
		expect(tool.snapshot()).toEqual({ phase: 'first' });

		tool.place(EIGER);
		tool.place(MATTERHORN);
		tool.finish();
		tool.clear();
		tool.place(MONT_BLANC);

		expect(pathOf(tool.snapshot())!.points).toEqual([MONT_BLANC]);
	});

	it('drops the places and the result on stop', () => {
		const tool = measuring(EIGER);

		tool.stop();
		tool.start();

		expect(tool.snapshot()).toEqual({ phase: 'first' });
	});

	it('stops telling a listener that unsubscribed, and every listener once disposed', () => {
		const tool = new TopoMeasurement();
		const gone = vi.fn();
		const kept = vi.fn();
		tool.subscribe(gone)();
		tool.subscribe(kept);

		tool.start();
		tool.dispose();
		tool.stop();

		expect(gone).not.toHaveBeenCalled();
		expect(kept).toHaveBeenCalledTimes(1);
	});
});
