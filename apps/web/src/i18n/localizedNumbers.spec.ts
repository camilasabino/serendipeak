import { describe, expect, it } from 'vitest';
import { formatElevation } from '../formatElevation';
import { formatTerrainElevation } from '../inspection/inspectionFormat';
import { describeDistance } from '../nearby/formatDistance';
import { describeMeasuredDistance } from '../topo/measurementFormat';
import { wordScaleFigure } from '../topo/topoScale';

const NNBSP = ' ';

// The figures every cartographic surface writes, as a reader of each language sees them.
describe('elevations', () => {
	it.each([
		[-418, '-418 m', '-418 m'],
		[0, '0 m', '0 m'],
		[8, '8 m', '8 m'],
		[999, '999 m', '999 m'],
		[1000, `1${NNBSP}000 m`, '1,000 m'],
		[6961, `6${NNBSP}961 m`, '6,961 m'],
		[12345, `12${NNBSP}345 m`, '12,345 m']
	])('%i m reads %j in Spanish and %j in English', (meters, spanish, english) => {
		expect(formatElevation(meters, 'metric', 'es')).toBe(spanish);
		expect(formatElevation(meters, 'metric', 'en')).toBe(english);
	});

	it('never shows imperial units to a Spanish reader of a metric page', () => {
		expect(formatElevation(6961, 'metric', 'es')).not.toMatch(/ft|pies/);
	});
});

describe('terrain height under a point', () => {
	it.each([
		[-418, '-420 m', 'menos 420 metros'],
		[-2, '0 m', '0 metros'],
		[0, '0 m', '0 metros'],
		[2990, `2${NNBSP}990 m`, `2${NNBSP}990 metros`],
		[8848.86, `8${NNBSP}850 m`, `8${NNBSP}850 metros`]
	])('%d m is %j, spoken %j, in Spanish', (meters, text, spoken) => {
		expect(formatTerrainElevation(meters, 'metric', 'es')).toEqual({ text, spoken });
	});

	it('keeps the English figure and wording', () => {
		expect(formatTerrainElevation(8848.86, 'metric', 'en')).toEqual({
			text: '8,850 m',
			spoken: '8,850 meters'
		});
		expect(formatTerrainElevation(-418, 'metric', 'en').spoken).toBe('minus 420 meters');
	});
});

describe('measured distances', () => {
	it.each([
		[0.0004, '<1', 'm', 'menos de 1 metro'],
		[0.05, '50', 'm', '50 metros'],
		[0.85, '850', 'm', '850 metros'],
		[1, '1,00', 'km', '1,00 kilómetros'],
		[12.345, '12,3', 'km', '12,3 kilómetros'],
		[1234.5, `1${NNBSP}235`, 'km', `1${NNBSP}235 kilómetros`]
	])('%d km is written with a decimal comma in Spanish', (kilometers, value, unit, spoken) => {
		expect(describeMeasuredDistance(kilometers, 'metric', 'es')).toEqual({ value, unit, spoken });
	});

	it('keeps the decimal point in English', () => {
		expect(describeMeasuredDistance(12.345, 'metric', 'en')).toMatchObject({
			value: '12.3',
			unit: 'km'
		});
		expect(describeMeasuredDistance(1234.5, 'metric', 'en').value).toBe('1,235');
	});
});

describe('nearby distances and the scale bar', () => {
	it('groups a long distance with the narrow space', () => {
		expect(describeDistance(12000, 'metric', 'es').value).toBe(`12${NNBSP}000`);
		expect(describeDistance(12000, 'metric', 'en').value).toBe('12,000');
	});

	it.each([
		['0.5 km', '0,5 km'],
		['2.5 km', '2,5 km'],
		['2 km', '2 km'],
		['1000 m', `1${NNBSP}000 m`]
	])('words the scale %j as %j in Spanish', (written, worded) => {
		expect(wordScaleFigure(written, 'es')).toBe(worded);
		expect(wordScaleFigure(written, 'en')).toBe(written);
	});
});
