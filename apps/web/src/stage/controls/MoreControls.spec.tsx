import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MoreControls } from './MoreControls';

const render = (folded: boolean) =>
	renderToStaticMarkup(
		<MoreControls folded={folded}>
			<button type="button">Tool</button>
		</MoreControls>
	);

describe('MoreControls', () => {
	it('leaves the controls in the toolbar where there is room for them', () => {
		expect(render(false)).toBe('<button type="button">Tool</button>');
	});

	it('starts folded behind a button that names and controls the group', () => {
		const html = render(true);
		const [, id] = /aria-expanded="false" aria-controls="([^"]+)"/.exec(html) ?? [];

		expect(id).toBeTruthy();
		expect(html).toContain('More controls');
		expect(html).toMatch(new RegExp(`id="${id}"[^>]*hidden=""[^>]*><button type="button">Tool`));
	});

	it('declares the group as something marks laid over the map keep clear of', () => {
		expect(render(true)).toContain('data-stage-obstacle=""');
	});
});
