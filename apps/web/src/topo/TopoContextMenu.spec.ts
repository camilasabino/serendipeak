import { describe, expect, it, vi } from 'vitest';
import { TopoContextMenu } from './TopoContextMenu';

const OPEN = { place: { latitude: 46.5, longitude: 8.1 }, at: { x: 10, y: 20 } };

describe('TopoContextMenu', () => {
	it('starts closed and announces opening, replacing and closing', () => {
		const menu = new TopoContextMenu();
		const heard = vi.fn();
		menu.subscribe(heard);

		expect(menu.snapshot()).toBeUndefined();
		menu.open(OPEN);
		const next = { ...OPEN, at: { x: 30, y: 40 } };
		menu.open(next);
		menu.close();

		expect(heard).toHaveBeenCalledTimes(3);
		expect(menu.snapshot()).toBeUndefined();
	});

	it('does not announce closing what is not open', () => {
		const menu = new TopoContextMenu();
		const heard = vi.fn();
		menu.subscribe(heard);

		menu.close();

		expect(heard).not.toHaveBeenCalled();
	});

	it('forgets its listeners and its place when disposed', () => {
		const menu = new TopoContextMenu();
		const heard = vi.fn();
		menu.subscribe(heard);
		menu.open(OPEN);

		menu.dispose();
		menu.open(OPEN);

		expect(heard).toHaveBeenCalledTimes(1);
	});
});
