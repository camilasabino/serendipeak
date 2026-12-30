import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ContinentSilhouette } from './ContinentSilhouette';

describe('ContinentSilhouette', () => {
	it.each(['AF', 'AN', 'AS', 'EU', 'NA', 'OC', 'SA'])(
		'draws %s, hidden from the reading',
		(code) => {
			const html = renderToStaticMarkup(<ContinentSilhouette code={code} />);

			expect(html).toContain('aria-hidden="true"');
			expect(html).toMatch(/<path d="M\d+ \d+l[^"]+z"/);
		}
	);

	it('leaves out a continent it has no drawing of', () => {
		expect(renderToStaticMarkup(<ContinentSilhouette code="constructor" />)).toBe('');
	});
});
