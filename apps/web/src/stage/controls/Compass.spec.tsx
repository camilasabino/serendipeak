import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Compass } from './Compass';

const render = (headingDegrees: number | undefined) =>
	renderToStaticMarkup(<Compass headingDegrees={headingDegrees} />);

describe('Compass', () => {
	it('speaks the integer heading and the eight-point direction', () => {
		expect(render(0)).toContain('Compass. Looking 0 degrees north.');
		expect(render(42)).toContain('Compass. Looking 42 degrees northeast.');
		expect(render(270)).toContain('Compass. Looking 270 degrees west.');
	});

	it('shows the bearing as a visual readout hidden from assistive technology', () => {
		const html = render(135);

		// A tape on a wide stage and a dial on a narrow one; the styles show one of them.
		const drawings = html.match(/<div[^>]*aria-hidden="true">.*?<\/div>/g)!;
		expect(drawings).toHaveLength(2);
		expect(drawings[0]).toContain('>135° SE</b>');
		expect(drawings[1]).toContain('>SE</b>');
		expect(drawings[1]).toContain('>135°</span>');
	});

	it('turns the rose against the heading so north stays where the world is', () => {
		expect(render(90)).toContain('rotate(-90deg)');
		expect(render(0)).toContain('rotate(0deg)');
	});

	it('hides both drawings from assistive technology', () => {
		const spoken = render(10).replace(/<div[^>]*aria-hidden="true">.*?<\/div>/g, '');

		expect(spoken).not.toContain('<svg');
		expect(spoken).toMatch(/^<div[^>]*><p[^>]*>Compass\. Looking 10 degrees north\.<\/p><\/div>$/);
	});

	it('is not interactive', () => {
		const html = render(10);

		expect(html).not.toMatch(/<(button|a|input)[\s>]/);
		expect(html).not.toMatch(/tabindex|onclick|role="button"/i);
	});

	it.each([undefined, Number.NaN])('renders nothing for an unavailable heading (%s)', (heading) => {
		expect(render(heading)).toBe('');
	});
});
