import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime';
import type { NextRouter } from 'next/router';
import type { ReactNode } from 'react';
import { DEFAULT_LOCALE, LOCALES } from '../i18n/locales';

// Pages Router components read the router from this context; a static render has none of its own.
export function TestRouter({
	pathname,
	query = {},
	locale,
	asPath,
	children
}: {
	pathname: string;
	query?: NextRouter['query'];
	locale?: string;
	/** The visited address, where it differs from the page's route. */
	asPath?: string;
	children: ReactNode;
}) {
	const search = new URLSearchParams(query as Record<string, string>).toString();
	const router = {
		pathname,
		route: pathname,
		query,
		asPath: asPath ?? (search ? `${pathname}?${search}` : pathname),
		basePath: '',
		...(locale === undefined
			? {}
			: { locale, locales: [...LOCALES], defaultLocale: DEFAULT_LOCALE, domainLocales: undefined }),
		isReady: true,
		isFallback: false,
		isPreview: false,
		isLocaleDomain: false,
		push: async () => true,
		replace: async () => true,
		reload: () => {},
		back: () => {},
		forward: () => {},
		prefetch: async () => {},
		beforePopState: () => {},
		events: { on: () => {}, off: () => {}, emit: () => {} }
	} satisfies NextRouter;

	return <RouterContext.Provider value={router}>{children}</RouterContext.Provider>;
}
