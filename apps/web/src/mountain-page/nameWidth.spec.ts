import { describe, expect, it } from 'vitest';
import { nameEms } from './nameWidth';

describe('nameEms', () => {
	// Measured in Archivo, semi-expanded, at the weight and spacing of the titles.
	it.each([
		['Khan Tengri', 5.88],
		['Kangchenjunga', 7.72],
		['Mount Cameroon', 8.62],
		['Thabana Ntlenyana', 9.63]
	])('gives %s room for its real width, and little more', (name, real) => {
		expect(nameEms(name)).toBeGreaterThanOrEqual(real);
		expect(nameEms(name)).toBeLessThan(real * 1.12);
	});

	it('sets the longest names in two even lines', () => {
		expect(nameEms('Klyuchevskaya Sopka')).toBe(nameEms('Klyuchevskaya'));
		expect(nameEms('Piton de la Fournaise')).toBeLessThan(6);
	});
});
