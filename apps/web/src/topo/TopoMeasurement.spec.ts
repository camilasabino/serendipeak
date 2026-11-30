import { describe, expect, it, vi } from 'vitest';
import { TopoMeasurement } from './TopoMeasurement';

const EIGER = { latitude: 46.5775, longitude: 8.0053 };
const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };

describe('TopoMeasurement', () => {
	it('starts inactive and moves through the places, telling its listeners each time', () => {
		const tool = new TopoMeasurement();
		const listener = vi.fn();
		tool.subscribe(listener);

		expect(tool.snapshot()).toEqual({ phase: 'inactive' });
		tool.start();
		tool.place(EIGER);
		tool.place(MATTERHORN);

		expect(tool.snapshot()).toMatchObject({ phase: 'complete', first: EIGER, second: MATTERHORN });
		expect(listener).toHaveBeenCalledTimes(3);
	});

	it('keeps one snapshot until something changes, and says nothing when nothing does', () => {
		const tool = new TopoMeasurement();
		const listener = vi.fn();
		tool.subscribe(listener);
		tool.start();
		const before = tool.snapshot();

		tool.start();
		tool.clear();
		tool.place({ latitude: Number.NaN, longitude: 0 });
		tool.stop();
		tool.stop();

		expect(before).toEqual({ phase: 'first' });
		expect(tool.snapshot()).toEqual({ phase: 'inactive' });
		expect(listener).toHaveBeenCalledTimes(2);
	});

	it('clears to the first place and stays in the mode', () => {
		const tool = new TopoMeasurement();
		tool.start();
		tool.place(EIGER);
		tool.place(MATTERHORN);

		tool.clear();

		expect(tool.snapshot()).toEqual({ phase: 'first' });
	});

	it('drops the places and the result on stop', () => {
		const tool = new TopoMeasurement();
		tool.start();
		tool.place(EIGER);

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
