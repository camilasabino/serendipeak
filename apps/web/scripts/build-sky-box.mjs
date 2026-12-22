import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
	installedCesium,
	SKY_BOX_PUBLISHED_DIRECTORY,
	SKY_BOX_SOURCE_DIRECTORY
} from '../src/config/cesiumAssets.ts';

const projectDirectory = resolve(import.meta.dirname, '..');
const { sourceDirectory } = installedCesium(projectDirectory);
const skyBoxDirectory = join(projectDirectory, SKY_BOX_SOURCE_DIRECTORY);
const manifest = JSON.parse(readFileSync(join(skyBoxDirectory, 'manifest.json'), 'utf8'));
const stem = (face) => `tycho2t3_80_${face}`;

// The faces are only meant to be a lighter encoding of these exact images. Encoding other ones
// would silently change the sky, so a Cesium release that redraws it has to be reviewed by hand.
for (const [face, expected] of Object.entries(manifest.sources)) {
	const path = join(sourceDirectory, SKY_BOX_PUBLISHED_DIRECTORY, `${stem(face)}.jpg`);
	const actual = createHash('sha256').update(readFileSync(path)).digest('hex');
	if (actual !== expected) {
		console.error(`build-sky-box: ${path} is not the image the faces were made from`);
		process.exit(1);
	}
}

for (const face of Object.keys(manifest.sources)) {
	execFileSync(
		'cwebp',
		[
			'-quiet',
			...['-q', String(manifest.quality), '-m', String(manifest.method)],
			join(sourceDirectory, SKY_BOX_PUBLISHED_DIRECTORY, `${stem(face)}.jpg`),
			...['-o', join(skyBoxDirectory, `${stem(face)}.webp`)]
		],
		{ stdio: 'inherit' }
	);
}

console.log(
	`build-sky-box: ${Object.keys(manifest.sources).length} faces written to ${skyBoxDirectory}`
);
