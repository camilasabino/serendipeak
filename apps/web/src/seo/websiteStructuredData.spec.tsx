import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { websiteJsonLd, websiteStructuredData } from './websiteStructuredData';

describe('websiteStructuredData', () => {
	it('describes the site with only its name, configured URL and language', () => {
		expect(JSON.parse(websiteJsonLd('https://serendipeak.example'))).toEqual({
			'@context': 'https://schema.org',
			'@type': 'WebSite',
			name: 'SerendiPeak',
			url: 'https://serendipeak.example/',
			inLanguage: 'en'
		});
	});

	it('names the Spanish home page and language for Spanish', () => {
		expect(JSON.parse(websiteJsonLd('https://serendipeak.example', 'es'))).toMatchObject({
			url: 'https://serendipeak.example/es',
			inLanguage: 'es'
		});
	});

	it('offers no site search action', () => {
		expect(websiteJsonLd('https://serendipeak.example', 'es')).not.toContain('SearchAction');
	});

	it('renders one JSON-LD script', () => {
		const html = renderToStaticMarkup(websiteStructuredData('https://serendipeak.example'));

		expect(html.match(/<script type="application\/ld\+json">/g)).toHaveLength(1);
	});

	it('publishes nothing without a configured origin', () => {
		expect(websiteStructuredData(null)).toBeNull();
	});
});
