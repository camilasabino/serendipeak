import { describe, expect, it } from 'vitest';
import { LOCALE_PREFERENCE_STORAGE_KEY, rememberLocale } from './localePreference';

function memoryStorage(initial: Record<string, string> = {}) {
	const values = new Map(Object.entries(initial));

	return {
		values,
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => void values.set(key, value)
	};
}

const throwing = {
	getItem: () => null,
	setItem: () => {
		throw new Error('QuotaExceededError');
	}
};

describe('locale preference', () => {
	it('remembers the language chosen', () => {
		const storage = memoryStorage();

		rememberLocale('es', storage);

		expect(storage.values.get(LOCALE_PREFERENCE_STORAGE_KEY)).toBe('es');
	});

	it('does without storage that is missing or refuses access', () => {
		expect(() => rememberLocale('es', throwing)).not.toThrow();
		expect(() => rememberLocale('es', undefined)).not.toThrow();
	});
});
