import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import {
	localizedArchivePage,
	localizedIndex,
	localizedMountain,
	localizedScenario,
	PUBLIC_LOCALES
} from './localization.mjs';
import { previewAnswer } from './previews.mjs';
import { mountainIndexEntry, serendipeakDocument } from './serendipeak-contract.mjs';

const contractsDirectory = new URL('../../../../contracts/v1/', import.meta.url);

// `catalog` serves the vendored catalog's mountains as the index, plus the close neighbours below,
// for tests that need real density on the globe; every other route answers as in `ok`.
export const SCENARIOS = [
	'ok',
	'unreachable',
	'malformed',
	'server-error',
	'no-eligible',
	'catalog',
	'regions',
	'twins',
	'no-discoveries',
	'localized'
];

const INDEX_PATH = '/api/v1/mountains';
const DISCOVERIES_PATH = '/api/v1/discoveries';
const DISCOVERIES_PAGE_SIZE = 30;
const API_PREFIX = `${INDEX_PATH}/`;
const CONTROL_PREFIX = '/__control/';

// The browser calls this API from the web origin, so every answer must be readable cross-origin.
const CORS = { 'Access-Control-Allow-Origin': '*' };

function fixture(name) {
	return serendipeakDocument(JSON.parse(readFileSync(new URL(name, contractsDirectory), 'utf8')));
}

// The catalog has no geography, so each entry gets a synthetic continent from rough boxes around
// its coordinates. None of it is editorial data; it only spreads the atlas list over continents.
const CONTINENT_BOXES = [
	['AN', ({ latitude }) => latitude < -60],
	['NA', ({ latitude, longitude }) => longitude < -25 && latitude > 8],
	['SA', ({ longitude }) => longitude < -25],
	['OC', ({ latitude, longitude }) => (longitude > 110 && latitude < 0) || longitude > 160],
	['AF', ({ latitude, longitude }) => longitude < 52 && latitude < 30],
	['EU', ({ latitude, longitude }) => longitude < 45 && latitude >= 36],
	['AS', () => true]
];
const CONTINENTS = {
	AF: 'Africa',
	AN: 'Antarctica',
	AS: 'Asia',
	EU: 'Europe',
	NA: 'North America',
	OC: 'Oceania',
	SA: 'South America'
};

// Real summits of the current catalog that the vendored one predates. Each sits a few kilometres
// from a mountain already there (Fitz Roy 4.6 km, Aconcagua 66 km), the closest pairs on the globe.
const CATALOG_ADDITIONS = [
	{
		slug: 'cerro-torre',
		name: 'Cerro Torre',
		coordinates: { latitude: -49.2906, longitude: -73.09901 },
		elevationMeters: 3133
	},
	{
		slug: 'cerro-el-plata',
		name: 'Cerro El Plata',
		coordinates: { latitude: -33.015925, longitude: -69.454922 },
		elevationMeters: 5968
	}
];

function catalogIndex(served) {
	const catalog = JSON.parse(readFileSync(new URL('catalog.json', contractsDirectory), 'utf8'));
	const mountains = [...catalog.mountains, ...CATALOG_ADDITIONS].map((mountain) => {
		const known = served.get(mountain.slug);
		if (known) {
			return mountainIndexEntry(known);
		}
		const [code] = CONTINENT_BOXES.find(([, contains]) => contains(mountain.coordinates));
		return {
			slug: mountain.slug,
			name: mountain.name,
			coordinates: mountain.coordinates,
			elevationMeters: mountain.elevationMeters,
			continent: { code, name: CONTINENTS[code] },
			countries: [],
			region: null
		};
	});
	return { mountains };
}

// `regions` serves a small synthetic index for the atlas filters: nested regions, countries shared
// across a border, a mountain without a region, and summits on either side of a 1,000 m boundary.
// Only the three served mountains have pages; the rest exist in the index alone.
const REGION_ENTRIES = [
	{
		slug: 'fitz-roy',
		name: 'Fitz Roy',
		coordinates: { latitude: -49.2713, longitude: -73.0432 },
		elevationMeters: 3405,
		continent: { code: 'SA', name: 'South America' },
		countries: [
			{ code: 'AR', name: 'Argentina' },
			{ code: 'CL', name: 'Chile' }
		],
		region: {
			slug: 'patagonian-andes',
			name: 'Patagonian Andes',
			ancestors: [{ slug: 'andes', name: 'Andes' }]
		}
	},
	{
		slug: 'mount-everest',
		name: 'Mount Everest',
		coordinates: { latitude: 27.9881, longitude: 86.925 },
		elevationMeters: 8849,
		continent: { code: 'AS', name: 'Asia' },
		countries: [
			{ code: 'NP', name: 'Nepal' },
			{ code: 'CN', name: 'China' }
		],
		region: {
			slug: 'mahalangur',
			name: 'Mahalangur',
			ancestors: [{ slug: 'himalaya', name: 'Himalaya' }]
		}
	},
	{
		slug: 'mont-blanc',
		name: 'Mont Blanc',
		coordinates: { latitude: 45.8326, longitude: 6.8652 },
		elevationMeters: 4806,
		continent: { code: 'EU', name: 'Europe' },
		countries: [
			{ code: 'FR', name: 'France' },
			{ code: 'IT', name: 'Italy' }
		],
		region: {
			slug: 'mont-blanc-massif',
			name: 'Mont Blanc massif',
			ancestors: [{ slug: 'alps', name: 'Alps' }]
		}
	},
	{
		slug: 'six-thousand',
		name: 'Six Thousand',
		coordinates: { latitude: -23.3, longitude: -67.8 },
		elevationMeters: 6000,
		continent: { code: 'SA', name: 'South America' },
		countries: [{ code: 'CL', name: 'Chile' }],
		region: null
	},
	{
		slug: 'almost-six',
		name: 'Almost Six',
		coordinates: { latitude: -23.9, longitude: -67.1 },
		elevationMeters: 5999,
		continent: { code: 'SA', name: 'South America' },
		countries: [{ code: 'CL', name: 'Chile' }],
		region: null
	}
];

function regionsIndex(served) {
	const entries = [...served.values()].map(mountainIndexEntry).map((entry) =>
		entry.slug === 'aconcagua'
			? {
					...entry,
					region: {
						slug: 'principal-cordillera',
						name: 'Principal Cordillera',
						ancestors: [{ slug: 'andes', name: 'Andes' }]
					}
				}
			: entry
	);

	return { mountains: [...entries, ...REGION_ENTRIES] };
}

// `twins` adds to `regions` a summit a hundred meters from Mount Olympus, which no zoom the atlas
// groups markers at can tell apart.
function twinsIndex(served) {
	const { mountains } = regionsIndex(served);
	const olympus = mountains.find(({ slug }) => slug === 'mount-olympus');
	const { latitude, longitude } = olympus.coordinates;
	const twin = {
		...olympus,
		slug: 'olympus-twin',
		name: 'Olympus Twin',
		coordinates: { latitude: latitude + 0.0009, longitude }
	};

	return { mountains: [...mountains, twin] };
}

const NO_TRANSLATIONS = new Map();

function buildRoutes() {
	const mountainsBySlug = new Map(
		['mountain-complete.json', 'mountain-minimal.json', 'mountain-sparse.json']
			.map(fixture)
			.map((mountain) => [mountain.slug, mountain])
	);
	const index = {
		mountains: [...mountainsBySlug.values()]
			.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
			.map(mountainIndexEntry)
	};
	const daily = fixture('daily-mountain.json');
	return {
		index,
		localized: localizedScenario(mountainsBySlug.get('aconcagua'), daily.date),
		catalogIndex: catalogIndex(mountainsBySlug),
		regionsIndex: regionsIndex(mountainsBySlug),
		twinsIndex: twinsIndex(mountainsBySlug),
		archive: archiveOf(mountainsBySlug),
		daily,
		notFound: fixture('error-mountain-not-found.json'),
		internal: fixture('error-internal.json'),
		noEligible: fixture('error-no-eligible-mountains.json'),
		mountainsBySlug
	};
}

// 40 recorded days from 2026-11-28 back across three months, with gaps where nobody visited, the
// same mountain on several days, and one day whose mountain is no longer listed.
const UNRECORDED_OFFSETS = new Set([3, 4, 17]);
const UNLISTED_OFFSET = 6;

function archiveOf(served) {
	const mountains = [...served.values()].map(({ slug, name, continent, countries }) => ({
		slug,
		name,
		continent,
		countries
	}));
	const discoveries = [];
	for (let offset = 0; discoveries.length < 40; offset += 1) {
		if (UNRECORDED_OFFSETS.has(offset)) {
			continue;
		}
		const date = new Date(Date.UTC(2026, 10, 28 - offset)).toISOString().slice(0, 10);
		const mountain =
			offset === UNLISTED_OFFSET ? null : mountains[discoveries.length % mountains.length];
		discoveries.push({ date, mountain });
	}
	return discoveries;
}

function archivePage(archive, before) {
	const older = before === null ? archive : archive.filter(({ date }) => date < before);
	const discoveries = older.slice(0, DISCOVERIES_PAGE_SIZE);
	const nextBefore = older.length > DISCOVERIES_PAGE_SIZE ? discoveries.at(-1).date : null;
	return { discoveries, nextBefore };
}

async function readJson(request) {
	const chunks = [];
	for await (const chunk of request) {
		chunks.push(chunk);
	}
	return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function decodeSlug(encoded) {
	try {
		return decodeURIComponent(encoded);
	} catch {
		return null;
	}
}

export function createStubApi() {
	const {
		index,
		localized,
		catalogIndex,
		regionsIndex,
		twinsIndex,
		archive,
		daily,
		notFound,
		internal,
		noEligible,
		mountainsBySlug
	} = buildRoutes();
	let scenario = 'ok';
	let requests = [];
	// Served by slug only, never in the index or by random, so a test that adds one leaves every
	// other test's catalog as it was. A mountain page renders on the server, which a browser route
	// cannot reach, so a test that hands the browser a mountain of its own adds it here as well.
	const addedMountains = new Map();
	// A slug a mountain used to have: the API answers it with the mountain under its current slug.
	const formerSlugs = new Map();

	function handleControl(request, response, pathname) {
		const send = (status, body) => {
			response.writeHead(status, { 'Content-Type': 'application/json', ...CORS });
			response.end(JSON.stringify(body));
		};
		const action = pathname.slice(CONTROL_PREFIX.length);

		if (request.method === 'GET' && action === 'requests') {
			send(200, requests);
		} else if (request.method === 'POST' && action === 'reset') {
			scenario = 'ok';
			requests = [];
			addedMountains.clear();
			formerSlugs.clear();
			send(200, { scenario });
		} else if (request.method === 'POST' && action === 'mountains') {
			readJson(request).then(
				(mountain) => {
					if (typeof mountain?.slug !== 'string' || mountainsBySlug.has(mountain.slug)) {
						send(400, { error: 'a mountain needs a slug the stub does not serve yet' });
						return;
					}
					addedMountains.set(mountain.slug, mountain);
					send(200, { slug: mountain.slug });
				},
				() => send(400, { error: 'the body is not JSON' })
			);
		} else if (request.method === 'POST' && action === 'former-slugs') {
			readJson(request).then(
				(alias) => {
					if (
						typeof alias?.formerSlug !== 'string' ||
						mountainsBySlug.has(alias.formerSlug) ||
						!mountainsBySlug.has(alias.slug)
					) {
						send(400, { error: 'an alias needs an unused former slug and a served slug' });
						return;
					}
					formerSlugs.set(alias.formerSlug, alias.slug);
					send(200, alias);
				},
				() => send(400, { error: 'the body is not JSON' })
			);
		} else if (request.method === 'POST' && action.startsWith('scenario/')) {
			const requested = action.slice('scenario/'.length);
			if (!SCENARIOS.includes(requested)) {
				send(400, { error: `unknown scenario: ${requested}` });
				return;
			}
			scenario = requested;
			send(200, { scenario });
		} else {
			send(404, notFound);
		}
	}

	return createServer((request, response) => {
		const { pathname, search } = new URL(request.url ?? '/', 'http://stub.invalid');

		if (pathname.startsWith(CONTROL_PREFIX)) {
			handleControl(request, response, pathname);
			return;
		}

		const send = (status, body, headers = {}) => {
			response.writeHead(status, { 'Content-Type': 'application/json', ...CORS, ...headers });
			response.end(typeof body === 'string' ? body : JSON.stringify(body));
		};

		const query = new URLSearchParams(search);
		const locale = query.getAll('locale')[0] ?? null;
		const translations = scenario === 'localized' ? localized.translations : NO_TRANSLATIONS;
		const languageHeaders = locale === null ? {} : { 'Content-Language': locale };

		const preview = previewAnswer(
			pathname,
			/^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1],
			mountainsBySlug
		);
		if (preview !== null && request.method === 'GET') {
			requests.push(`${pathname}${search}`);
			send(preview.status, preview.body, { 'Cache-Control': 'private, no-store' });
			return;
		}

		const isIndex = pathname === INDEX_PATH;
		const isArchive = pathname === DISCOVERIES_PATH;
		if (request.method !== 'GET' || !(isIndex || isArchive || pathname.startsWith(API_PREFIX))) {
			send(404, notFound);
			return;
		}
		requests.push(`${pathname}${search}`);

		if (scenario === 'unreachable') {
			request.socket.destroy();
			return;
		}

		if (locale !== null && !PUBLIC_LOCALES.includes(locale)) {
			send(
				400,
				{ error: { code: 'UNSUPPORTED_LOCALE', message: 'unsupported locale' } },
				{ 'Cache-Control': 'no-store' }
			);
			return;
		}

		// No caching headers: every test sees the scenario it set, never an answer the browser kept.
		if (isIndex) {
			if (scenario === 'malformed') {
				send(200, '{"unexpected":true}');
			} else if (scenario === 'server-error') {
				send(500, internal, { 'Cache-Control': 'no-store' });
			} else {
				const indexes = {
					catalog: catalogIndex,
					regions: regionsIndex,
					twins: twinsIndex,
					localized: localized.index
				};
				send(
					200,
					localizedIndex(indexes[scenario] ?? index, locale, translations),
					languageHeaders
				);
			}
			return;
		}

		if (isArchive) {
			const before = query.get('before');
			if (scenario === 'malformed') {
				send(200, '{"unexpected":true}');
			} else if (scenario === 'server-error') {
				send(500, internal, { 'Cache-Control': 'no-store' });
			} else if (before !== null && !/^\d{4}-\d{2}-\d{2}$/.test(before)) {
				send(400, { error: { code: 'INVALID_CURSOR', message: 'invalid cursor' } });
			} else {
				const days = { 'no-discoveries': [], localized: localized.archive };
				const page = archivePage(days[scenario] ?? archive, before);
				send(200, localizedArchivePage(page, locale, translations), languageHeaders);
			}
			return;
		}

		const slug = decodeSlug(pathname.slice(API_PREFIX.length));
		const stateful = slug === 'today' || slug === 'random';
		const headers = stateful ? { 'Cache-Control': 'no-store' } : {};
		const served = scenario === 'localized' ? localized.bySlug : mountainsBySlug;
		const sendMountain = (mountain) =>
			send(200, localizedMountain(mountain, locale, translations), {
				...headers,
				...languageHeaders
			});

		if (scenario === 'malformed') {
			send(200, '{"unexpected":true}', headers);
		} else if (scenario === 'server-error') {
			send(500, internal, headers);
		} else if (scenario === 'no-eligible' && stateful) {
			send(503, noEligible, headers);
		} else if (slug === 'today') {
			const { date, mountain } = scenario === 'localized' ? localized.daily : daily;
			send(
				200,
				{ date, mountain: localizedMountain(mountain, locale, translations) },
				{ ...headers, ...languageHeaders }
			);
		} else if (slug === 'random') {
			const excluded = query.get('exclude');
			const eligible = [...served.values()].filter((mountain) => mountain.slug !== excluded);
			sendMountain(eligible[0] ?? daily.mountain);
		} else {
			const mountain =
				slug === null
					? undefined
					: (served.get(slug) ??
						addedMountains.get(slug) ??
						mountainsBySlug.get(formerSlugs.get(slug)));
			if (mountain) {
				sendMountain(mountain);
			} else {
				send(404, notFound);
			}
		}
	});
}

if (isMain()) {
	const port = Number(process.env.STUB_API_PORT ?? 8099);
	createStubApi().listen(port, '127.0.0.1', () => {
		console.log(`stub API listening on http://127.0.0.1:${port}`);
	});
}

function isMain() {
	return process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
}
