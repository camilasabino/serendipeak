import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DailyMountain, Mountain } from '../api/contract';
import { formatElevation } from '../formatElevation';
import { contractFixture } from '../api/test-support/contractFixtures';
import type { LanguageAlternate } from '../seo/languageLinks';
import {
	BRAND_IMAGE_PATH,
	MOUNTAIN_CARD_PATH,
	mountainCanonicalUrl,
	mountainDescription,
	mountainShare,
	socialDescriptorFor,
	socialTags
} from './socialMetadata';

const MAX_SOCIAL_IMAGE_BYTES = 300_000;
const ORIGIN = 'https://serendipeak.example';
const complete = contractFixture('mountain-complete.json') as Mountain;
const minimal = contractFixture('mountain-minimal.json') as Mountain;
const daily = contractFixture('daily-mountain.json') as DailyMountain;

const publicDomain = {
	license: 'CC0 1.0',
	licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/'
};

function tagsOf(mountain: Mountain, origin: string | null = ORIGIN): string {
	const descriptor = socialDescriptorFor({ kind: 'mountain', mountain }, origin);

	return renderToStaticMarkup(<>{descriptor && socialTags(descriptor)}</>);
}

function spanishTagsOf(mountain: Mountain, alternates: LanguageAlternate[] = []): string {
	const descriptor = socialDescriptorFor({ kind: 'mountain', mountain }, ORIGIN, 'es');

	return renderToStaticMarkup(<>{descriptor && socialTags(descriptor, 'es', alternates)}</>);
}

function contentOf(html: string, attribute: 'name' | 'property', key: string): string | undefined {
	const tag = new RegExp(`<meta ${attribute}="${key}" content="([^"]*)"`).exec(html);

	return tag?.[1]?.replaceAll('&amp;', '&');
}

describe('canonical URL', () => {
	it('is the absolute permanent address of the current slug', () => {
		const html = tagsOf({ ...complete, slug: 'aconcagua-renamed' });

		expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/mountains/aconcagua-renamed"/>`);
		expect(contentOf(html, 'property', 'og:url')).toBe(`${ORIGIN}/mountains/aconcagua-renamed`);
	});

	it('is omitted, with the URLs derived from it, when no valid origin is configured', () => {
		const html = tagsOf(complete, null);

		expect(html).not.toContain('rel="canonical"');
		expect(html).not.toContain('og:url');
		expect(html).not.toContain(BRAND_IMAGE_PATH);
		expect(html).not.toContain(MOUNTAIN_CARD_PATH);
		expect(html).not.toContain('og:image');
		expect(html).not.toContain('twitter:image');
		expect(contentOf(html, 'property', 'og:title')).toBeDefined();
	});

	it('names the homepage, not the featured mountain, on the daily page', () => {
		const descriptor = socialDescriptorFor({ kind: 'daily', daily }, ORIGIN);

		expect(descriptor?.canonicalUrl).toBe(`${ORIGIN}/`);
	});
});

describe('private and failed pages', () => {
	it('publish no metadata for a preview', () => {
		expect(
			socialDescriptorFor({ kind: 'mountain', mountain: complete, preview: true }, ORIGIN)
		).toBeNull();
	});

	it.each(['not-found', 'unreachable', 'no-eligible-mountains', 'api-error'] as const)(
		'publish no metadata for %s',
		(reason) => {
			expect(socialDescriptorFor({ kind: 'error', reason }, ORIGIN)).toBeNull();
		}
	);
});

describe('daily page metadata', () => {
	it('is site-level and carries nothing of the day’s mountain', () => {
		const descriptor = socialDescriptorFor({ kind: 'daily', daily }, ORIGIN);
		const html = renderToStaticMarkup(<>{descriptor && socialTags(descriptor)}</>);

		expect(contentOf(html, 'property', 'og:title')).toBe('SerendiPeak');
		expect(contentOf(html, 'property', 'og:url')).toBe(`${ORIGIN}/`);
		expect(contentOf(html, 'property', 'og:image')).toBe(`${ORIGIN}${BRAND_IMAGE_PATH}`);
		expect(contentOf(html, 'property', 'og:image:width')).toBe('1200');
		expect(contentOf(html, 'name', 'twitter:card')).toBe('summary');
		expect(html).not.toContain(MOUNTAIN_CARD_PATH);
		expect(html).not.toContain(daily.mountain.name);
		expect(html).not.toContain(daily.mountain.slug);
	});
});

describe('mountain description', () => {
	it('is the curated summary', () => {
		expect(mountainDescription({ ...complete, summary: 'A tall  peak.\n' })).toBe('A tall peak.');
	});

	it('is cut at a word boundary with an ellipsis when long', () => {
		const description = mountainDescription({ ...complete, summary: 'word '.repeat(80) });

		expect(description.length).toBeLessThanOrEqual(200);
		expect(description).toMatch(/word…$/);
	});

	it('is built only from curated fields without a summary', () => {
		const description = mountainDescription({ ...complete, summary: undefined });

		expect(description).toBe(
			`${complete.name} rises 6,961 m in ${complete.region?.name}. Discover it on SerendiPeak.`
		);
	});

	it('falls back to the countries, then the continent', () => {
		const bare = { ...minimal, summary: undefined, region: null } as Mountain;

		expect(
			mountainDescription({ ...bare, countries: [{ code: 'AR', name: 'Argentina' }] })
		).toContain(' in Argentina.');
		expect(mountainDescription({ ...bare, countries: [] })).toContain(
			` in ${bare.continent.name}.`
		);
	});

	it('is deterministic', () => {
		expect(mountainDescription(complete)).toBe(mountainDescription(structuredClone(complete)));
	});
});

describe('social image', () => {
	it('falls back to the illustrated card when the photograph needs attribution', () => {
		const html = tagsOf(complete);

		expect(contentOf(html, 'property', 'og:image')).toBe(`${ORIGIN}${MOUNTAIN_CARD_PATH}`);
		expect(contentOf(html, 'name', 'twitter:image')).toBe(`${ORIGIN}${MOUNTAIN_CARD_PATH}`);
		expect(contentOf(html, 'name', 'twitter:card')).toBe('summary_large_image');
		expect(contentOf(html, 'property', 'og:image:width')).toBe('1200');
		expect(contentOf(html, 'property', 'og:image:height')).toBe('630');
		expect(contentOf(html, 'property', 'og:image:alt')).toMatch(/^SerendiPeak: /);
		expect(contentOf(html, 'name', 'twitter:image:alt')).toMatch(/^SerendiPeak: /);
	});

	it('falls back to the illustrated card for a mountain without any photograph', () => {
		const html = tagsOf({ ...complete, primaryImage: undefined });

		expect(contentOf(html, 'property', 'og:image')).toBe(`${ORIGIN}${MOUNTAIN_CARD_PATH}`);
	});

	it('keeps the mountain’s own title, description and canonical with the illustrated card', () => {
		const html = tagsOf(complete);

		expect(contentOf(html, 'property', 'og:title')).toBe(`${complete.name} (6,961 m)`);
		expect(contentOf(html, 'property', 'og:url')).toBe(`${ORIGIN}/mountains/${complete.slug}`);
	});

	it('serves a 1200x630 PNG under the versioned path', () => {
		const file = readFileSync(
			fileURLToPath(new URL(`../../public${MOUNTAIN_CARD_PATH}`, import.meta.url))
		);

		expect(MOUNTAIN_CARD_PATH).toMatch(/-v\d+\.png$/);
		expect(file.subarray(1, 4).toString('ascii')).toBe('PNG');
		expect(file.readUInt32BE(16)).toBe(1200);
		expect(file.readUInt32BE(20)).toBe(630);
	});

	// WhatsApp drops og:image files over roughly 600 KB and keeps the text-only card, so the
	// limit leaves a wide margin below it.
	it('keeps the illustrated card small enough for WhatsApp link previews', () => {
		const { size } = statSync(
			fileURLToPath(new URL(`../../public${MOUNTAIN_CARD_PATH}`, import.meta.url))
		);

		expect(size).toBeLessThanOrEqual(MAX_SOCIAL_IMAGE_BYTES);
	});

	it('uses a public-domain photograph as a wide card', () => {
		const html = tagsOf({
			...complete,
			primaryImage: {
				...complete.primaryImage!,
				...publicDomain,
				thumbnailUrl: 'https://media.example/page.jpg'
			}
		});

		expect(contentOf(html, 'property', 'og:image')).toBe('https://media.example/page.jpg');
		expect(contentOf(html, 'name', 'twitter:image')).toBe('https://media.example/page.jpg');
		expect(contentOf(html, 'name', 'twitter:card')).toBe('summary_large_image');
		expect(contentOf(html, 'property', 'og:image:alt')).toBe(`Photograph of ${complete.name}`);
		expect(html).not.toContain('og:image:width');
	});
});

describe('tags', () => {
	it('carry the title, description and site name of the page', () => {
		const html = tagsOf(complete);

		expect(contentOf(html, 'property', 'og:type')).toBe('website');
		expect(contentOf(html, 'property', 'og:site_name')).toBe('SerendiPeak');
		expect(contentOf(html, 'property', 'og:title')).toBe(`${complete.name} (6,961 m)`);
		expect(contentOf(html, 'name', 'description')).toBe(mountainDescription(complete));
		expect(contentOf(html, 'property', 'og:description')).toBe(mountainDescription(complete));
		expect(contentOf(html, 'name', 'twitter:title')).toBe(`${complete.name} (6,961 m)`);
	});

	it('all have keys, so client navigation replaces rather than duplicates them', () => {
		const descriptor = socialDescriptorFor({ kind: 'mountain', mountain: complete }, ORIGIN);

		expect(socialTags(descriptor!).every((tag) => tag.key !== null)).toBe(true);
	});
});

describe('Spanish metadata', () => {
	const spanish: Mountain = {
		...complete,
		name: 'Aconcagua',
		summary: 'Montaña más alta fuera de Asia, en los Andes argentinos.',
		contentLocale: 'es'
	};

	it('names the Spanish address as canonical and as og:url, never the English one', () => {
		const html = spanishTagsOf(spanish);

		expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/es/mountains/${spanish.slug}"/>`);
		expect(contentOf(html, 'property', 'og:url')).toBe(`${ORIGIN}/es/mountains/${spanish.slug}`);
		expect(html).not.toContain(`"${ORIGIN}/mountains/`);
	});

	it('writes the title, description and image text in Spanish', () => {
		const html = spanishTagsOf(spanish);

		expect(contentOf(html, 'property', 'og:title')).toBe(
			`Aconcagua (${formatElevation(6961, 'metric', 'es')})`
		);
		expect(contentOf(html, 'property', 'og:description')).toBe(spanish.summary);
		expect(contentOf(html, 'name', 'description')).toBe(spanish.summary);
		expect(contentOf(html, 'property', 'og:image:alt')).toMatch(/^SerendiPeak: el logotipo/);
		expect(contentOf(html, 'property', 'og:image:alt')).not.toBe(
			contentOf(tagsOf(complete), 'property', 'og:image:alt')
		);
	});

	it('describes a mountain without a summary in Spanish', () => {
		expect(mountainDescription({ ...minimal, summary: undefined }, 'es')).toMatch(
			/alcanza .* de altitud en .*Descubre esta montaña en SerendiPeak\.$/
		);
	});

	it('names the language of the page, and the others it is offered in', () => {
		const html = spanishTagsOf(spanish, [
			{ hrefLang: 'en', href: `${ORIGIN}/mountains/${spanish.slug}` },
			{ hrefLang: 'es', href: `${ORIGIN}/es/mountains/${spanish.slug}` },
			{ hrefLang: 'x-default', href: `${ORIGIN}/mountains/${spanish.slug}` }
		]);

		expect(contentOf(html, 'property', 'og:locale')).toBe('es_LA');
		expect(html.match(/property="og:locale:alternate" content="([^"]*)"/g)).toEqual([
			'property="og:locale:alternate" content="en_US"'
		]);
	});

	it('names the English language, with no alternate, when there is no pair', () => {
		const html = tagsOf(complete);

		expect(contentOf(html, 'property', 'og:locale')).toBe('en_US');
		expect(html).not.toContain('og:locale:alternate');
	});

	it('names the Spanish home page for the daily page', () => {
		const descriptor = socialDescriptorFor({ kind: 'daily', daily }, ORIGIN, 'es');

		expect(descriptor?.canonicalUrl).toBe(`${ORIGIN}/es`);
		expect(descriptor?.description).toMatch(/^Descubre una montaña nueva cada día/);
	});

	it('keeps the language-neutral social images on the English origin path', () => {
		const descriptor = socialDescriptorFor({ kind: 'daily', daily }, ORIGIN, 'es');

		expect(descriptor?.image?.url).toBe(`${ORIGIN}${BRAND_IMAGE_PATH}`);
	});

	it('publishes nothing for a Spanish preview or failure', () => {
		expect(
			socialDescriptorFor({ kind: 'mountain', mountain: spanish, preview: true }, ORIGIN, 'es')
		).toBeNull();
		expect(socialDescriptorFor({ kind: 'error', reason: 'not-found' }, ORIGIN, 'es')).toBeNull();
	});
});

describe('share address', () => {
	it.each([
		['en', '/mountains/aconcagua', `${ORIGIN}/mountains/aconcagua`],
		['es', '/es/mountains/aconcagua', `${ORIGIN}/es/mountains/aconcagua`]
	] as const)('is the page of the language it is read in (%s)', (locale, path, canonicalUrl) => {
		expect(mountainShare('aconcagua', ORIGIN, locale)).toEqual({ path, canonicalUrl });
	});

	it('keeps the language-prefixed path when no origin is configured', () => {
		expect(mountainShare('aconcagua', null, 'es')).toEqual({
			path: '/es/mountains/aconcagua',
			canonicalUrl: null
		});
		expect(mountainCanonicalUrl('aconcagua', null, 'es')).toBeNull();
	});

	it('defaults to English', () => {
		expect(mountainShare('aconcagua', ORIGIN).path).toBe('/mountains/aconcagua');
	});
});
