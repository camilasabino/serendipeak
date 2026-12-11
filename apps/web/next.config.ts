import type { NextConfig } from 'next';
import { headerRulesForEnvironment } from './src/config/securityHeaders';
import { DEFAULT_LOCALE, LOCALES } from './src/i18n/locales';

const nextConfig: NextConfig = {
	reactStrictMode: true,
	// The language comes from the address alone: a visitor's browser settings never redirect them.
	i18n: { locales: [...LOCALES], defaultLocale: DEFAULT_LOCALE, localeDetection: false },
	// Lets the browser suite build and serve without touching the production build in .next.
	// Always defined, so the bundler folds the diagnostics branch away when the flag is off.
	env: { NEXT_PUBLIC_E2E_DIAGNOSTICS: process.env.NEXT_PUBLIC_E2E_DIAGNOSTICS ?? '' },
	// The development server needs eval and websockets that a production policy would block.
	// headers() runs at build time; next start serves the list frozen into the build.
	async headers() {
		return headerRulesForEnvironment(process.env);
	},
	distDir: process.env.NEXT_DIST_DIR ?? '.next'
};

export default nextConfig;
