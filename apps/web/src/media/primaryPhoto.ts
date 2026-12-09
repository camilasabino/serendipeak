import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import { PHOTO_COPY } from './photoCopy';

export function photoAlt(mountainName: string, locale: Locale = DEFAULT_LOCALE): string {
	return PHOTO_COPY[locale].alt(mountainName);
}

export function isPhotoHidden(failedSource: string | undefined, source: string): boolean {
	return failedSource === source;
}
