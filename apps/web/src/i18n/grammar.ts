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
	return `${spanishLead(preposition, place.article)} ${place.name}`;
}
