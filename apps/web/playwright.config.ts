import { defineConfig } from '@playwright/test';
import {
	LANGUAGES_OFF_WEB_PORT,
	LANGUAGES_PUBLIC_WEB_PORT,
	SITE_ORIGIN,
	STUB_API_PORT,
	WEB_PORT
} from './e2e/support/ports';

// The main server releases Spanish as hidden. SSR_LOCALE_STAGE=public runs the same suites against
// a launched language, which the preview coverage does on request.
const MAIN_SERVER_STAGE = process.env.SSR_LOCALE_STAGE === 'public' ? 'public' : 'hidden';

// WebGL scene tests live in playwright.webgl.config.ts: they need a different build and server.
export default defineConfig({
	testDir: './e2e',
	testIgnore: /webgl\//,
	workers: 1,
	use: { baseURL: `http://127.0.0.1:${WEB_PORT}` },
	projects: [
		{ name: 'ssr', testMatch: /ssr\/.*\.spec\.ts/, use: { browserName: 'chromium' } },
		{ name: 'nogl', grep: /@nogl/, use: { browserName: 'chromium' } }
	],
	webServer: [
		{
			command: 'node e2e/stub-api/server.mjs',
			url: `http://127.0.0.1:${STUB_API_PORT}/__control/requests`,
			env: { STUB_API_PORT: String(STUB_API_PORT) }
		},
		{
			// The build must have inlined NEXT_PUBLIC_API_BASE_URL for the stub (npm run test:ssr).
			command: `next start --hostname 127.0.0.1 --port ${WEB_PORT}`,
			url: `http://127.0.0.1:${WEB_PORT}/`,
			// Read per request on the server, so they need no build of their own.
			env: { SITE_ORIGIN: SITE_ORIGIN, LOCALE_STAGE_ES: MAIN_SERVER_STAGE }
		},
		{
			command: `next start --hostname 127.0.0.1 --port ${LANGUAGES_OFF_WEB_PORT}`,
			url: `http://127.0.0.1:${LANGUAGES_OFF_WEB_PORT}/`,
			// Blank rather than absent, so a value in the shell that runs the suite cannot leak in.
			env: { SITE_ORIGIN: SITE_ORIGIN, LOCALE_STAGE_ES: '' }
		},
		{
			command: `next start --hostname 127.0.0.1 --port ${LANGUAGES_PUBLIC_WEB_PORT}`,
			url: `http://127.0.0.1:${LANGUAGES_PUBLIC_WEB_PORT}/`,
			env: { SITE_ORIGIN: SITE_ORIGIN, LOCALE_STAGE_ES: 'public' }
		}
	]
});
