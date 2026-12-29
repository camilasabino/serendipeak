import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REST_MS, ViewMotion } from './ViewMotion';

describe('ViewMotion', () => {
	let motion: ViewMotion;
	beforeEach(() => {
		vi.useFakeTimers();
		motion = new ViewMotion();
	});
	afterEach(() => vi.useRealTimers());

	it('ignores a camera nobody touched', () => {
		motion.moved();
		expect(motion.isMoving()).toBe(false);
	});

	it('ignores a press that moves nothing', () => {
		motion.press(1);
		vi.advanceTimersByTime(50);
		motion.release(1);
		expect(motion.isMoving()).toBe(false);
	});

	it('lasts through a held finger and ends once the view rests', () => {
		motion.press(1);
		motion.moved();
		vi.advanceTimersByTime(REST_MS * 4);
		expect(motion.isMoving()).toBe(true);
		motion.release(1);
		vi.advanceTimersByTime(REST_MS * 2);
		expect(motion.isMoving()).toBe(false);
	});

	it('follows a long glide as one movement', () => {
		const changes = vi.fn();
		motion.subscribe(changes);
		motion.touched();
		for (let frame = 0; frame < 200; frame += 1) {
			motion.moved();
			vi.advanceTimersByTime(16);
		}
		expect(motion.isMoving()).toBe(true);
		vi.advanceTimersByTime(REST_MS);
		expect(motion.isMoving()).toBe(false);
		expect(changes).toHaveBeenCalledTimes(2);
	});

	it('ignores what a resize moves', () => {
		motion.touched();
		motion.resized();
		motion.moved();
		expect(motion.isMoving()).toBe(false);
	});
});
