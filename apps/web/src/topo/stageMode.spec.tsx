import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FRESH_STAGE_MODE, RELOADED_VIEW_SCRIPT, useStageMode } from './stageMode';

function Shown() {
	const [mode] = useStageMode();

	return <p>{mode}</p>;
}

describe('useStageMode', () => {
	it('starts a fresh page in 3D, whichever page it is', () => {
		expect(FRESH_STAGE_MODE).toBe('terrain');
		expect(renderToStaticMarkup(<Shown />)).toBe('<p>terrain</p>');
	});
});

describe('the reload script', () => {
	function run(stored: string | null, type: string, loader: object | null = { dataset: {} }) {
		const root = { dataset: {} as Record<string, string> };
		const execute = new Function('sessionStorage', 'performance', 'document', RELOADED_VIEW_SCRIPT);
		execute(
			{ getItem: () => stored },
			{ getEntriesByType: () => [{ type }] },
			{ documentElement: root, querySelector: () => loader }
		);

		return { root: root.dataset, loader };
	}

	it('prepares the map for a page reloaded on it, before React runs', () => {
		expect(run('topo', 'reload')).toEqual({
			root: { stageMode: 'topo' },
			loader: { dataset: { view: 'topo' } }
		});
	});

	it.each([
		['topo', 'navigate'],
		['topo', 'back_forward'],
		['terrain', 'reload'],
		[null, 'reload']
	])('leaves the page in 3D for %s stored and a %s', (stored, type) => {
		expect(run(stored, type)).toEqual({ root: {}, loader: { dataset: {} } });
	});

	it('leaves a document without a stage untouched', () => {
		expect(run('topo', 'reload', null)).toEqual({ root: {}, loader: null });
	});
});
