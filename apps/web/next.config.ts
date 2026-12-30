import type { NextConfig } from 'next';
import { readCesiumAssets } from './src/config/cesiumAssets';
import { headerRulesForEnvironment } from './src/config/securityHeaders';
import { staticCacheRulesForEnvironment } from './src/config/staticCacheHeaders';
import { DEFAULT_LOCALE, LOCALES } from './src/i18n/locales';

// Every next command runs from this directory, as do the scripts and the production image.
const cesiumAssets = readCesiumAssets(process.cwd());

const nextConfig: NextConfig = {
	reactStrictMode: true,
	// The language comes from the address alone: a visitor's browser settings never redirect them.
	i18n: { locales: [...LOCALES], defaultLocale: DEFAULT_LOCALE, localeDetection: false },
	// Lets the browser suite build and serve without touching the production build in .next.
	// Always defined, so the bundler folds the diagnostics branch away when the flag is off.
	env: {
		NEXT_PUBLIC_E2E_DIAGNOSTICS: process.env.NEXT_PUBLIC_E2E_DIAGNOSTICS ?? '',
		NEXT_PUBLIC_CESIUM_BASE_URL: cesiumAssets.baseUrl
	},
	// The development server needs eval and websockets that a production policy would block.
	// headers() runs at build time; next start serves the list frozen into the build.
	async headers() {
		return [
			...headerRulesForEnvironment(process.env),
			...staticCacheRulesForEnvironment(process.env, cesiumAssets.baseUrl)
		];
	},
	// Link previews and search engines still hold the addresses of the former artwork.
	async redirects() {
		return ['serendipeak-mark', 'serendipeak-mountain-social'].map((name) => ({
			source: `/brand/${name}-v2.png`,
			destination: `/brand/${name}-v3.png`,
			permanent: true
		}));
	},
	distDir: process.env.NEXT_DIST_DIR ?? '.next'
};

export default nextConfig;
