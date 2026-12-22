import type { CesiumModule } from './CesiumModule';

// Orientation and file names follow SkyBox.createEarthSkyBox, whose JPEG faces the build replaces
// with a WebP encoding of the same images. Resolving them like Cesium does keeps them under the
// revisioned base URL, so they are cached as immutable like the rest of its files.
const FACE_URL = 'Assets/Textures/SkyBox/tycho2t3_80_';

export function createSkyBox(cesium: CesiumModule) {
	const face = (name: string) => cesium.buildModuleUrl(`${FACE_URL}${name}.webp`);

	return new cesium.SkyBox({
		sources: {
			positiveX: face('px'),
			negativeX: face('mx'),
			positiveY: face('py'),
			negativeY: face('my'),
			positiveZ: face('pz'),
			negativeZ: face('mz')
		}
	});
}
