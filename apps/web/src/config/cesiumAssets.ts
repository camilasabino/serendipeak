import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, relative, sep } from 'node:path';

export const CESIUM_ASSET_DIRECTORIES = ['Workers', 'ThirdParty', 'Assets', 'Widgets'] as const;

// Cesium's sky box faces are about 850 KiB of JPEG. Their place in the published tree is taken by a
// lighter encoding of the same images, kept in SKY_BOX_SOURCE_DIRECTORY and built by
// scripts/build-sky-box.mjs.
export const SKY_BOX_PUBLISHED_DIRECTORY = 'Assets/Textures/SkyBox';
export const SKY_BOX_SOURCE_DIRECTORY = 'assets/sky-box';

export interface CesiumAssets {
	/** The installed package's prebuilt files, which hold CESIUM_ASSET_DIRECTORIES. */
	sourceDirectory: string;
	/** The repository's own sky box faces, published in place of the package's. */
	skyBoxDirectory: string;
	/** Changes with the Cesium version and with any byte or name among the published files. */
	revision: string;
	/** Where the site serves them, with a trailing slash, as CESIUM_BASE_URL expects. */
	baseUrl: string;
}

export interface PublishedFile {
	/** Where the file is read from. */
	path: string;
	/** Where the site serves it, relative to the revision's directory, with `/` separators. */
	name: string;
}

function filesUnder(directory: string): string[] {
	return readdirSync(directory, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name));
}

/** Every file the site serves under the revision, by name. */
export function publishedCesiumFiles(
	sourceDirectory: string,
	skyBoxDirectory: string
): PublishedFile[] {
	const cesium = CESIUM_ASSET_DIRECTORIES.flatMap((name) => filesUnder(join(sourceDirectory, name)))
		.map((path) => ({ path, name: relative(sourceDirectory, path).split(sep).join('/') }))
		.filter(({ name }) => !name.startsWith(`${SKY_BOX_PUBLISHED_DIRECTORY}/`));
	// The directory also holds the manifest and the notes that explain the faces.
	const skyBox = filesUnder(skyBoxDirectory)
		.filter((path) => path.endsWith('.webp'))
		.map((path) => ({ path, name: `${SKY_BOX_PUBLISHED_DIRECTORY}/${basename(path)}` }));

	return [...cesium, ...skyBox].sort((a, b) => (a.name < b.name ? -1 : 1));
}

// The files are served as immutable for a year, so their address has to follow their content: a
// version alone would miss a patched package or a change to the list of published directories.
export function cesiumAssetsRevision(
	version: string,
	sourceDirectory: string,
	skyBoxDirectory: string
): string {
	const hash = createHash('sha256');

	for (const { path, name } of publishedCesiumFiles(sourceDirectory, skyBoxDirectory)) {
		const content = readFileSync(path);
		hash.update(`${name}\0${content.length}\0`);
		hash.update(content);
	}

	return `${version}-${hash.digest('hex').slice(0, 12)}`;
}

/** The installed package's prebuilt files and version, without needing the sky box faces. */
export function installedCesium(projectDirectory: string): {
	version: string;
	sourceDirectory: string;
} {
	const require = createRequire(join(projectDirectory, 'package.json'));
	const manifest = require.resolve('cesium/package.json');
	const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string };

	return { version, sourceDirectory: join(dirname(manifest), 'Build', 'Cesium') };
}

export function readCesiumAssets(projectDirectory: string): CesiumAssets {
	const { version, sourceDirectory } = installedCesium(projectDirectory);
	const skyBoxDirectory = join(projectDirectory, SKY_BOX_SOURCE_DIRECTORY);
	const revision = cesiumAssetsRevision(version, sourceDirectory, skyBoxDirectory);

	return { sourceDirectory, skyBoxDirectory, revision, baseUrl: `/cesium/${revision}/` };
}
