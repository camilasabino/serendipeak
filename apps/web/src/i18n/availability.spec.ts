import { describe, expect, it, vi } from 'vitest';
import {
	isIndexable,
	isServed,
	languageChoices,
	readLocaleStages,
	stageVariable,
	type LocaleStages
} from './availability';

const stages = (es: LocaleStages['es']): LocaleStages => ({ en: 'public', es });

describe('readLocaleStages', () => {
	it('names one variable per language', () => {
		expect(stageVariable('es')).toBe('LOCALE_STAGE_ES');
	});

	it('keeps every language but the default off when nothing is configured', () => {
		const warn = vi.fn();

		expect(readLocaleStages({}, warn)).toEqual({ en: 'public', es: 'off' });
		expect(readLocaleStages({ LOCALE_STAGE_ES: '  ' }, warn)).toEqual({ en: 'public', es: 'off' });
		expect(warn).not.toHaveBeenCalled();
	});

	it.each(['off', 'hidden', 'public', ' Hidden ', 'PUBLIC'])('reads %j', (value) => {
		expect(readLocaleStages({ LOCALE_STAGE_ES: value }).es).toBe(value.trim().toLowerCase());
	});

	it('reads a malformed value as off and reports it', () => {
		const warn = vi.fn();

		expect(readLocaleStages({ LOCALE_STAGE_ES: 'on' }, warn).es).toBe('off');
		expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('LOCALE_STAGE_ES'));
	});

	it('never lets a variable take the default language off', () => {
		expect(readLocaleStages({ LOCALE_STAGE_EN: 'off' }).en).toBe('public');
	});
});

describe('stage rules', () => {
	it('serves hidden and public languages and indexes only public ones', () => {
		expect([isServed('es', stages('off')), isIndexable('es', stages('off'))]).toEqual([
			false,
			false
		]);
		expect([isServed('es', stages('hidden')), isIndexable('es', stages('hidden'))]).toEqual([
			true,
			false
		]);
		expect([isServed('es', stages('public')), isIndexable('es', stages('public'))]).toEqual([
			true,
			true
		]);
	});
});

describe('languageChoices', () => {
	it('offers nothing in the default language until another one is public', () => {
		expect(languageChoices('en', stages('off'))).toEqual([]);
		expect(languageChoices('en', stages('hidden'))).toEqual([]);
		expect(languageChoices('en', stages('public'))).toEqual(['en', 'es']);
	});

	it('always offers a hidden language a way back to the default one', () => {
		expect(languageChoices('es', stages('hidden'))).toEqual(['en', 'es']);
	});
});
