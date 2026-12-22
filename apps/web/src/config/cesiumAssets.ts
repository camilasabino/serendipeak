import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';

export const CESIUM_ASSET_DIRECTORIES = ['Workers', 'ThirdParty', 'Assets', 'Widgets'] as const;

export interface CesiumAssets {
	/** The installed package's prebuilt files, which hold CESIUM_ASSET_DIRECTORIES. */
	sourceDirectory: string;
	/** Changes with the Cesium version and with any byte or name among the published files. */
	revision: string;
	/** Where the site serves them, with a trailing slash, as CESIUM_BASE_URL expects. */
	baseUrl: string;
}

function filesUnder(directory: string): string[] {
	return readdirSync(directory, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name));
}

// The files are served as immutable for a year, so their address has to follow their content: a
// version alone would miss a patched package or a change to the list of published directories.
export function cesiumAssetsRevision(version: string, sourceDirectory: string): string {
	const hash = createHash('sha256');
	const files = CESIUM_ASSET_DIRECTORIES.flatMap((name) => filesUnder(join(sourceDirectory, name)))
		.map((path) => ({ path, name: relative(sourceDirectory, path).split(sep).join('/') }))
		.sort((a, b) => (a.name < b.name ? -1 : 1));

	for (const { path, name } of files) {
		const content = readFileSync(path);
		hash.update(`${name}\0${content.length}\0`);
		hash.update(content);
	}

	return `${version}-${hash.digest('hex').slice(0, 12)}`;
}

export function readCesiumAssets(projectDirectory: string): CesiumAssets {
	const require = createRequire(join(projectDirectory, 'package.json'));
	const manifest = require.resolve('cesium/package.json');
	const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string };
	const sourceDirectory = join(dirname(manifest), 'Build', 'Cesium');
	const revision = cesiumAssetsRevision(version, sourceDirectory);

	return { sourceDirectory, revision, baseUrl: `/cesium/${revision}/` };
}
