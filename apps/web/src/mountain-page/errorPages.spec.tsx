import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../i18n/LocaleContext';
import type { Locale } from '../i18n/locales';
import NotFoundPage from '../pages/404';
import ServerErrorPage from '../pages/500';
import { PAGE_COPY } from './pageCopy';

vi.mock('next/head', () => ({
	default: ({ children }: { children: ReactNode }) => <>{children}</>
}));
vi.mock('./ErrorView', () => ({
	ErrorView: ({ content }: { content: { title: string; message: string } }) => (
		<p>{`${content.title}|${content.message}`}</p>
	)
}));

const render = (locale: Locale, page: ReactNode) =>
	renderToStaticMarkup(<LocaleProvider value={locale}>{page}</LocaleProvider>);

describe.each(['en', 'es'] as const)('the error pages in %s', (locale) => {
	it('write the not-found page in the language of the address, out of the index', () => {
		const html = render(locale, <NotFoundPage />);

		expect(html).toContain(PAGE_COPY[locale].notFound.title);
		expect(html).toContain('<meta name="robots" content="noindex, nofollow"/>');
		expect(html).not.toContain('canonical');
	});

	it('write the server-error page in the language of the address, out of the index', () => {
		const html = render(locale, <ServerErrorPage />);

		expect(html).toContain(PAGE_COPY[locale].serverError.message);
		expect(html).toContain(`<title>${PAGE_COPY[locale].serverError.title} · SerendiPeak</title>`);
		expect(html).toContain('<meta name="robots" content="noindex, nofollow"/>');
		expect(html).not.toContain('canonical');
	});
});

describe('the server-error copy', () => {
	it('is Spanish for Spanish and English for English, and offers a retry', () => {
		expect(PAGE_COPY.es.serverError.title).toBe('Algo salió mal');
		expect(PAGE_COPY.en.serverError.title).toBe('Something went wrong');
		expect(PAGE_COPY.es.serverError.retryable).toBe(true);
	});
});
