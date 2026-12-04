import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { textsOf } from '../mountain-page/test-support/markup';
import { StageLoader } from './StageLoader';

describe('StageLoader', () => {
	it('shows the mark, the contours, the name and what the stage is preparing', () => {
		const html = renderToStaticMarkup(<StageLoader label="Preparing the atlas..." />);

		expect(html).toContain('<svg');
		expect(textsOf(html, 'p')).toEqual(['SerendiPeak', 'Preparing the atlas...']);
		expect(html).not.toContain('role=');
	});

	it('is a live region itself where it is asked to be', () => {
		expect(renderToStaticMarkup(<StageLoader label="Loading" role="status" />)).toMatch(
			/<div[^>]*role="status"[^>]*><svg/
		);
	});
});
