import { describe, expect, it } from 'vitest';
import type { CesiumModule } from './CesiumModule';
import { createSkyBox } from './skyBox';

class FakeSkyBox {
	constructor(readonly options: { sources: Record<string, string> }) {}
}

const cesium = {
	buildModuleUrl: (path: string) => `https://site.test/cesium/rev/${path}`,
	SkyBox: FakeSkyBox
} as unknown as CesiumModule;

describe('createSkyBox', () => {
	it('puts each face on the axis Cesium gives it in SkyBox.createEarthSkyBox', () => {
		const { sources } = (createSkyBox(cesium) as unknown as FakeSkyBox).options;
		const url = (face: string) =>
			`https://site.test/cesium/rev/Assets/Textures/SkyBox/tycho2t3_80_${face}.webp`;

		expect(sources).toEqual({
			positiveX: url('px'),
			negativeX: url('mx'),
			positiveY: url('py'),
			negativeY: url('my'),
			positiveZ: url('pz'),
			negativeZ: url('mz')
		});
	});
});
