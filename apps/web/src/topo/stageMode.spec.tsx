import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FRESH_STAGE_MODE, useStageMode } from './stageMode';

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
