import { describe, expect, it } from 'vitest';
import { formatCoordinates, formatTerrainElevation } from './inspectionFormat';

describe('formatCoordinates', () => {
	it('writes signed decimal degrees to five places, latitude first', () => {
		expect(formatCoordinates({ latitude: -32.65321, longitude: -70.01112 })).toMatchObject({
			latitude: '-32.65321',
			longitude: '-70.01112',
			copy: '-32.65321, -70.01112'
		});
	});

	it('rounds the words and not the place, to the nearest fifth decimal', () => {
		const place = { latitude: 46.577512345, longitude: 8.005349999 };

		expect(formatCoordinates(place)).toMatchObject({ latitude: '46.57751', longitude: '8.00535' });
		expect(place).toEqual({ latitude: 46.577512345, longitude: 8.005349999 });
	});

	it('pads a short figure to five places', () => {
		expect(formatCoordinates({ latitude: 45, longitude: 7.5 }).copy).toBe('45.00000, 7.50000');
	});

	it.each([
		[-0, -0],
		[-0.000001, -0.0000049],
		[0, 0]
	])('never writes a negative zero, whatever the sign of %s', (latitude, longitude) => {
		const {
			latitude: lat,
			longitude: lng,
			copy,
			spoken
		} = formatCoordinates({
			latitude,
			longitude
		});

		expect([lat, lng]).toEqual(['0.00000', '0.00000']);
		expect(copy).toBe('0.00000, 0.00000');
		expect(spoken).not.toMatch(/minus|north|south|east|west/);
	});

	it('keeps the sign of a small figure that still rounds to something', () => {
		expect(formatCoordinates({ latitude: -0.00001, longitude: 0 }).latitude).toBe('-0.00001');
	});

	it('writes a meridian that rounds up to 180 as the one the map holds, -180', () => {
		expect(formatCoordinates({ latitude: 0, longitude: 179.999999 }).longitude).toBe('-180.00000');
		expect(formatCoordinates({ latitude: 0, longitude: 179.99999 }).longitude).toBe('179.99999');
		expect(formatCoordinates({ latitude: 0, longitude: -180 }).longitude).toBe('-180.00000');
	});

	it('writes a period and no grouping, whatever the browser would for its locale', () => {
		expect(formatCoordinates({ latitude: 1234.5, longitude: 2.25 }).copy).toBe(
			'1234.50000, 2.25000'
		);
	});

	it('says the hemisphere aloud instead of leaving a hyphen to be read', () => {
		expect(formatCoordinates({ latitude: -32.65321, longitude: 8.1 }).spoken).toBe(
			'latitude 32.65321 degrees south, longitude 8.10000 degrees east'
		);
	});

	it('labels each figure with its hemisphere, none on the equator or the antimeridian', () => {
		expect(formatCoordinates({ latitude: -32.65321, longitude: -70.01112 })).toMatchObject({
			latitudeLabel: '32.65321° S',
			longitudeLabel: '70.01112° W'
		});
		expect(formatCoordinates({ latitude: 35.3606, longitude: 138.7274 })).toMatchObject({
			latitudeLabel: '35.36060° N',
			longitudeLabel: '138.72740° E'
		});
		expect(formatCoordinates({ latitude: -0.000001, longitude: -180 })).toMatchObject({
			latitudeLabel: '0.00000°',
			longitudeLabel: '180.00000°'
		});
	});
});

describe('formatTerrainElevation', () => {
	it.each([
		[4468.5, '4,470 m'],
		[3766, '3,765 m'],
		[8710, '8,710 m'],
		[372, '370 m'],
		[0, '0 m'],
		[2.4, '0 m'],
		[-84.5, '-85 m']
	])('words %s m to the nearest 5 m as %s', (meters, text) => {
		expect(formatTerrainElevation(meters, 'metric').text).toBe(text);
	});

	it.each([
		[4468.5, '14,660 ft'],
		[3766, '12,360 ft'],
		[0, '0 ft'],
		[-84.5, '-280 ft']
	])('words %s m to the nearest 10 ft as %s', (meters, text) => {
		expect(formatTerrainElevation(meters, 'imperial').text).toBe(text);
	});

	it('never writes a negative zero', () => {
		expect(formatTerrainElevation(-0.4, 'metric').text).toBe('0 m');
		expect(formatTerrainElevation(-1, 'imperial').text).toBe('0 ft');
		expect(formatTerrainElevation(-0.4, 'metric').spoken).toBe('0 meters');
	});

	it('groups thousands and keeps no decimals', () => {
		expect(formatTerrainElevation(8848.86, 'metric').text).toBe('8,850 m');
		expect(formatTerrainElevation(8848.86, 'imperial').text).toBe('29,030 ft');
	});

	it('says the unit and the sign aloud instead of leaving a symbol to be read', () => {
		expect(formatTerrainElevation(2994, 'metric').spoken).toBe('2,995 meters');
		expect(formatTerrainElevation(2994, 'imperial').spoken).toBe('9,820 feet');
		expect(formatTerrainElevation(-84.5, 'metric').spoken).toBe('minus 85 meters');
	});

	it('words the same height the same whenever the units are switched back', () => {
		const first = formatTerrainElevation(4468.5, 'metric').text;
		formatTerrainElevation(4468.5, 'imperial');

		expect(formatTerrainElevation(4468.5, 'metric').text).toBe(first);
	});
});

describe('inspection figures in Spanish', () => {
	it('keeps the coordinate figures, with west written as O', () => {
		const place = { latitude: -32.65321, longitude: -70.01112 };
		const english = formatCoordinates(place);
		const spanish = formatCoordinates(place, 'es');

		expect({ ...spanish, spoken: '', longitudeLabel: '' }).toEqual({
			...english,
			spoken: '',
			longitudeLabel: ''
		});
		expect(spanish.latitudeLabel).toBe('32.65321° S');
		expect(spanish.longitudeLabel).toBe('70.01112° O');
		expect(english.longitudeLabel).toBe('70.01112° W');
		expect(spanish.spoken).toContain('oeste');
	});

	it('groups a terrain elevation the Spanish way', () => {
		expect(JSON.stringify(formatTerrainElevation(6892, 'metric', 'es'))).toContain('6\u202f890');
	});
});
