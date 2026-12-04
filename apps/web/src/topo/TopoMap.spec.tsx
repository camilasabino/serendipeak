import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { textsOf } from '../mountain-page/test-support/markup';
import { TopoFailure } from './TopoFailure';
import { TopoMap } from './TopoMap';
import type { MarkerToggle } from '../stage/controls/StageControls';
import type { StageFullscreen } from '../stage/useStageFullscreen';
import type { TopoSummit } from './TopoMapScene';

const SUMMIT: TopoSummit = {
	name: 'Fitz Roy',
	latitude: -49.2712,
	longitude: -73.0432,
	elevationText: '3,405 m'
};

const SHOWN: MarkerToggle = { shown: true, onToggle: () => undefined };
const FULLSCREEN: StageFullscreen = { supported: true, active: false, toggle: () => undefined };

function render(createScene = vi.fn()): string {
	return renderToStaticMarkup(
		<TopoMap
			summit={SUMMIT}
			nearby={[]}
			markerToggle={SHOWN}
			fullscreen={FULLSCREEN}
			onExit={() => undefined}
			onLoadingChange={() => undefined}
			createScene={createScene}
			elevationSource={{ elevationAt: () => Promise.resolve(undefined) }}
		/>
	);
}

describe('TopoMap', () => {
	it('is a region named for the mountain, leaving the loading state to the stage cover', () => {
		const html = render();

		expect(html).toMatch(/role="region"[^>]*aria-label="Topographic map around Fitz Roy"/);
		expect(html).not.toContain('role="status"');
	});

	it('creates no scene and offers no map controls before it is mounted in a browser', () => {
		const createScene = vi.fn();
		const html = render(createScene);

		expect(createScene).not.toHaveBeenCalled();
		expect(html).not.toContain('<button');
		expect(html).not.toMatch(/How to navigate|fullscreen|markers/i);
	});
});

describe('TopoFailure', () => {
	it('alerts, keeps the 3D stage on offer and lets the reader try again', () => {
		const html = renderToStaticMarkup(
			<TopoFailure onRetry={() => undefined} onExit={() => undefined} />
		);

		expect(html).toContain('role="alert"');
		expect(html).toContain('The topographic map could not be loaded.');
		expect(textsOf(html, 'button')).toEqual(['Try again', 'Back to 3D terrain']);
	});

	it('always offers the way back, even with nothing to retry', () => {
		const html = renderToStaticMarkup(<TopoFailure onExit={() => undefined} />);

		expect(textsOf(html, 'button')).toEqual(['Back to 3D terrain']);
	});
});
