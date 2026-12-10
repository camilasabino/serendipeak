import { describe, expect, it } from 'vitest';
import { describeMeasuredDistance } from './measurementFormat';

const metric = (km: number) => describeMeasuredDistance(km, 'metric');
const imperial = (km: number) => describeMeasuredDistance(km, 'imperial');

describe('describeMeasuredDistance in metric', () => {
	it.each([
		[0.0004, '<1', 'm', 'less than 1 meter'],
		[0.001, '1', 'm', '1 meter'],
		[0.0123, '12', 'm', '12 meters'],
		[0.4567, '460', 'm', '460 meters'],
		[0.9996, '1.00', 'km', '1.00 kilometers'],
		[2.3456, '2.35', 'km', '2.35 kilometers'],
		[12.345, '12.3', 'km', '12.3 kilometers'],
		[9.996, '10.0', 'km', '10.0 kilometers'],
		[123.4, '123', 'km', '123 kilometers'],
		[1234.5, '1,235', 'km', '1,235 kilometers'],
		[20015.1, '20,015', 'km', '20,015 kilometers']
	])('words %f km as %s %s', (km, value, unit, spoken) => {
		expect(metric(km)).toEqual({ value, unit, spoken });
	});

	it('words a zero distance as less than a meter, never as "0"', () => {
		expect(metric(0)).toEqual({ value: '<1', unit: 'm', spoken: 'less than 1 meter' });
	});
});

describe('describeMeasuredDistance in imperial', () => {
	it.each([
		[0.0001, '<1', 'ft', 'less than 1 foot'],
		[0.0003, '1', 'ft', '1 foot'],
		[0.1, '330', 'ft', '330 feet'],
		[0.3, '980', 'ft', '980 feet'],
		[0.31, '0.19', 'mi', '0.19 miles'],
		[5, '3.11', 'mi', '3.11 miles'],
		[16.09344, '10.0', 'mi', '10.0 miles'],
		[160.9344, '100', 'mi', '100 miles'],
		[1609.344, '1,000', 'mi', '1,000 miles']
	])('words %f km as %s %s', (km, value, unit, spoken) => {
		expect(imperial(km)).toEqual({ value, unit, spoken });
	});

	it('words a zero distance as less than a foot', () => {
		expect(imperial(0)).toEqual({ value: '<1', unit: 'ft', spoken: 'less than 1 foot' });
	});
});

describe('describeMeasuredDistance across units', () => {
	it('words one distance both ways without changing it', () => {
		const km = 8.04672;

		expect(metric(km).value).toBe('8.05');
		expect(imperial(km).value).toBe('5.00');
		expect(metric(km)).toEqual(metric(km));
	});
});

describe('describeMeasuredDistance in Spanish', () => {
	it.each([
		[0.001, 'metric', '1', 'm', '1 metro'],
		[12.345, 'metric', '12,3', 'km', '12,3 kilómetros'],
		[1234.5, 'metric', '1\u202f235', 'km', '1\u202f235 kilómetros'],
		[5, 'imperial', '3,11', 'mi', '3,11 millas'],
		[0.1, 'imperial', '330', 'ft', '330 pies']
	] as const)('words %f km in %s units as %s %s', (km, system, value, unit, spoken) => {
		expect(describeMeasuredDistance(km, system, 'es')).toEqual({ value, unit, spoken });
	});
});
