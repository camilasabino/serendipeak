import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const FETCH_BOUNDARY_MESSAGE =
	'Call the API through MountainApi. Only src/api/HttpMountainApi.ts and the terrain tile loader may use fetch.';
const FETCH_HOLDERS = '/^(globalThis|window|self)$/';
const CESIUM_BOUNDARY_MESSAGE =
	'Reach the engine through GlobeScene. Only src/stage/globe/cesium/ may import cesium.';
const MAPLIBRE_BOUNDARY_MESSAGE =
	'Reach the map renderer through TopoMapScene. Only src/topo/maplibre/ may import MapLibre.';

const FETCH_SELECTORS = [
	{
		selector: `MemberExpression[object.name=${FETCH_HOLDERS}][property.name='fetch']`,
		message: FETCH_BOUNDARY_MESSAGE
	},
	{
		selector: `MemberExpression[object.name=${FETCH_HOLDERS}][computed=true][property.value='fetch']`,
		message: FETCH_BOUNDARY_MESSAGE
	},
	{
		selector: `VariableDeclarator[init.name=${FETCH_HOLDERS}] > ObjectPattern > Property[key.name='fetch']`,
		message: FETCH_BOUNDARY_MESSAGE
	}
];

// Core no-restricted-imports does not see dynamic import().
const CESIUM_DYNAMIC_IMPORT_SELECTOR = {
	selector: 'ImportExpression[source.value=/^(@cesium\\/|cesium(\\/|$))/]',
	message: CESIUM_BOUNDARY_MESSAGE
};

const MAPLIBRE_DYNAMIC_IMPORT_SELECTOR = {
	selector: 'ImportExpression[source.value=/^(maplibre-gl|@maptoolkit\\/)/]',
	message: MAPLIBRE_BOUNDARY_MESSAGE
};

const FETCH_RULES = {
	'no-restricted-globals': ['error', { name: 'fetch', message: FETCH_BOUNDARY_MESSAGE }]
};

const CESIUM_PATHS = [{ name: 'cesium', message: CESIUM_BOUNDARY_MESSAGE }];
const CESIUM_PATTERNS = [{ group: ['cesium/*', '@cesium/*'], message: CESIUM_BOUNDARY_MESSAGE }];
const MAPLIBRE_PATHS = [{ name: 'maplibre-gl', message: MAPLIBRE_BOUNDARY_MESSAGE }];
const MAPLIBRE_PATTERNS = [
	{ group: ['maplibre-gl/*', '@maptoolkit/*'], message: MAPLIBRE_BOUNDARY_MESSAGE }
];

const CESIUM_IMPORT_RULE = ['error', { paths: CESIUM_PATHS, patterns: CESIUM_PATTERNS }];
const ENGINE_IMPORT_RULE = [
	'error',
	{
		paths: [...CESIUM_PATHS, ...MAPLIBRE_PATHS],
		patterns: [...CESIUM_PATTERNS, ...MAPLIBRE_PATTERNS]
	}
];
const MAPLIBRE_IMPORT_RULE = ['error', { paths: MAPLIBRE_PATHS, patterns: MAPLIBRE_PATTERNS }];

export default defineConfig([
	...nextVitals,
	...nextTypescript,
	globalIgnores([
		'.next/**',
		'.next-e2e/**',
		'node_modules/**',
		'next-env.d.ts',
		'playwright-report/**',
		'test-results/**',
		'public/cesium/**',
		'coverage/**'
	]),
	{
		files: ['**/*.{js,mjs,cjs,ts,tsx}'],
		ignores: ['src/api/HttpMountainApi.ts', 'src/stage/globe/cesium/**', 'src/topo/maplibre/**'],
		rules: {
			...FETCH_RULES,
			'no-restricted-imports': ENGINE_IMPORT_RULE,
			'no-restricted-syntax': [
				'error',
				...FETCH_SELECTORS,
				CESIUM_DYNAMIC_IMPORT_SELECTOR,
				MAPLIBRE_DYNAMIC_IMPORT_SELECTOR
			]
		}
	},
	{
		files: ['src/api/HttpMountainApi.ts'],
		rules: {
			'no-restricted-imports': ENGINE_IMPORT_RULE,
			'no-restricted-syntax': [
				'error',
				CESIUM_DYNAMIC_IMPORT_SELECTOR,
				MAPLIBRE_DYNAMIC_IMPORT_SELECTOR
			]
		}
	},
	{
		files: ['src/stage/globe/cesium/**'],
		rules: {
			...FETCH_RULES,
			'no-restricted-imports': MAPLIBRE_IMPORT_RULE,
			'no-restricted-syntax': ['error', ...FETCH_SELECTORS, MAPLIBRE_DYNAMIC_IMPORT_SELECTOR]
		}
	},
	{
		files: ['src/topo/maplibre/**'],
		rules: {
			...FETCH_RULES,
			'no-restricted-imports': CESIUM_IMPORT_RULE,
			'no-restricted-syntax': ['error', ...FETCH_SELECTORS, CESIUM_DYNAMIC_IMPORT_SELECTOR]
		}
	},
	// Text in the localized areas comes from their catalogs; a literal would stay in one language.
	{
		files: [
			'src/{about,atlas,discoveries,explore,inspection,media,mountain-page,nearby,search,shell,stage,topo,units}/**/*.tsx',
			'src/pages/**/*.tsx'
		],
		ignores: ['**/*.spec.tsx', 'src/pages/qa-loader.tsx'],
		rules: {
			'react/jsx-no-literals': [
				'error',
				{
					allowedStrings: [
						'SerendiPeak',
						'Camila Sabino',
						'©',
						'·',
						'›',
						'←',
						'→',
						'↑',
						'↓',
						'Enter',
						'Esc'
					]
				}
			]
		}
	},
	// The one place besides HttpMountainApi that reads from the network: it downloads a terrain tile
	// from a third-party tile server, which is not the mountain API and has no place behind it. Both
	// engines stay out of it, as everywhere else.
	{
		files: ['src/inspection/elevation/mapterhornTileLoader.ts'],
		rules: {
			'no-restricted-globals': 'off',
			'no-restricted-syntax': [
				'error',
				CESIUM_DYNAMIC_IMPORT_SELECTOR,
				MAPLIBRE_DYNAMIC_IMPORT_SELECTOR
			]
		}
	}
]);
