import { describe, expect, it } from 'vitest';
import { spanishLead, spanishPhrase, spanishProseName } from './grammar';

describe('spanishPhrase', () => {
	it.each([
		['de', { name: 'América del Sur' }, 'de América del Sur'],
		['de', { name: 'Antártida', article: 'la' }, 'de la Antártida'],
		['de', { name: 'Andes', article: 'los' }, 'de los Andes'],
		['de', { name: 'Himalaya', article: 'el' }, 'del Himalaya'],
		['de', { name: 'Alpes', article: 'los' }, 'de los Alpes'],
		['de', { name: 'Cordillera Blanca', article: 'la' }, 'de la cordillera Blanca'],
		['de', { name: 'Montañas Rocosas', article: 'las' }, 'de las montañas Rocosas'],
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

describe('spanishProseName', () => {
	it.each([
		['Cordillera Blanca', 'cordillera Blanca'],
		['Cordillera de las Cascadas', 'cordillera de las Cascadas'],
		['Cordillera Lateral del Cáucaso', 'cordillera Lateral del Cáucaso'],
		['Montes Escandinavos', 'montes Escandinavos'],
		['Montes de San Elías', 'montes de San Elías'],
		['Monte Olimpo', 'monte Olimpo'],
		['Montañas de África Oriental', 'montañas de África Oriental'],
		['Montañas Transantárticas', 'montañas Transantárticas'],
		['Sierra de Pacaraima', 'sierra de Pacaraima'],
		['Macizo del Mont Blanc', 'macizo del Mont Blanc'],
		['Macizo de la Maladeta', 'macizo de la Maladeta'],
		['Macizo Central', 'macizo Central'],
		['Grupo del Triglav', 'grupo del Triglav'],
		['Grupo Jungfrau-Fiescherhorn', 'grupo Jungfrau-Fiescherhorn']
	])('lowercases the generic noun that opens %j', (stored, prose) => {
		expect(spanishProseName(stored)).toBe(prose);
	});

	it.each([
		'Alto Atlas',
		'Gran Cáucaso',
		'Cáucaso',
		'Andes',
		'Himalaya',
		'Alpes Peninos',
		'Alpes del Sur / Kā Tiritiri o te Moana',
		'Baltoro Muztagh',
		'Mahalangur Himal',
		'Gangdise Shan',
		'Eje Neovolcánico',
		'Jotunheimen',
		'Annapurna',
		'Tengritau'
	])('keeps %j, whose capitals belong to the name', (stored) => {
		expect(spanishProseName(stored)).toBe(stored);
	});

	it('keeps "Sierra Nevada", whose generic noun is part of the proper name', () => {
		expect(spanishProseName('Sierra Nevada')).toBe('Sierra Nevada');
	});

	it.each([
		['Altiplano Armenio', 'altiplano armenio'],
		['Línea Volcánica de Camerún', 'línea volcánica de Camerún'],
		['Grupo Volcánico del Kliuchevskói', 'grupo volcánico del Kliuchevskói'],
		['Meseta Volcánica de la Isla Norte', 'meseta volcánica de la Isla Norte'],
		['Tierras Altas del Cráter', 'tierras altas del Cráter'],
		['Cadena de Montes Submarinos Hawái-Emperador', 'cadena de montes submarinos Hawái-Emperador']
	])(
		'lowercases the common words of the descriptive name %j and keeps its proper names',
		(stored, prose) => {
			expect(spanishProseName(stored)).toBe(prose);
		}
	);

	it('keeps diacritics and embedded proper names', () => {
		expect(spanishProseName('Cordillera Occidental')).toBe('cordillera Occidental');
		expect(spanishProseName('Montes Elburz')).toBe('montes Elburz');
		expect(spanishProseName('Montañas Hida')).toBe('montañas Hida');
	});

	it('leaves a lone generic noun, an empty name and a lowercase source alone', () => {
		expect(spanishProseName('Cordillera')).toBe('Cordillera');
		expect(spanishProseName('')).toBe('');
		expect(spanishProseName('cordillera Blanca')).toBe('cordillera Blanca');
	});

	it('is idempotent', () => {
		for (const stored of [
			'Cordillera Blanca',
			'Montes Escandinavos',
			'Meseta Volcánica de la Isla Norte'
		]) {
			expect(spanishProseName(spanishProseName(stored))).toBe(spanishProseName(stored));
		}
	});
});

describe('spanishPhrase in running text', () => {
	it.each([
		['en', { name: 'Cordillera Blanca', article: 'la' }, 'en la cordillera Blanca'],
		['en', { name: 'Montes Escandinavos', article: 'los' }, 'en los montes Escandinavos'],
		['de', { name: 'Sierra de Pacaraima', article: 'la' }, 'de la sierra de Pacaraima'],
		['en', { name: 'Alto Atlas', article: 'el' }, 'en el Alto Atlas'],
		['de', { name: 'Gran Cáucaso', article: 'el' }, 'del Gran Cáucaso'],
		['a', { name: 'Gran Cáucaso', article: 'el' }, 'al Gran Cáucaso'],
		['de', { name: 'Macizo del Mont Blanc', article: 'el' }, 'del macizo del Mont Blanc'],
		['a', { name: 'Macizo Central', article: 'el' }, 'al macizo Central'],
		['de', { name: 'Montañas Changbai', article: 'las' }, 'de las montañas Changbai'],
		['en', { name: 'Jotunheimen' }, 'en Jotunheimen'],
		['de', { name: 'Sierra Nevada', article: 'la' }, 'de la Sierra Nevada']
	] as const)('puts %j before %j as %j', (preposition, place, phrase) => {
		expect(spanishPhrase(preposition, place)).toBe(phrase);
	});
});
