import { describe, expect, it } from 'vitest';
import { clampMenuPosition } from './contextMenuPlacement';

const MENU = { width: 180, height: 80 };
const STAGE = { width: 800, height: 500 };

describe('clampMenuPosition', () => {
	it('opens at the pointer where the menu fits', () => {
		expect(clampMenuPosition({ x: 300, y: 200 }, MENU, STAGE, 8)).toEqual({ x: 300, y: 200 });
	});

	it('pulls the menu in from the right and bottom edges', () => {
		expect(clampMenuPosition({ x: 790, y: 495 }, MENU, STAGE, 8)).toEqual({ x: 612, y: 412 });
	});

	it('keeps the margin from the top and left edges', () => {
		expect(clampMenuPosition({ x: 0, y: 2 }, MENU, STAGE, 8)).toEqual({ x: 8, y: 8 });
	});

	it('keeps the top left of a stage too small to hold it', () => {
		expect(clampMenuPosition({ x: 50, y: 50 }, MENU, { width: 100, height: 60 }, 8)).toEqual({
			x: 8,
			y: 8
		});
	});
});
