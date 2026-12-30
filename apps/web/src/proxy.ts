import { NextResponse, type NextRequest } from 'next/server';
import { readLocaleStages } from './i18n/availability';
import { localeAccess } from './i18n/localeAccess';
import { hasPreviewSession } from './editorial/preview/previewSession';
import { DEFAULT_LOCALE } from './i18n/locales';

// Next resolves the locale before this runs: `nextUrl.locale` is the language whatever the case of
// its prefix, and `nextUrl.pathname` is the path without it, for page and data requests alike.
export function proxy(request: NextRequest): NextResponse {
	const { locale, pathname } = request.nextUrl;
	const access = localeAccess(
		locale,
		pathname,
		readLocaleStages(process.env),
		hasPreviewSession(request.cookies)
	);

	if (access === 'not-found') {
		const notFound = request.nextUrl.clone();
		notFound.locale = DEFAULT_LOCALE;
		notFound.pathname = '/404';

		// Whether a language is served changes with a restart, so the answer must not outlive it.
		const response = NextResponse.rewrite(notFound, { status: 404 });
		response.headers.set('Cache-Control', 'no-store');

		return response;
	}

	const response = NextResponse.next();
	if (access === 'serve-unindexed' || access === 'serve-private') {
		response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	}
	if (access === 'serve-private') {
		response.headers.set('Cache-Control', 'private, no-store');
	}

	return response;
}

export const config = {
	// Pages and their data requests; build assets, Cesium's files and images never need a locale.
	matcher: [
		'/',
		'/((?!_next/static|_next/image|cesium/|brand/|about/|fonts/|relief/|favicon\\.).*)'
	]
};
