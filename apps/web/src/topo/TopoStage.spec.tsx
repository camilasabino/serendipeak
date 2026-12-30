import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Mountain } from '../api/contract';
import { contractFixture } from '../api/test-support/contractFixtures';
import type { MarkerToggle } from '../stage/controls/StageControls';
import type { StageFullscreen } from '../stage/useStageFullscreen';
import type { StageMode } from './stageMode';
import { TopoMapLoading } from './TopoMapLoading';
import { TopoStage, topoSummitOf } from './TopoStage';

const mountain = contractFixture('mountain-complete.json') as Mountain;

const SHOWN: MarkerToggle = { shown: true, onToggle: () => undefined };
const FULLSCREEN: StageFullscreen = { supported: true, active: false, toggle: () => undefined };

function render(mode: StageMode): string {
	return renderToStaticMarkup(
		<TopoStage
			mountain={mountain}
			nearby={[]}
			mode={mode}
			onModeChange={() => undefined}
			markerToggle={SHOWN}
			fullscreen={FULLSCREEN}
			loading={{ pending: true, report: () => undefined }}
		/>
	);
}

describe('topoSummitOf', () => {
	it('marks the authoritative coordinates of the mountain', () => {
		const summit = topoSummitOf(mountain, 'metric');

		expect(summit.name).toBe(mountain.name);
		expect(summit.latitude).toBe(mountain.coordinates.latitude);
		expect(summit.longitude).toBe(mountain.coordinates.longitude);
	});

	it('words the elevation in the reader’s unit system', () => {
		expect(topoSummitOf({ ...mountain, elevationMeters: 6961 }, 'metric').elevationText).toBe(
			'6,961 m'
		);
		expect(topoSummitOf({ ...mountain, elevationMeters: 6961 }, 'imperial').elevationText).toBe(
			'22,838 ft'
		);
	});
});

describe('TopoStage', () => {
	it('offers only the switch while the 3D stage is shown: no map is built or fetched', () => {
		const html = render('terrain');

		expect(html).toContain('aria-label="Stage view"');
		expect(html).not.toMatch(/data-topo-layer|maplibre|maptoolkit/i);
	});

	it('lays the map over the stage when it is chosen, never rendering it on the server', () => {
		const html = render('topo');

		expect(html).toContain('data-topo-layer="open"');
		expect(html).not.toMatch(/<canvas|maplibregl/);
	});

	it('keeps the switch first, so it is reached before the map it controls', () => {
		const html = render('topo');

		expect(html.indexOf('aria-label="Stage view"')).toBeLessThan(html.indexOf('data-topo-layer'));
	});

	it('leaves the wait for the map to the stage, and a failed chunk to its own boundary', () => {
		expect(render('topo')).not.toContain('role="status"');
		expect(renderToStaticMarkup(<TopoMapLoading />)).toBe('');
		expect(() => renderToStaticMarkup(<TopoMapLoading error={new Error('offline')} />)).toThrow(
			'The topographic map code failed to load.'
		);
	});
});
