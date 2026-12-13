import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../i18n/LocaleContext';
import type { Locale } from '../i18n/locales';
import { TestRouter } from '../test/TestRouter';
import { LanguageSelector } from './LanguageSelector';

function render(locale: Locale, pathname = '/atlas', query = {}, asPath?: string): string {
	return renderToStaticMarkup(
		<TestRouter pathname={pathname} query={query} locale={locale} asPath={asPath}>
			<LocaleProvider value={locale}>
				<LanguageSelector choices={['en', 'es']} />
			</LocaleProvider>
		</TestRouter>
	);
}

const linksOf = (html: string) =>
	[...html.matchAll(/<a [^>]*>[^<]*<\/a>/g)].map((match) => match[0]);

describe('LanguageSelector', () => {
	// The build defines this when the app is configured with languages; Link adds no prefix without it.
	beforeAll(() => {
		vi.stubEnv('__NEXT_I18N_SUPPORT', 'true');
	});
	afterAll(() => {
		vi.unstubAllEnvs();
	});

	it('is a group named in the page language, of links named in their own', () => {
		const html = render('es');
		const [english, spanish] = linksOf(html);

		expect(html).toContain('role="group" aria-label="Idioma"');
		expect(english).toMatch(/lang="en"[^>]*hrefLang="en"[^>]*aria-label="English"[^>]*>EN</);
		expect(spanish).toMatch(/lang="es"[^>]*hrefLang="es"[^>]*aria-label="Español"[^>]*>ES</);
	});

	it('marks the language of the page as the current choice', () => {
		const [english, spanish] = linksOf(render('es'));

		expect(english).not.toContain('aria-current');
		expect(spanish).toContain('aria-current="true"');
	});

	it('links to the same page and query in each language', () => {
		const [english, spanish] = linksOf(render('en', '/atlas', { region: 'andes', sort: 'name' }));

		expect(english).toContain('href="/atlas?region=andes&amp;sort=name"');
		expect(spanish).toContain('href="/es/atlas?region=andes&amp;sort=name"');
	});

	it('keeps the mountain of a mountain page', () => {
		const [english, spanish] = linksOf(render('es', '/mountains/aconcagua'));

		expect(english).toContain('href="/mountains/aconcagua"');
		expect(spanish).toContain('href="/es/mountains/aconcagua"');
	});

	it('renders the not-found page with its own route, which the server and browser share', () => {
		const [english, spanish] = linksOf(render('es', '/404', {}, '/no-such-page'));

		expect(english).toContain('href="/404"');
		expect(spanish).toContain('href="/es/404"');
	});

	it('renders the server-error page with its own route, as the not-found page does', () => {
		const [english, spanish] = linksOf(render('es', '/500', {}, '/mountains/aconcagua'));

		expect(english).toContain('href="/500"');
		expect(spanish).toContain('href="/es/500"');
	});
});
