export const IMAGERY_MODES = ['sentinel2', 'world', 'none'] as const;

export type ImageryMode = (typeof IMAGERY_MODES)[number];

export const SENTINEL2_ASSET_ID = 3954;

export const PRODUCTION_IMAGERY_MODE: ImageryMode = 'world';

export type StageSurface = 'public' | 'camera-editor';

export interface ImageryContext {
	surface: StageSurface;
	isDevelopment: boolean;
	/** The host the page was served from, as `location.hostname` gives it. */
	hostname: string;
	configured?: string;
}

// Loopback, private network and mDNS names: a production build served there is only a preview.
const LOCAL_HOSTNAME =
	/^((.+\.)?localhost|.+\.local|\[::1\]|(127|10)(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})$/;

export class InvalidImageryModeError extends Error {
	constructor(value: string) {
		super(
			`NEXT_PUBLIC_CESIUM_IMAGERY_MODE must be one of ${IMAGERY_MODES.join(', ')}, received "${value}".`
		);
		this.name = 'InvalidImageryModeError';
	}
}

export function resolveImageryMode({
	surface,
	isDevelopment,
	hostname,
	configured
}: ImageryContext): ImageryMode {
	// A camera is composed over the imagery readers see in production, wherever the editor runs.
	if (surface === 'camera-editor') {
		return PRODUCTION_IMAGERY_MODE;
	}

	const value = configured?.trim();

	if (!value) {
		return isDevelopment || LOCAL_HOSTNAME.test(hostname) ? 'sentinel2' : PRODUCTION_IMAGERY_MODE;
	}

	const mode = IMAGERY_MODES.find((candidate) => candidate === value);

	if (!mode) {
		throw new InvalidImageryModeError(value);
	}

	return mode;
}

export interface ImageryStatus {
	label: string;
	note?: string;
}

export function imageryStatus(mode: ImageryMode): ImageryStatus {
	switch (mode) {
		case 'sentinel2':
			return { label: 'Imagery: Sentinel-2' };
		case 'none':
			return { label: 'Imagery: None' };
		case 'world':
			return {
				label: 'Imagery: Production',
				note: 'Production imagery · reloads may consume imagery sessions'
			};
	}
}

export interface BaseLayerSources<Layer> {
	sentinel2(): Layer;
	world(): Layer;
}

export function createBaseLayer<Layer>(
	mode: ImageryMode,
	sources: BaseLayerSources<Layer>
): Layer | false {
	switch (mode) {
		case 'sentinel2':
			return sources.sentinel2();
		case 'world':
			return sources.world();
		case 'none':
			return false;
	}
}
