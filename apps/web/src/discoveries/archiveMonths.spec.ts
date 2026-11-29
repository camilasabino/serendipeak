import { afterEach, describe, expect, it } from 'vitest';
import { groupByMonth, placeOfArchived } from './archiveMonths';
import { ACONCAGUA, discovery, EVEREST } from './test-support';

const ORIGINAL_TZ = process.env.TZ;

afterEach(() => {
	process.env.TZ = ORIGINAL_TZ;
});

describe('groupByMonth', () => {
	it('groups consecutive days of a month under one heading, newest first', () => {
		const months = groupByMonth([
			discovery('2026-12-01'),
			discovery('2026-11-30'),
			discovery('2026-11-02'),
			discovery('2025-12-31')
		]);

		expect(months.map(({ key, label }) => [key, label])).toEqual([
			['2026-12', 'December 2026'],
			['2026-11', 'November 2026'],
			['2025-12', 'December 2025']
		]);
		expect(months[1]!.days.map((day) => day.date)).toEqual(['2026-11-30', '2026-11-02']);
	});

	it('gives no month to an empty page', () => {
		expect(groupByMonth([])).toEqual([]);
	});

	it('keeps an unlisted day in its month without a mountain', () => {
		const [month] = groupByMonth([discovery('2026-11-27', null)]);

		expect(month!.days).toEqual([expect.objectContaining({ date: '2026-11-27', mountain: null })]);
	});

	// Far east and far west of UTC: a local-time reading would move the 1st into the month before
	// or the 30th into the next day.
	it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/Argentina/Buenos_Aires'])(
		'labels UTC dates as written whatever the time zone (%s)',
		(zone) => {
			process.env.TZ = zone;

			const [december, november] = groupByMonth([discovery('2026-12-01'), discovery('2026-11-30')]);

			expect(december!.label).toBe('December 2026');
			expect(december!.days[0]).toMatchObject({ dayOfMonth: '1', weekday: 'Tue' });
			expect(december!.days[0]!.fullDate).toMatch(/Tuesday,? 1 December 2026/);
			expect(november!.days[0]).toMatchObject({ dayOfMonth: '30', weekday: 'Mon' });
		}
	);

	it('handles a leap day', () => {
		const [month] = groupByMonth([discovery('2028-02-29')]);

		expect(month!.days[0]).toMatchObject({ dayOfMonth: '29', weekday: 'Tue' });
	});
});

describe('placeOfArchived', () => {
	it('names the countries of a shared summit', () => {
		expect(placeOfArchived(EVEREST)).toBe('China and Nepal');
		expect(placeOfArchived(ACONCAGUA)).toBe('Argentina');
	});

	it('falls back to the continent when no country says more', () => {
		const antarctic = {
			...ACONCAGUA,
			continent: { code: 'AN', name: 'Antarctica' },
			countries: [{ code: 'AQ', name: 'Antarctica' }]
		};

		expect(placeOfArchived(antarctic)).toBe('Antarctica');
		expect(placeOfArchived({ ...ACONCAGUA, countries: [] })).toBe('South America');
	});
});
