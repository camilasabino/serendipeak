import type { MountainApi } from '../api/MountainApi';
import type { Locale } from '../i18n/locales';
import { failedLoad, foundLoad, NO_STORE, type PageLoad } from './pageModel';
import type { MountainPageModel } from './applyPageLoad';

// The daily identity changes at midnight UTC and the backend answers `no-store` on every outcome,
// so the page must not be cached by a shared cache either, errors included.
export async function loadDailyPage(
	api: MountainApi,
	locale?: Locale
): Promise<PageLoad<MountainPageModel>> {
	const result = await api.getDailyMountain(locale);
	if (result.kind === 'found') {
		return foundLoad({ kind: 'daily', daily: result.daily }, NO_STORE);
	}

	return failedLoad(result.kind, NO_STORE);
}
