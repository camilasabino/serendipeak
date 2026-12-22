// @vitest-environment node
import { mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	CESIUM_ASSET_DIRECTORIES,
	SKY_BOX_PUBLISHED_DIRECTORY,
	cesiumAssetsRevision,
	publishedCesiumFiles,
	readCesiumAssets
} from './cesiumAssets';

let source: string;
let skyBox: string;

const worker = () => join(source, 'Workers', 'decode.js');

beforeEach(() => {
	source = mkdtempSync(join(tmpdir(), 'cesium-assets-'));
	for (const name of CESIUM_ASSET_DIRECTORIES) {
		mkdirSync(join(source, name, 'nested'), { recursive: true });
		writeFileSync(join(source, name, 'nested', 'file.txt'), name);
	}
	writeFileSync(worker(), 'decode');
	mkdirSync(join(source, SKY_BOX_PUBLISHED_DIRECTORY), { recursive: true });
	writeFileSync(join(source, SKY_BOX_PUBLISHED_DIRECTORY, 'face.jpg'), 'jpeg');
	skyBox = mkdtempSync(join(tmpdir(), 'sky-box-'));
	writeFileSync(join(skyBox, 'face.webp'), 'webp');
	writeFileSync(join(skyBox, 'notes.md'), 'not published');
});

afterEach(() => {
	rmSync(source, { recursive: true, force: true });
	rmSync(skyBox, { recursive: true, force: true });
});

describe('Cesium asset revision', () => {
	const revision = () => cesiumAssetsRevision('1.0.0', source, skyBox);

	it('is stable for the same files, whenever they were written', () => {
		const before = revision();
		utimesSync(worker(), new Date(0), new Date(0));

		expect(before).toMatch(/^1\.0\.0-[0-9a-f]{12}$/);
		expect(revision()).toBe(before);
	});

	it('changes with the Cesium version', () => {
		expect(cesiumAssetsRevision('1.0.1', source, skyBox)).not.toBe(revision());
	});

	it.each([
		['a file changes', () => writeFileSync(worker(), 'decodf')],
		['a file is added', () => writeFileSync(join(source, 'Assets', 'added.json'), '{}')],
		['a file is removed', () => rmSync(worker())],
		['a file is renamed', () => renameSync(worker(), join(source, 'Workers', 'other.js'))],
		['a sky box face changes', () => writeFileSync(join(skyBox, 'face.webp'), 'webq')],
		['a sky box face is added', () => writeFileSync(join(skyBox, 'other.webp'), 'webp')]
	])('changes when %s', (_case, change) => {
		const before = revision();
		change();

		expect(revision()).not.toBe(before);
	});

	it('ignores the notes kept beside the sky box faces', () => {
		const before = revision();
		writeFileSync(join(skyBox, 'notes.md'), 'reworded');

		expect(revision()).toBe(before);
	});
});

describe('published files', () => {
	it('serve the sky box faces where Cesium keeps its own, which are left out', () => {
		const names = publishedCesiumFiles(source, skyBox).map(({ name }) => name);

		expect(names).toContain(`${SKY_BOX_PUBLISHED_DIRECTORY}/face.webp`);
		expect(names).not.toContain(`${SKY_BOX_PUBLISHED_DIRECTORY}/face.jpg`);
		expect(names).not.toContain(`${SKY_BOX_PUBLISHED_DIRECTORY}/notes.md`);
		expect(names).toContain('Workers/decode.js');
	});
});

describe('installed Cesium assets', () => {
	it('are addressed under their own revision', () => {
		const assets = readCesiumAssets(join(__dirname, '..', '..'));

		expect(assets.revision).toBe(
			cesiumAssetsRevision(
				assets.revision.split('-')[0] as string,
				assets.sourceDirectory,
				assets.skyBoxDirectory
			)
		);
		expect(assets.baseUrl).toBe(`/cesium/${assets.revision}/`);
	});
});
