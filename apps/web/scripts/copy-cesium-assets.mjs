import { cpSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CESIUM_ASSET_DIRECTORIES, readCesiumAssets } from '../src/config/cesiumAssets.ts';

const projectDirectory = resolve(import.meta.dirname, '..');
const { sourceDirectory, revision } = readCesiumAssets(projectDirectory);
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
	cpSync(from, join(target, name), { recursive: true });
}

console.log(`copy-cesium-assets: ${CESIUM_ASSET_DIRECTORIES.join(', ')} copied to ${target}`);
