import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const WEB_ROOT = new URL('../..', import.meta.url).pathname;
const SRC = join(WEB_ROOT, 'src');
const ADAPTER_DIRECTORY = join('topo', 'maplibre');
const TEST_FILE = /\.spec\.tsx?$/;
const IMPORT_SPECIFIER = /\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;
const MAP_SPECIFIER = /^(maplibre-gl|@maptoolkit\/)/;

function sourceFiles(directory = ''): string[] {
	return readdirSync(join(SRC, directory), { withFileTypes: true }).flatMap((entry) => {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) return sourceFiles(path);
		return /\.tsx?$/.test(entry.name) && !TEST_FILE.test(entry.name) ? [path] : [];
	});
}

function specifiers(file: string): string[] {
	return [...readFileSync(join(SRC, file), 'utf8').matchAll(IMPORT_SPECIFIER)].map(
		(match) => match[1]!
	);
}

describe('map renderer import boundary (sources)', () => {
	const files = sourceFiles();

	it('is imported by the adapter and by nothing else', () => {
		const importers = files.filter((file) => specifiers(file).some((s) => MAP_SPECIFIER.test(s)));

		expect(importers).toContain(join(ADAPTER_DIRECTORY, 'MapLibreTopoScene.ts'));
		expect(importers.filter((file) => !file.startsWith(ADAPTER_DIRECTORY))).toEqual([]);
	});

	it('reaches the page only through the lazily loaded entries', () => {
		const adapterImporters = files.filter(
			(file) =>
				!file.startsWith(ADAPTER_DIRECTORY) &&
				specifiers(file).some((s) => s.includes('/maplibre/'))
		);

		expect(adapterImporters).toEqual([
			join('atlas', 'map', 'LazyAtlasMap.tsx'),
			join('topo', 'LazyTopoMap.tsx')
		]);
		expect(readFileSync(join(SRC, 'topo', 'LazyTopoMap.tsx'), 'utf8')).toMatch(
			/import\('\.\/maplibre\/MapLibreTopoMap'\)[\s\S]*ssr: false/
		);
		expect(readFileSync(join(SRC, 'atlas', 'map', 'LazyAtlasMap.tsx'), 'utf8')).toMatch(
			/import\('\.\.\/\.\.\/topo\/maplibre\/MapLibreAtlasMap'\)[\s\S]*ssr: false/
		);
	});

	it.each([
		'cameraIntent.ts',
		'measurement.ts',
		'measurementCopy.ts',
		'measurementFormat.ts',
		'summitView.ts',
		'surroundings.ts',
		'TopoMapScene.ts',
		'TopoMapSession.ts',
		'TopoMeasurement.ts',
		'topoCopy.ts',
		'ViewReadiness.ts'
	])('%s stays free of the renderer, React and Next', (file) => {
		expect(
			specifiers(join('topo', file)).filter((s) =>
				/^(maplibre-gl|@maptoolkit\/|react|next)/.test(s)
			)
		).toEqual([]);
	});

	it.each([
		'coordinates.ts',
		'inspection.ts',
		'inspectionCopy.ts',
		'inspectionFormat.ts',
		'PlaceContextMenu.ts',
		'PlaceInspection.ts'
	])('shared %s stays free of both renderers, React and Next', (file) => {
		expect(
			specifiers(join('inspection', file)).filter((s) =>
				/^(cesium|maplibre-gl|@maptoolkit\/|react|next)/.test(s)
			)
		).toEqual([]);
	});
});

describe('map renderer import boundary (ESLint)', () => {
	const eslint = new ESLint({ cwd: WEB_ROOT });

	async function restrictions(filePath: string, code: string): Promise<number> {
		const [result] = await eslint.lintText(code, { filePath: join(WEB_ROOT, filePath) });
		return result!.messages.filter((message) => /restricted/.test(message.ruleId ?? '')).length;
	}

	it.each([
		['a static import', "import { Map } from 'maplibre-gl';\nexport const x = Map;\n"],
		['a stylesheet import', "import 'maplibre-gl/dist/maplibre-gl.css';\n"],
		[
			'the logo control',
			"import { LogoControl } from '@maptoolkit/maplibre-logo-control';\nexport const x = LogoControl;\n"
		],
		['a dynamic import', "export const load = () => import('maplibre-gl');\n"]
	])('rejects %s outside the adapter', async (_name, code) => {
		expect(await restrictions('src/topo/TopoStage.tsx', code)).toBeGreaterThan(0);
		expect(await restrictions('src/stage/globe/cesium/Example.ts', code)).toBeGreaterThan(0);
	});

	it('accepts it inside the adapter', async () => {
		const code = "import { Map } from 'maplibre-gl';\nexport const x = Map;\n";

		expect(await restrictions('src/topo/maplibre/Example.ts', code)).toBe(0);
	});

	it('keeps Cesium out of the adapter', async () => {
		const code = "import { Viewer } from 'cesium';\nexport const x = Viewer;\n";

		expect(await restrictions('src/topo/maplibre/Example.ts', code)).toBeGreaterThan(0);
	});
});
