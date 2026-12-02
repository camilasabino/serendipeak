import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { textsOf } from '../mountain-page/test-support/markup';
import type { StageMode } from './stageMode';
import { StageModeSwitch } from './StageModeSwitch';

function render(mode: StageMode): string {
	return renderToStaticMarkup(<StageModeSwitch mode={mode} onChange={() => undefined} />);
}

describe('StageModeSwitch', () => {
	it('is one labelled group of two native buttons, reachable by keyboard', () => {
		const html = render('terrain');

		expect(html).toMatch(/<div[^>]*role="group"[^>]*aria-label="Stage view"/);
		expect(textsOf(html, 'button')).toEqual(['3D', 'Topo']);
		expect(html.match(/type="button"/g)).toHaveLength(2);
		expect(html).not.toContain('tabindex');
	});

	it('names each view so its visible text is part of the name', () => {
		const html = render('terrain');

		expect(html).toContain('aria-label="3D terrain"');
		expect(html).toContain('aria-label="Topo map"');
	});

	it.each([
		['terrain', '3D terrain'],
		['topo', 'Topo map']
	] as const)('marks %s as the pressed view', (mode, label) => {
		const pressed = [...render(mode).matchAll(/aria-pressed="true"[^>]*aria-label="([^"]+)"/g)];

		expect(pressed.map((match) => match[1])).toEqual([label]);
	});

	it('calls the atlas’s views Globe and Topo, each name holding its visible text', () => {
		const html = renderToStaticMarkup(
			<StageModeSwitch subject="atlas" mode="terrain" onChange={() => undefined} />
		);

		expect(textsOf(html, 'button')).toEqual(['Globe', 'Topo']);
		expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="3D globe"/);
		expect(html).toContain('aria-label="Topo map"');
	});

	it('is an obstacle the marks laid over the 3D stage keep clear of', () => {
		expect(render('terrain')).toContain('data-stage-obstacle=""');
	});
});
