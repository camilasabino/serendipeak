import { describe, expect, it } from 'vitest';
import { INTEGER_FORMAT, numberFormat } from './format';

describe('Spanish figures', () => {
	it('groups from four digits with a narrow non-breaking space', () => {
		expect(INTEGER_FORMAT.es.format(849)).toBe('849');
		expect(INTEGER_FORMAT.es.format(8849)).toBe('8\u202F849');
		expect(INTEGER_FORMAT.es.format(1234567)).toBe('1\u202F234\u202F567');
	});

	it('writes decimals with a comma', () => {
		expect(numberFormat('es', { maximumFractionDigits: 1 }).format(12.5)).toBe('12,5');
		expect(numberFormat('es', { maximumFractionDigits: 1 }).format(1250.5)).toBe('1\u202F250,5');
	});

	it('leaves English figures as they were', () => {
		expect(INTEGER_FORMAT.en.format(8849)).toBe('8,849');
		expect(numberFormat('en', { maximumFractionDigits: 1 }).format(12.5)).toBe('12.5');
	});
});
