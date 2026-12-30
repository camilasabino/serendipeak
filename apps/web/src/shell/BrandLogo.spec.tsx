import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BrandSymbol, BrandWordmark } from './BrandLogo';
import { PASS_MARK } from './passMark';

const publicFile = (name: string) =>
	readFileSync(path.resolve(__dirname, '../../public', name), 'utf8');

describe('BrandSymbol', () => {
	it('stays decorative, so the surrounding link or status names it', () => {
		const html = renderToStaticMarkup(<BrandSymbol className="host" />);

		expect(html).toContain('aria-hidden="true"');
		expect(html).toMatch(/class="[^"]*host"/);
		expect(html).not.toMatch(/role=|<title/);
	});

	it('draws the master, massif by massif, without touching a point of it', () => {
		const outlines = [...publicFile('brand/pass.svg').matchAll(/ d="([^"]+)"/g)].map(([, d]) => d);

		expect(outlines).toEqual([PASS_MARK.left, PASS_MARK.right]);
		expect(publicFile('brand/pass.svg')).toContain(
			`viewBox="0 0 ${PASS_MARK.width} ${PASS_MARK.height}"`
		);
	});

	it('uses the same outlines in the favicon, on a basalt tile', () => {
		const favicon = publicFile('brand/pass-favicon.svg');

		expect(favicon).toContain(PASS_MARK.left);
		expect(favicon).toContain(PASS_MARK.right);
		expect(favicon).toMatch(/<rect[^>]*fill="#18171b"/);
	});
});

describe('BrandWordmark', () => {
	it('reads as one word', () => {
		const html = renderToStaticMarkup(<BrandWordmark />);

		// The two halves touch, and there is no other text.
		expect(html).toMatch(/^<span[^>]*>Serendi<span[^>]*>Peak<\/span><\/span>$/);
	});
});
