import { describe, expect, it } from 'vitest';
import { spanishLead, spanishPhrase } from './grammar';

describe('spanishPhrase', () => {
	it.each([
		['de', { name: 'América del Sur' }, 'de América del Sur'],
		['de', { name: 'Antártida', article: 'la' }, 'de la Antártida'],
		['de', { name: 'Andes', article: 'los' }, 'de los Andes'],
		['de', { name: 'Himalaya', article: 'el' }, 'del Himalaya'],
		['de', { name: 'Alpes', article: 'los' }, 'de los Alpes'],
		['de', { name: 'Cordillera Blanca', article: 'la' }, 'de la Cordillera Blanca'],
		['de', { name: 'Montañas Rocosas', article: 'las' }, 'de las Montañas Rocosas'],
		['a', { name: 'Himalaya', article: 'el' }, 'al Himalaya'],
		['a', { name: 'Andes', article: 'los' }, 'a los Andes'],
		['a', { name: 'Europa' }, 'a Europa'],
		['en', { name: 'Himalaya', article: 'el' }, 'en el Himalaya'],
		['en', { name: 'Alpes', article: 'los' }, 'en los Alpes']
	] as const)('puts %j before %j as %j', (preposition, place, phrase) => {
		expect(spanishPhrase(preposition, place)).toBe(phrase);
	});

	it('contracts only "a el" and "de el"', () => {
		expect(spanishLead('a', 'el')).toBe('al');
		expect(spanishLead('de', 'el')).toBe('del');
		expect(spanishLead('en', 'el')).toBe('en el');
		expect(spanishLead('de', 'la')).toBe('de la');
	});

	it('leaves the preposition alone for a name without an article', () => {
		expect(spanishLead('de')).toBe('de');
	});
});
