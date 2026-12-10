import { readPublicConfig } from '../config/readPublicConfig';
import { HttpMountainApi } from './HttpMountainApi';
import type { MountainApi } from './MountainApi';

// The base URL is read on first use, not at creation: the shell renders on the server and at build
// time, where pages that never call the API (the prerendered 404 page) must not need it. A missing
// URL then rejects the call that needed it, which its caller already treats as a failure.
export function createBrowserMountainApi(): MountainApi {
	let api: MountainApi | undefined;
	const resolve = (): MountainApi => {
		api ??= new HttpMountainApi({
			baseUrl: readPublicConfig({
				NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL
			}).apiBaseUrl
		});

		return api;
	};

	return {
		getMountain: async (slug, locale) => resolve().getMountain(slug, locale),
		// The browser always honours the HTTP cache; only the server asks for a fresh index.
		getMountainIndex: async (options) => resolve().getMountainIndex({ locale: options?.locale }),
		getDailyMountain: async (locale) => resolve().getDailyMountain(locale),
		getRandomMountain: async (exclude, locale) => resolve().getRandomMountain(exclude, locale)
	};
}
