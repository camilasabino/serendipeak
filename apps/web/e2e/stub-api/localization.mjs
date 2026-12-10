// How the stub answers a read that names a locale, following the API's rules. Every name and text
// here is test data, not the catalog's.
import { mountainIndexEntry } from './serendipeak-contract.mjs';

export const PUBLIC_LOCALES = ['en', 'es'];

const CONTINENTS = {
	AF: 'África',
	AN: 'Antártida',
	AS: 'Asia',
	EU: 'Europa',
	NA: 'América del Norte',
	OC: 'Oceanía',
	SA: 'América del Sur'
};
const COUNTRIES = {
	AQ: 'Antártida',
	AR: 'Argentina',
	CH: 'Suiza',
	CL: 'Chile',
	CN: 'China',
	FR: 'Francia',
	GR: 'Grecia',
	IT: 'Italia',
	NP: 'Nepal'
};
// A region without an entry keeps its English name and gets no article.
const REGIONS = {
	alps: { name: 'Alpes', article: 'los' },
	andes: { name: 'Andes', article: 'los' },
	himalaya: { name: 'Himalaya', article: 'el' },
	'pennine-alps': { name: 'Alpes Peninos', article: 'los' },
	'principal-cordillera': { name: 'Cordillera Principal', article: 'la' }
};

const fold = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

function spanishCountries(countries) {
	return countries
		.map(({ code, name }) => ({ code, name: COUNTRIES[code] ?? name }))
		.sort((a, b) => (fold(a.name) < fold(b.name) ? -1 : fold(a.name) > fold(b.name) ? 1 : 0));
}

function spanishRegion(region) {
	if (!region) {
		return region;
	}
	const reference = ({ slug, name }) => ({ slug, name, ...REGIONS[slug] });
	return { ...reference(region), ancestors: region.ancestors.map(reference) };
}

/**
 * A mountain document, index entry or archive entry as a read in `locale` serves it; with no
 * locale, exactly as given. `translations` holds the published Spanish texts by slug.
 */
export function localizedMountain(mountain, locale, translations) {
	if (locale === null) {
		return mountain;
	}
	if (locale === 'en') {
		return { ...mountain, contentLocale: 'en' };
	}
	const translation = translations.get(mountain.slug);
	const localized = {
		...mountain,
		name: translation?.name ?? mountain.name,
		contentLocale: translation ? 'es' : 'en',
		continent: {
			code: mountain.continent.code,
			name: CONTINENTS[mountain.continent.code]
		},
		countries: spanishCountries(mountain.countries)
	};
	if (mountain.region !== undefined) {
		localized.region = spanishRegion(mountain.region);
	}
	if (translation) {
		const fallbackFields = [];
		for (const field of ['summary', 'description']) {
			if (mountain[field] === undefined) {
				continue;
			}
			if (translation[field] === undefined) {
				fallbackFields.push(field);
			} else {
				localized[field] = translation[field];
			}
		}
		if (fallbackFields.length > 0) {
			localized.fallbackFields = fallbackFields;
		}
	}
	return localized;
}

export function localizedIndex(index, locale, translations) {
	if (locale === null) {
		return index;
	}
	return {
		mountains: index.mountains.map((entry) => {
			const localized = localizedMountain(entry, locale, translations);
			return localized.name === entry.name
				? localized
				: { ...localized, searchNames: [entry.name] };
		})
	};
}

export function localizedArchivePage(page, locale, translations) {
	return {
		...page,
		discoveries: page.discoveries.map(({ date, mountain }) => ({
			date,
			mountain: mountain && localizedMountain(mountain, locale, translations)
		}))
	};
}

function testMountain({ slug, name, coordinates, elevationMeters, ...rest }, number) {
	return {
		id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
		slug,
		name,
		coordinates,
		elevationMeters,
		...rest
	};
}

// The `localized` scenario: one mountain translated in full under another name, one translated in
// part, one not translated at all, and the Aconcagua of the vendored documents with its summary.
const MOUNTAINS = [
	{
		slug: 'matterhorn',
		name: 'Matterhorn',
		coordinates: { latitude: 45.9763, longitude: 7.6586 },
		elevationMeters: 4478,
		continent: { code: 'EU', name: 'Europe' },
		countries: [
			{ code: 'IT', name: 'Italy' },
			{ code: 'CH', name: 'Switzerland' }
		],
		region: {
			slug: 'pennine-alps',
			name: 'Pennine Alps',
			ancestors: [{ slug: 'alps', name: 'Alps' }]
		},
		summary: 'A test summary in English about the Matterhorn.',
		description: 'A test description in English about the Matterhorn.'
	},
	{
		slug: 'mount-everest',
		name: 'Mount Everest',
		coordinates: { latitude: 27.9881, longitude: 86.925 },
		elevationMeters: 8849,
		continent: { code: 'AS', name: 'Asia' },
		countries: [
			{ code: 'CN', name: 'China' },
			{ code: 'NP', name: 'Nepal' }
		],
		region: {
			slug: 'mahalangur',
			name: 'Mahalangur',
			ancestors: [{ slug: 'himalaya', name: 'Himalaya' }]
		},
		summary: 'A test summary in English about Everest.',
		description: 'A test description in English about Everest.'
	},
	{
		slug: 'mount-vinson',
		name: 'Mount Vinson',
		coordinates: { latitude: -78.5254, longitude: -85.6171 },
		elevationMeters: 4892,
		continent: { code: 'AN', name: 'Antarctica' },
		countries: [{ code: 'AQ', name: 'Antarctica' }],
		region: null,
		summary: 'A test summary in English about Vinson.',
		description: 'A test description in English about Vinson.'
	}
].map(testMountain);

const TRANSLATIONS = new Map([
	[
		'matterhorn',
		{
			name: 'Cervino',
			summary: 'Un resumen de prueba en español sobre el Cervino.',
			description: 'Una descripción de prueba en español sobre el Cervino.'
		}
	],
	[
		'mount-everest',
		{ name: 'Monte Everest', summary: 'Un resumen de prueba en español sobre el Everest.' }
	],
	[
		'aconcagua',
		{ name: 'Aconcagua', summary: 'Un resumen de prueba en español sobre el Aconcagua.' }
	]
]);

export function localizedScenario(aconcagua, date) {
	const mountains = [
		{
			...aconcagua,
			region: {
				slug: 'principal-cordillera',
				name: 'Principal Cordillera',
				ancestors: [{ slug: 'andes', name: 'Andes' }]
			}
		},
		...MOUNTAINS
	].sort((a, b) => (a.slug < b.slug ? -1 : 1));
	const bySlug = new Map(mountains.map((mountain) => [mountain.slug, mountain]));
	const archive = ['matterhorn', 'mount-everest', 'mount-vinson', 'aconcagua'].map(
		(slug, offset) => {
			const { name, continent, countries } = bySlug.get(slug);
			const day = new Date(Date.UTC(2026, 10, 28 - offset)).toISOString().slice(0, 10);
			return { date: day, mountain: { slug, name, continent, countries } };
		}
	);

	return {
		bySlug,
		index: { mountains: mountains.map(mountainIndexEntry) },
		daily: { date, mountain: bySlug.get('matterhorn') },
		archive,
		translations: TRANSLATIONS
	};
}
