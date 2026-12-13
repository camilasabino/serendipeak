import type { RegionArticle } from '../api/contract';

/** A named place as a sentence refers to it: its name and the article the name takes, if any. */
export interface Place {
	readonly name: string;
	readonly article?: RegionArticle;
}

export type SpanishPreposition = 'a' | 'de' | 'en';

// Spanish writes "a el" and "de el" as one word, and no other preposition and article.
const CONTRACTIONS: Readonly<Partial<Record<SpanishPreposition, string>>> = { a: 'al', de: 'del' };

/** The words that lead into a place's name after a preposition: "de", "del", "a los", "en la". */
export function spanishLead(preposition: SpanishPreposition, article?: RegionArticle): string {
	if (article === undefined) {
		return preposition;
	}
	if (article === 'el') {
		return CONTRACTIONS[preposition] ?? `${preposition} el`;
	}

	return `${preposition} ${article}`;
}

/** A place after a preposition: "de los Andes", "del Himalaya", "a la Antártida", "de Europa". */
export function spanishPhrase(preposition: SpanishPreposition, place: Place): string {
	return `${spanishLead(preposition, place.article)} ${spanishProseName(place.name)}`;
}

// A stored region name is a title ("Cordillera Blanca"), which is how a list, a heading or a
// breadcrumb shows it. Inside a sentence the RAE lowercases the generic noun and keeps capitals only
// for what names the place: "en la cordillera Blanca", "de los montes Escandinavos".
const GENERIC_NOUNS: ReadonlySet<string> = new Set([
	'cordillera',
	'cordilleras',
	'grupo',
	'macizo',
	'meseta',
	'monte',
	'montes',
	'montañas',
	'sierra',
	'sierras'
]);

// Names whose generic noun is part of the proper name, which a sentence writes as it is stored.
const PROPER_NAMES: ReadonlySet<string> = new Set(['Sierra Nevada']);

// Descriptive names put together from common words, which a sentence lowercases beyond the first
// one ("la meseta volcánica de la Isla Norte"). Only the capitals of embedded proper names stay. A
// name that is not here, because it was renamed in the Studio, falls back to the rule above.
const DESCRIPTIVE_NAMES: Readonly<Record<string, string>> = {
	'Altiplano Armenio': 'altiplano armenio',
	'Cadena de Montes Submarinos Hawái-Emperador': 'cadena de montes submarinos Hawái-Emperador',
	'Grupo Volcánico del Kliuchevskói': 'grupo volcánico del Kliuchevskói',
	'Línea Volcánica de Camerún': 'línea volcánica de Camerún',
	'Meseta Volcánica de la Isla Norte': 'meseta volcánica de la Isla Norte',
	'Tierras Altas del Cráter': 'tierras altas del Cráter'
};

/**
 * A place name as running Spanish text writes it. Names that open with a generic noun, which
 * region names do, lose that capital; proper names such as "Alto Atlas", "Gran Cáucaso", "Andes" or
 * "Alpes del Sur / Kā Tiritiri o te Moana" and a name that is one word are unchanged.
 */
export function spanishProseName(name: string): string {
	const descriptive = DESCRIPTIVE_NAMES[name];
	if (descriptive !== undefined) {
		return descriptive;
	}
	const [first = '', ...rest] = name.split(' ');
	if (
		rest.length === 0 ||
		PROPER_NAMES.has(name) ||
		!GENERIC_NOUNS.has(first.toLocaleLowerCase('es'))
	) {
		return name;
	}

	return `${first.toLocaleLowerCase('es')} ${rest.join(' ')}`;
}
