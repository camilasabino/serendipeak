import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { scaleSpecForStage, WIDE_STAGE_PX, WRAPPED_CREDITS_STAGE_PX } from '../globe/scaleBar';
import { ScaleBar } from './ScaleBar';

const render = (reading: Parameters<typeof ScaleBar>[0]['reading']) =>
	renderToStaticMarkup(<ScaleBar reading={reading} />);

describe('ScaleBar', () => {
	it('words the reading and draws a bar as wide as it', () => {
		const html = render({ meters: 2000, system: 'metric', widthPx: 96.4 });

		expect(html).toContain('2 km');
		expect(html).toContain('width="96"');
		expect(html).toContain('viewBox="0 0 96 8"');
	});

	it('names the label for assistive technology and hides the drawing', () => {
		const html = render({ meters: 500, system: 'metric', widthPx: 80 });

		expect(html).toMatch(/Scale:<\/span> 500 m/);
		expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
	});

	it('keeps a drawable bar for a very short reading', () => {
		expect(render({ meters: 1, system: 'metric', widthPx: 0.2 })).toContain('width="2"');
	});

	it('renders nothing, and no placeholder, while the scale is unavailable', () => {
		expect(render(undefined)).toBe('');
	});

	it('is drawn where the view is sampled', () => {
		const middle = scaleSpecForStage(WRAPPED_CREDITS_STAGE_PX);
		const wide = scaleSpecForStage(WIDE_STAGE_PX);
		const narrow = scaleSpecForStage(WRAPPED_CREDITS_STAGE_PX - 1);
		const html = render({ meters: 2000, system: 'metric', widthPx: 96 });

		expect(html).toContain(`--scale-inset:${middle.insetPx}px`);
		expect(html).toContain(`--scale-inset-wide:${wide.insetPx}px`);
		expect(html).toContain(`--scale-bottom:${middle.bottomPx}px`);
		expect(html).toContain(`--scale-bottom-narrow:${narrow.bottomPx}px`);
	});

	it('switches to the narrow and the wide offsets at the same stage widths the sampler uses', () => {
		const css = readFileSync(new URL('./ScaleBar.module.css', import.meta.url), 'utf8');

		expect(css).toContain(`@container (max-width: ${WRAPPED_CREDITS_STAGE_PX - 0.02}px)`);
		expect(css).toContain(`@container (min-width: ${WIDE_STAGE_PX}px)`);
	});
});
