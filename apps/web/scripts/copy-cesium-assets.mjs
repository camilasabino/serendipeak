import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
	CESIUM_ASSET_DIRECTORIES,
	publishedCesiumFiles,
	readCesiumAssets
} from '../src/config/cesiumAssets.ts';

const projectDirectory = resolve(import.meta.dirname, '..');
const { sourceDirectory, skyBoxDirectory, revision } = readCesiumAssets(projectDirectory);
const published = join(projectDirectory, 'public', 'cesium');
const target = join(published, revision);

// Rebuilt from scratch so files from a previous Cesium version never survive an upgrade.
rmSync(published, { recursive: true, force: true });

for (const name of CESIUM_ASSET_DIRECTORIES) {
	const from = join(sourceDirectory, name);
	if (!existsSync(from)) {
		console.error(`copy-cesium-assets: missing ${from}`);
		process.exit(1);
	}
}

for (const { path, name } of publishedCesiumFiles(sourceDirectory, skyBoxDirectory)) {
	const to = join(target, name);
	mkdirSync(dirname(to), { recursive: true });
	copyFileSync(path, to);
}

console.log(`copy-cesium-assets: ${CESIUM_ASSET_DIRECTORIES.join(', ')} copied to ${target}`);
