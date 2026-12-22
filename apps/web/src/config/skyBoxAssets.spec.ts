// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CesiumModule } from '../stage/globe/cesium/CesiumModule';
import { createSkyBox } from '../stage/globe/cesium/skyBox';
import {
	SKY_BOX_PUBLISHED_DIRECTORY,
	SKY_BOX_SOURCE_DIRECTORY,
	installedCesium,
	publishedCesiumFiles,
	readCesiumAssets
} from './cesiumAssets';

const projectDirectory = join(__dirname, '..', '..');
const faces = join(projectDirectory, SKY_BOX_SOURCE_DIRECTORY);
const manifest = JSON.parse(readFileSync(join(faces, 'manifest.json'), 'utf8')) as {
	sources: Record<string, string>;
};
const { sourceDirectory } = installedCesium(projectDirectory);
const original = (face: string) =>
	join(sourceDirectory, SKY_BOX_PUBLISHED_DIRECTORY, `tycho2t3_80_${face}.jpg`);

// Width and height of a lossy WebP: two 14-bit little-endian fields after the VP8 frame tag.
function lossyWebpSize(file: Buffer) {
	expect(file.toString('latin1', 0, 4)).toBe('RIFF');
	expect(file.toString('latin1', 8, 16)).toBe('WEBPVP8 ');
	return { width: file.readUInt16LE(26) & 0x3fff, height: file.readUInt16LE(28) & 0x3fff };
}

describe('sky box faces', () => {
	it('are the faces the scene asks for, at the resolution of the originals', () => {
		const requested: string[] = [];
		createSkyBox({
			buildModuleUrl: (path: string) => path,
			SkyBox: class {
				constructor(options: { sources: Record<string, string> }) {
					requested.push(...Object.values(options.sources));
				}
			}
		} as unknown as CesiumModule);

		expect(requested).toHaveLength(6);
		for (const path of requested) {
			const name = path.slice(`${SKY_BOX_PUBLISHED_DIRECTORY}/`.length);
			expect(lossyWebpSize(readFileSync(join(faces, name))), name).toEqual({
				width: 1024,
				height: 1024
			});
		}
	});

	it('weigh at most half of the JPEG faces they replace', () => {
		const size = (path: string) => statSync(path).size;
		const jpeg = Object.keys(manifest.sources).reduce((sum, face) => sum + size(original(face)), 0);
		const webp = readdirSync(faces)
			.filter((name) => name.endsWith('.webp'))
			.reduce((sum, name) => sum + size(join(faces, name)), 0);

		expect(webp / jpeg).toBeLessThanOrEqual(0.5);
	});

	it('were made from the images the installed Cesium ships', () => {
		for (const [face, expected] of Object.entries(manifest.sources)) {
			const actual = createHash('sha256')
				.update(readFileSync(original(face)))
				.digest('hex');
			expect(actual, `${face}: run npm run sky-box:build and review the result`).toBe(expected);
		}
	});

	it("are published in place of Cesium's own, which are not published", () => {
		const { skyBoxDirectory } = readCesiumAssets(projectDirectory);
		const published = publishedCesiumFiles(sourceDirectory, skyBoxDirectory)
			.map(({ name }) => name)
			.filter((name) => name.startsWith(`${SKY_BOX_PUBLISHED_DIRECTORY}/`));

		expect(published).toEqual(
			['mx', 'my', 'mz', 'px', 'py', 'pz'].map(
				(face) => `${SKY_BOX_PUBLISHED_DIRECTORY}/tycho2t3_80_${face}.webp`
			)
		);
	});
});
